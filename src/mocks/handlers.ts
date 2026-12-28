import { http, HttpResponse } from "msw";
import type { components, operations } from "../api/schema";
import { FIXTURE_MONTH, MOCK_PASSWORD, type UserRow } from "./fixtures";
import * as select from "./selectors";
import { ApiError, invalid, notFound, store } from "./store";
import * as read from "./validate";

type S = components["schemas"];
type Method = "get" | "post" | "put" | "patch" | "delete";

/** JSON body of an operation's success response, so a handler that breaks the contract fails to compile. */
type SuccessOf<R> = R extends { 200: { content: infer C } } ? C : R extends { 201: { content: infer C } } ? C : never;
type Result<Op extends keyof operations> = SuccessOf<operations[Op]["responses"]> extends { "application/json": infer J } ? J : void;

interface Context {
  /** Path parameter. */
  param(name: string): string;
  query: URLSearchParams;
  request: Request;
  body: read.Body;
  user: UserRow;
  /** Clients this user can see. */
  clientIds: string[];
  /** The client named in the path, or 404 when the user cannot see it. */
  clientId(): string;
  /** The client_id filter as a list, or every visible client. */
  filterClients(): string[];
}

interface Options {
  admin?: true;
  public?: true;
  status?: 201 | 202;
}

export const routes: { operationId: keyof operations; method: Method; path: string }[] = [];

const errorResponse = (e: ApiError) => {
  const body: S["Error"] = { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) };
  return HttpResponse.json(body, { status: e.status });
};

async function readBody(request: Request): Promise<read.Body> {
  if (!request.headers.get("content-type")?.includes("application/json")) return {};
  const raw = await request.text();
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as read.Body;
  } catch {
    // Falls through to the validation error.
  }
  throw new ApiError(422, "invalid", "Send a JSON object.");
}

function route<Op extends keyof operations>(operationId: Op, method: Method, path: string, options: Options, handle: (c: Context) => Result<Op> | Response | Promise<Result<Op> | Response>) {
  routes.push({ operationId, method, path });
  return http[method](`*/api/v1${path.replace(/\{(\w+)\}/g, ":$1")}`, async ({ request, params }) => {
    try {
      const user = store.db.users.find((u) => u.id === store.userId);
      if (!options.public && !user) throw new ApiError(401, "unauthorized", "Sign in to continue.");
      if (options.admin && user?.role !== "admin") throw new ApiError(403, "forbidden", "Only admins can do this.");

      const query = new URL(request.url).searchParams;
      const clientIds = user ? select.visibleClientIds(store.db, user) : [];
      const visible = (id: string): string => {
        if (!clientIds.includes(id)) throw notFound();
        return id;
      };
      const result = await handle({
        param: (name) => String(params[name]),
        query,
        request,
        body: await readBody(request),
        user: user as UserRow, // Public handlers do not read it.
        clientIds,
        clientId: () => visible(String(params.client_id)),
        filterClients: () => {
          const id = query.get("client_id");
          return id ? [visible(id)] : clientIds;
        },
      });
      if (result instanceof Response) return result;
      if (result === undefined) return new HttpResponse(null, { status: options.status ?? 204 });
      return HttpResponse.json(result as object, { status: options.status ?? 200 });
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      throw e;
    }
  });
}

// ------------------------------------------------------------------ helpers

function page<T>(rows: T[], query: URLSearchParams): { items: T[]; total: number; next_cursor: string | null } {
  const limit = Math.min(Math.max(Number(query.get("limit") ?? 50) || 50, 1), 100);
  const start = Math.max(Number(query.get("cursor") ?? 0) || 0, 0);
  return { items: rows.slice(start, start + limit), total: rows.length, next_cursor: start + limit < rows.length ? String(start + limit) : null };
}

/** Keeps rows whose value equals the query parameter, when it is given. */
const matches = (query: URLSearchParams, name: string, value: string | null): boolean => !query.has(name) || query.get(name) === value;

function search(query: URLSearchParams, ...values: string[]): boolean {
  const q = query.get("q")?.trim().toLowerCase();
  return !q || values.some((v) => v.toLowerCase().includes(q));
}

function find<T extends { id: string; client_id: string }>(rows: T[], id: string, c: Context): T {
  const row = rows.find((r) => r.id === id && c.clientIds.includes(r.client_id));
  if (!row) throw notFound();
  return row;
}

const agencyInPath = (c: Context): void => {
  if (c.param("agency_id") !== store.db.agency.id) throw notFound();
};
const client = (id: string): S["Client"] => select.toClient(store.db, id, FIXTURE_MONTH);
const session = (user: UserRow): S["Session"] => ({
  user: { id: user.id, name: user.name, email: user.email, role: user.role },
  agency: store.db.agency,
  client_ids: select.visibleClientIds(store.db, user),
});

function filteredLog(c: Context): S["LogEvent"][] {
  const from = c.query.get("from");
  const to = c.query.get("to");
  return select
    .logEvents(store.db, c.filterClients())
    .filter((e) => matches(c.query, "run_id", e.run_id) && matches(c.query, "kind", e.kind) && matches(c.query, "outcome", e.outcome))
    .filter((e) => (!from || Date.parse(e.created_at) >= Date.parse(from)) && (!to || Date.parse(e.created_at) < Date.parse(to)));
}

function csv(events: S["LogEvent"][]): string {
  const cell = (value: string | number | null): string => {
    const raw = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const header = ["created_at", "client", "run", "seq", "kind", "tool", "outcome", "rule_id", "summary", "args", "spend_so_far_cents", "tokens_so_far", "hash"];
  const rows = events.map((e) => [e.created_at, e.client.name, e.run_number, e.seq, e.kind, e.tool, e.outcome, e.rule_id, e.summary, JSON.stringify(e.args), e.spend_so_far_cents, e.tokens_so_far, e.hash]);
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

// ------------------------------------------------------------------ routes

export const handlers = [
  // auth
  route("login", "post", "/auth/login", { public: true }, ({ body }) => {
    const email = read.email(body, "email").toLowerCase();
    // The store remembers the user. That stands in for the HttpOnly cookie, which a mock cannot set.
    const user = store.signIn(email, read.text(body, "password", 200) === MOCK_PASSWORD);
    return session(user);
  }),
  route("logout", "post", "/auth/logout", {}, () => {
    store.setUser(null);
  }),
  route("getSession", "get", "/auth/session", {}, ({ user }) => session(user)),
  route("switchAgency", "put", "/auth/agency", {}, ({ body, user }) => {
    if (read.text(body, "agency_id", 100) !== store.db.agency.id) throw notFound();
    return session(user);
  }),
  route("requestPasswordReset", "post", "/auth/password-reset", { public: true, status: 202 }, ({ body }) => {
    read.email(body, "email");
  }),

  // agencies
  route("listAgencies", "get", "/agencies", {}, () => ({ items: [store.db.agency] })),
  route("getAgency", "get", "/agencies/{agency_id}", {}, (c) => {
    agencyInPath(c);
    return store.db.agency;
  }),
  route("getAgencyOverview", "get", "/agencies/{agency_id}/overview", {}, (c) => {
    agencyInPath(c);
    return select.agencyOverview(store.db, c.clientIds, store.now());
  }),
  route("getAgencySettings", "get", "/agencies/{agency_id}/settings", { admin: true }, (c) => {
    agencyInPath(c);
    return store.db.settings;
  }),
  route("updateAgencySettings", "patch", "/agencies/{agency_id}/settings", { admin: true }, (c) => {
    agencyInPath(c);
    const { body } = c;
    const patch: Partial<S["AgencySettings"]> = {};
    if ("agency_name" in body) patch.agency_name = read.text(body, "agency_name", 80);
    if ("accent_color" in body) {
      patch.accent_color = read.text(body, "accent_color", 7);
      if (!/^#[0-9A-Fa-f]{6}$/.test(patch.accent_color)) throw invalid("accent_color", "Use a hex color like #4F46E5.");
    }
    if ("retention_days" in body) {
      const days = ([30, 90, 180, 365] as const).find((d) => d === body.retention_days);
      if (!days) throw invalid("retention_days", "Use 30, 90, 180 or 365.");
      patch.retention_days = days;
    }
    if (!Object.keys(patch).length) throw new ApiError(422, "invalid", "Nothing to update.");
    store.updateSettings(c.user, patch);
    return store.db.settings;
  }),
  route("uploadAgencyLogo", "put", "/agencies/{agency_id}/settings/logo", { admin: true }, async (c) => {
    agencyInPath(c);
    const type = c.request.headers.get("content-type") ?? "";
    if (type !== "image/png" && type !== "image/jpeg") throw invalid("logo", "Upload a PNG or JPEG.");
    const size = (await c.request.arrayBuffer()).byteLength;
    if (size === 0 || size > 1_048_576) throw invalid("logo", "Use a file of 1 MB or less.");
    store.updateSettings(c.user, { logo_url: `/mock/uploaded-logo.${type === "image/png" ? "png" : "jpg"}` });
    return store.db.settings;
  }),

  // clients
  route("listClients", "get", "/clients", {}, (c) => ({ items: c.clientIds.map(client) })),
  route("createClient", "post", "/clients", { admin: true, status: 201 }, ({ body, user }) =>
    client(store.createClient(user, read.text(body, "name", 80), read.integer(body, "monthly_budget_cents", 0, 10_000_000))),
  ),
  route("getClient", "get", "/clients/{client_id}", {}, (c) => client(c.clientId())),
  route("getClientOverview", "get", "/clients/{client_id}/overview", {}, (c) => select.clientOverview(store.db, c.clientId(), FIXTURE_MONTH)),
  route("setClientMode", "put", "/clients/{client_id}/mode", { admin: true }, (c) => {
    const id = c.clientId();
    store.setMode(c.user, id, read.oneOf(c.body, "mode", ["suggest_only", "auto_with_approval", "auto"]), c.body.confirm === true);
    return client(id);
  }),
  route("stopAgent", "post", "/clients/{client_id}/stop", { admin: true }, (c) => {
    const id = c.clientId();
    const stopped = store.stopAgent(c.user, id, read.note(c.body, "reason"));
    return { client: client(id), ...stopped };
  }),
  route("resumeAgent", "post", "/clients/{client_id}/resume", { admin: true }, (c) => {
    const id = c.clientId();
    store.resumeAgent(c.user, id);
    return client(id);
  }),
  route("deleteClientData", "post", "/clients/{client_id}/delete-data", { admin: true }, (c) => {
    const id = c.clientId();
    if (c.body.confirm_name !== client(id).name) throw invalid("confirm_name", "Type the client name exactly.");
    store.deleteClientData(c.user, id);
  }),

  // connections
  route("listConnections", "get", "/clients/{client_id}/connections", {}, (c) => {
    const id = c.clientId();
    return { items: store.db.connections.filter((x) => x.client_id === id) };
  }),
  route("createConnection", "post", "/clients/{client_id}/connections", { admin: true, status: 201 }, (c) => {
    const id = c.clientId();
    const connection = store.addConnection(c.user, id, read.oneOf(c.body, "provider", ["shopify", "gmail"]), read.text(c.body, "account", 254));
    return { connection, authorization_url: `https://oauth.example.com/${connection.provider}/authorize?state=${connection.id}` };
  }),
  route("deleteConnection", "delete", "/connections/{connection_id}", { admin: true }, (c) => {
    store.removeConnection(c.user, find(store.db.connections, c.param("connection_id"), c));
  }),
  route("testConnection", "post", "/connections/{connection_id}/test", { admin: true }, (c) => {
    const row = find(store.db.connections, c.param("connection_id"), c);
    store.testConnection(row);
    return row;
  }),

  // policies
  route("getPolicy", "get", "/clients/{client_id}/policy", {}, (c) => select.toPolicy(store.db, c.clientId())),
  route("updatePolicy", "put", "/clients/{client_id}/policy", { admin: true }, (c) => {
    const id = c.clientId();
    store.savePolicy(c.user, id, read.policy(c.body));
    return select.toPolicy(store.db, id);
  }),
  route("previewPolicy", "post", "/clients/{client_id}/policy/preview", { admin: true }, (c) =>
    select.policyPreview(store.db, c.clientId(), read.policy(c.body), store.now()),
  ),

  // tickets
  route("listTickets", "get", "/tickets", {}, (c) => {
    const ids = c.filterClients();
    const rows = store.db.tickets
      .filter((t) => ids.includes(t.client_id))
      .map((t) => select.toTicket(store.db, t))
      .filter((t) => matches(c.query, "status", t.status) && matches(c.query, "handled_by", t.handled_by) && search(c.query, t.customer_name, t.number, t.order_number))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return page(rows, c.query);
  }),
  route("getTicket", "get", "/tickets/{ticket_id}", {}, (c) => select.toTicketDetail(store.db, find(store.db.tickets, c.param("ticket_id"), c).id)),
  route("sendDraft", "post", "/tickets/{ticket_id}/draft/send", {}, (c) => {
    const ticket = find(store.db.tickets, c.param("ticket_id"), c);
    store.sendDraft(c.user, ticket, read.optionalText(c.body, "body", 10_000));
    return select.toTicketDetail(store.db, ticket.id);
  }),
  route("discardDraft", "post", "/tickets/{ticket_id}/draft/discard", {}, (c) => {
    const ticket = find(store.db.tickets, c.param("ticket_id"), c);
    store.discardDraft(c.user, ticket);
    return select.toTicketDetail(store.db, ticket.id);
  }),

  // runs
  route("listRuns", "get", "/runs", {}, (c) => {
    const ids = c.filterClients();
    const rows = store.db.runs
      .filter((r) => ids.includes(r.client_id) && matches(c.query, "status", r.status) && matches(c.query, "ticket_id", r.ticket_id))
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .map((r) => select.toRun(store.db, r));
    return page(rows, c.query);
  }),
  route("createRun", "post", "/runs", { admin: true, status: 201 }, (c) => {
    const ticket = find(store.db.tickets, read.text(c.body, "ticket_id", 100), c);
    const cost = select.clientTotals(store.db, ticket.client_id, FIXTURE_MONTH).cost_cents;
    return select.toRun(store.db, store.createRun(c.user, ticket, cost));
  }),
  route("getRun", "get", "/runs/{run_id}", {}, (c) => select.toRun(store.db, find(store.db.runs, c.param("run_id"), c))),
  route("listRunEvents", "get", "/runs/{run_id}/events", {}, (c) => {
    const after = Number(c.query.get("after_seq") ?? 0);
    return { items: select.runEvents(store.db, find(store.db.runs, c.param("run_id"), c).id).filter((e) => e.seq > after) };
  }),

  // logs
  route("listLogEvents", "get", "/log-events", {}, (c) => page(filteredLog(c), c.query)),
  route("exportLogEvents", "get", "/log-events/export", {}, (c) => {
    const format = c.query.get("format");
    if (format !== "csv" && format !== "json") throw invalid("format", "Use csv or json.");
    const rows = filteredLog(c);
    const headers = { "content-disposition": `attachment; filename="activity-log.${format}"` };
    return format === "json" ? HttpResponse.json(rows, { headers }) : new HttpResponse(csv(rows), { headers: { ...headers, "content-type": "text/csv" } });
  }),
  route("getLogIntegrity", "get", "/log-integrity", {}, (c) => select.integrity(store.db, c.filterClients())),
  route("verifyLogs", "post", "/log-integrity/verify", {}, (c) => {
    const ids = c.filterClients();
    store.verifyLogs();
    return select.integrity(store.db, ids);
  }),

  // approvals
  route("listApprovals", "get", "/approvals", {}, (c) => {
    const ids = c.filterClients();
    const statuses = c.query.getAll("status");
    const rows = store.db.approvals
      .filter((a) => ids.includes(a.client_id) && (!statuses.length || statuses.includes(a.status)) && matches(c.query, "type", a.type))
      .sort((a, b) => a.requested_at.localeCompare(b.requested_at))
      .map((a) => select.toApproval(store.db, a))
      .filter((a) => search(c.query, a.customer_name, a.ticket_number, a.order_number));
    return page(rows, c.query);
  }),
  route("bulkDenyApprovals", "post", "/approvals/bulk-deny", {}, (c) => {
    const ids = [...new Set(read.strings(c.body, "approval_ids"))];
    if (!ids.length || ids.length > 100) throw invalid("approval_ids", "Choose 1 to 100 requests.");
    const reason = read.note(c.body, "note");
    // Look every id up first, so one bad id changes nothing.
    const rows = ids.map((id) => find(store.db.approvals, id, c));
    const pending = rows.filter((a) => a.status === "pending");
    const skipped = rows.filter((a) => a.status !== "pending");
    for (const a of pending) store.decide(c.user, a, "deny", reason);
    return { denied_ids: pending.map((a) => a.id), skipped_ids: skipped.map((a) => a.id) };
  }),
  route("getApproval", "get", "/approvals/{approval_id}", {}, (c) => select.toApprovalDetail(store.db, find(store.db.approvals, c.param("approval_id"), c))),
  route("decideApproval", "post", "/approvals/{approval_id}/decision", {}, (c) => {
    const row = find(store.db.approvals, c.param("approval_id"), c);
    for (const key of Object.keys(c.body)) if (key !== "decision" && key !== "note") throw invalid(key, "Not allowed. A request can only be approved or denied.");
    store.decide(c.user, row, read.oneOf(c.body, "decision", ["approve", "deny"]), read.note(c.body, "note"));
    return select.toApproval(store.db, row);
  }),

  // reports
  route("listReports", "get", "/reports", {}, (c) => ({
    items: c.filterClients().map((id) => {
      const { totals, ...x } = client(id);
      return { client: { id: x.id, name: x.name }, month: FIXTURE_MONTH, tickets_handled: totals.tickets_handled, cost_cents: totals.cost_cents };
    }),
  })),
  route("getReport", "get", "/clients/{client_id}/reports/{month}", {}, (c) => {
    const id = c.clientId();
    if (c.param("month") !== FIXTURE_MONTH) throw notFound();
    store.verifyLogs();
    return select.report(store.db, id, store.now());
  }),

  // audit
  route("listAuditEvents", "get", "/audit-events", { admin: true }, (c) => {
    if (c.query.has("client_id")) c.filterClients();
    const rows = store.db.auditEvents.filter((a) => matches(c.query, "client_id", a.client_id) && matches(c.query, "action", a.action)).reverse();
    return page(rows.map(select.toAuditEvent), c.query);
  }),

  // team
  route("listTeamMembers", "get", "/team-members", { admin: true }, () => ({ items: store.db.users.map((u) => select.toMember(store.db, u)) })),
  route("updateTeamMember", "patch", "/team-members/{user_id}", { admin: true }, (c) => {
    const user = store.db.users.find((u) => u.id === c.param("user_id"));
    if (!user) throw notFound();
    const patch: { role?: S["Role"]; client_ids?: string[] } = {};
    if ("role" in c.body) patch.role = read.oneOf(c.body, "role", ["admin", "approver"]);
    if ("client_ids" in c.body) patch.client_ids = read.clientIds(c.body, c.clientIds);
    if (!Object.keys(patch).length) throw new ApiError(422, "invalid", "Nothing to update.");
    store.updateMember(c.user, user, patch);
    return select.toMember(store.db, user);
  }),
  route("removeTeamMember", "delete", "/team-members/{user_id}", { admin: true }, (c) => {
    const user = store.db.users.find((u) => u.id === c.param("user_id"));
    if (!user) throw notFound();
    store.removeMember(c.user, user);
  }),
  route("listInvites", "get", "/invites", { admin: true }, () => ({ items: store.db.invites.map((i) => select.toInvite(store.db, i)) })),
  route("createInvite", "post", "/invites", { admin: true, status: 201 }, (c) => {
    const email = read.email(c.body, "email");
    const role = read.oneOf(c.body, "role", ["admin", "approver"]);
    const ids = role === "approver" ? read.clientIds(c.body, c.clientIds) : [];
    if (role === "approver" && !ids.length) throw invalid("client_ids", "Choose at least one client.");
    const id = store.invite(c.user, email, role, ids);
    return select.toInvite(store.db, store.db.invites.find((i) => i.id === id)!);
  }),
  route("revokeInvite", "delete", "/invites/{invite_id}", { admin: true }, (c) => {
    store.revokeInvite(c.user, c.param("invite_id"));
  }),
];
