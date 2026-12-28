/** In-memory state behind the mock API, and every change that can be made to it. */
import type { components } from "../api/schema";
import { DEFAULT_POLICY, FIXTURE_NOW, fixtures, scopesFor, type ApprovalRow, type AuditRow, type Dataset, type RunRow, type TicketRow, type UserRow } from "./fixtures";
import { hashEvent, type LogEventRow } from "./log-chain";
import { maskEmails } from "./mask";

type S = components["schemas"];

export class ApiError extends Error {
  constructor(
    readonly status: 401 | 403 | 404 | 409 | 422 | 429,
    readonly code: string,
    message: string,
    readonly fields?: { field: string; message: string }[],
  ) {
    super(message);
  }
}
export const notFound = (): ApiError => new ApiError(404, "not_found", "Not found.");
export const invalid = (field: string, message: string): ApiError => new ApiError(422, "invalid", "Check the highlighted fields.", [{ field, message }]);

const MAX_WRONG_PASSWORDS = 5;
const LOCK_MS = 15 * 60_000;

const MODE_LOOSENESS: Record<S["Mode"], number> = { suggest_only: 0, auto_with_approval: 1, auto: 2 };

export class MockStore {
  db!: Dataset;
  userId: string | null = null;
  /** Lets the browser worker remember who is signed in across page loads. */
  onUserChange: ((userId: string | null) => void) | undefined;
  /** Wrong passwords per email. Uses the real clock, because mock time stands still. */
  private wrongPasswords = new Map<string, { count: number; at: number }>();
  private clock = 0;
  private nextId = 1;

  constructor() {
    this.reset();
  }

  /** Back to the untouched fixtures, signed out. */
  reset(): void {
    this.db = structuredClone(fixtures);
    this.userId = null;
    this.wrongPasswords.clear();
    this.clock = Date.parse(FIXTURE_NOW);
    this.nextId = 1;
  }

  now(): string {
    return new Date(this.clock).toISOString();
  }

  /** Mock time only moves when something changes, one second at a time, so new rows sort last. */
  private tick(): string {
    this.clock += 1000;
    return this.now();
  }
  private id(prefix: string): string {
    return `${prefix}_new_${this.nextId++}`;
  }

  /** Masks customer emails that staff typed or pasted into free text. */
  private clean(text: string): string {
    const readable = [...this.db.users.map((u) => u.email), ...this.db.connections.map((c) => c.account)];
    return maskEmails(text, new Set(readable.map((e) => e.toLowerCase())));
  }

  private audit(actor: UserRow, action: S["AuditAction"], clientId: string | null, target: string, extra: Partial<Pick<AuditRow, "note" | "changes">> = {}): void {
    this.db.auditEvents.push({
      id: this.id("aud"),
      created_at: this.now(),
      actor_id: actor.id,
      actor_name: actor.name,
      client_id: clientId,
      client_name: this.db.clients.find((c) => c.id === clientId)?.name ?? null,
      action,
      target,
      note: null,
      changes: [],
      ...extra,
    });
  }

  private log(run: RunRow, event: Pick<LogEventRow, "kind" | "outcome" | "summary"> & Partial<Pick<LogEventRow, "tool" | "args">>): void {
    const seq = run.checkpoint.record_count + 1;
    const totals = { spend_so_far_cents: run.model_cents + run.guardrail_cents + run.tool_cents, tokens_so_far: run.tokens };
    const content = { tool: null, rule_id: null, args: {}, ...event, ...totals, id: `evt_${run.id}_${seq}`, seq, run_id: run.id, client_id: run.client_id, created_at: this.now() };
    const hash = hashEvent(content, run.checkpoint.head_hash);
    this.db.events.push({ ...content, hash, prev_hash: run.checkpoint.head_hash });
    run.checkpoint = { head_hash: hash, record_count: seq };
  }

  // ---------------------------------------------------------------- sign-in

  setUser(userId: string | null): void {
    this.userId = userId;
    this.onUserChange?.(userId);
  }

  /** Locks an email after five wrong passwords, whether or not the account exists, so a lock reveals nothing. */
  signIn(email: string, passwordIsRight: boolean): UserRow {
    const locked = new ApiError(429, "account_locked", "Too many wrong passwords. Sign-in for this email is locked for 15 minutes.");
    const previous = this.wrongPasswords.get(email);
    const count = previous && Date.now() - previous.at < LOCK_MS ? previous.count : 0;
    if (count >= MAX_WRONG_PASSWORDS) throw locked;

    const user = this.db.users.find((u) => u.email === email);
    if (!user || !passwordIsRight) {
      this.wrongPasswords.set(email, { count: count + 1, at: Date.now() });
      throw count + 1 >= MAX_WRONG_PASSWORDS ? locked : new ApiError(401, "bad_credentials", "Email or password is incorrect.");
    }
    this.wrongPasswords.delete(email);
    this.setUser(user.id);
    return user;
  }

  private canWrite(clientId: string, provider: S["ConnectionProvider"]): boolean {
    return this.db.connections.some((c) => c.client_id === clientId && c.provider === provider && c.status === "connected" && c.access_level === "read_write");
  }

  private sendMessage(ticket: TicketRow, body: string, author: "agent" | "staff"): void {
    ticket.messages.push({ id: this.id("msg"), author, body, created_at: this.now() });
    ticket.draft = null;
    ticket.status = "resolved";
    ticket.resolution = author === "staff" ? "edited" : "without_edits";
  }

  // ---------------------------------------------------------------- approvals

  decide(actor: UserRow, a: ApprovalRow, decision: "approve" | "deny", note?: string): void {
    if (a.status !== "pending" || a.expires_at <= this.now()) {
      throw new ApiError(409, "already_decided", "This request is no longer waiting.");
    }
    const run = this.db.runs.find((r) => r.id === a.run_id)!;
    const ticket = this.db.tickets.find((t) => t.id === a.ticket_id)!;
    const order = this.db.orders.find((o) => o.id === ticket.order_id)!;
    const tool = a.type === "refund" ? "issue_refund" : "send_reply";
    const at = this.tick();

    a.status = decision === "approve" ? "approved" : "denied";
    a.decided_at = at;
    a.decided_by = actor.id;
    a.note = note ? this.clean(note) : null;
    this.log(run, { kind: "human_decision", outcome: a.status, tool, summary: `${decision === "approve" ? "Approved" : "Denied"} by ${actor.name}` });
    this.audit(actor, decision === "approve" ? "approval_approved" : "approval_denied", a.client_id, a.type === "refund" ? order.number : ticket.number, { note: a.note });

    if (decision === "approve" && this.canWrite(a.client_id, a.type === "refund" ? "shopify" : "gmail")) {
      a.execution_status = "executed";
      if (a.type === "refund") {
        this.db.refunds.push({ id: this.id("ref"), order_id: order.id, run_id: run.id, approval_id: a.id, amount_cents: a.amount_cents!, created_at: at });
        this.log(run, { kind: "tool_result", outcome: "completed", tool, summary: `Refund issued for ${order.number}` });
      }
      if (this.canWrite(a.client_id, "gmail") && ticket.draft) {
        this.sendMessage(ticket, ticket.draft.body, "agent");
        // A reply approval already has its tool_call in the log; a refund approval sends its reply only now.
        if (a.type === "refund") {
          this.log(run, { kind: "tool_call", outcome: "completed", tool: "send_reply", args: { ticket_number: ticket.number }, summary: "Called send_reply" });
        }
        this.log(run, { kind: "tool_result", outcome: "completed", tool: "send_reply", summary: "Reply sent" });
      } else {
        ticket.status = "escalated";
      }
    } else {
      if (decision === "approve") a.execution_status = "manual_required";
      ticket.status = "escalated";
      ticket.draft = null;
    }
    ticket.updated_at = at;
    run.status = "completed";
    run.finished_at = at;
  }

  // ---------------------------------------------------------------- Stop agent and resume

  stopAgent(actor: UserRow, clientId: string, reason?: string): { stopped_run_ids: string[]; cancelled_approval_ids: string[] } {
    const client = this.db.clients.find((c) => c.id === clientId)!;
    if (client.stopped_at) return { stopped_run_ids: [], cancelled_approval_ids: [] };

    const at = this.tick();
    client.stopped_at = at;
    client.stopped_by = actor.id;
    this.audit(actor, "agent_stopped", clientId, client.name, { note: reason ? this.clean(reason) : null });

    const pending = this.db.approvals.filter((a) => a.client_id === clientId && a.status === "pending");
    const active = this.db.runs.filter((r) => r.client_id === clientId && ["queued", "running", "waiting_approval"].includes(r.status));

    for (const a of pending) {
      const ticket = this.db.tickets.find((t) => t.id === a.ticket_id)!;
      const order = this.db.orders.find((o) => o.id === ticket.order_id)!;
      const run = this.db.runs.find((r) => r.id === a.run_id)!;
      a.status = "cancelled";
      a.decided_at = at;
      a.decided_by = actor.id;
      ticket.status = "escalated";
      ticket.draft = null;
      ticket.updated_at = at;
      this.log(run, { kind: "human_decision", outcome: "cancelled", tool: a.type === "refund" ? "issue_refund" : "send_reply", summary: "Cancelled because the agent was stopped" });
      this.audit(actor, "approval_cancelled", clientId, a.type === "refund" ? order.number : ticket.number, { changes: [{ field: "status", before: "pending", after: "cancelled" }] });
    }
    for (const run of active) {
      run.status = "stopped";
      run.finished_at = at;
      this.log(run, { kind: "run_stopped", outcome: "stopped", summary: `Agent stopped by ${actor.name}` });
    }
    return { stopped_run_ids: active.map((r) => r.id), cancelled_approval_ids: pending.map((a) => a.id) };
  }

  resumeAgent(actor: UserRow, clientId: string): void {
    const client = this.db.clients.find((c) => c.id === clientId)!;
    if (!client.stopped_at) throw new ApiError(409, "not_stopped", "The agent is not stopped.");
    this.tick();
    client.stopped_at = null;
    client.stopped_by = null;
    this.audit(actor, "agent_resumed", clientId, client.name);
  }

  setMode(actor: UserRow, clientId: string, mode: S["Mode"], confirm: boolean): void {
    const client = this.db.clients.find((c) => c.id === clientId)!;
    if (client.mode === mode) return;
    if (MODE_LOOSENESS[mode] > MODE_LOOSENESS[client.mode] && !confirm) {
      throw new ApiError(409, "confirmation_required", "Confirm the switch to a less strict mode.");
    }
    this.tick();
    this.audit(actor, "mode_changed", clientId, "Execution mode", { changes: [{ field: "mode", before: client.mode, after: mode }] });
    client.mode = mode;
  }

  // ---------------------------------------------------------------- tickets and runs

  private requireDraft(ticket: TicketRow): S["Draft"] {
    if (ticket.status !== "draft_ready" || !ticket.draft) throw new ApiError(409, "no_draft", "This ticket has no draft to review.");
    return ticket.draft;
  }

  sendDraft(actor: UserRow, ticket: TicketRow, body?: string): void {
    const draft = this.requireDraft(ticket);
    if (!this.canWrite(ticket.client_id, "gmail")) {
      throw new ApiError(409, "connection_read_only", "The email connection is read-only. Send this reply from the inbox.");
    }
    const at = this.tick();
    const text = body === undefined ? draft.body : this.clean(body);
    this.sendMessage(ticket, text, text === draft.body ? "agent" : "staff");
    ticket.updated_at = at;
    this.audit(actor, "draft_sent", ticket.client_id, ticket.number);
  }

  discardDraft(actor: UserRow, ticket: TicketRow): void {
    this.requireDraft(ticket);
    ticket.updated_at = this.tick();
    ticket.draft = null;
    ticket.status = "escalated";
    this.audit(actor, "draft_discarded", ticket.client_id, ticket.number);
  }

  createRun(actor: UserRow, ticket: TicketRow, monthCostCents: number): RunRow {
    const client = this.db.clients.find((c) => c.id === ticket.client_id)!;
    const policy = this.db.policies.find((p) => p.client_id === client.id)!.settings;
    if (client.stopped_at) throw new ApiError(409, "agent_stopped", "The agent is stopped. Resume it to start new runs.");
    if (monthCostCents >= policy.monthly_budget_cents) throw new ApiError(409, "budget_reached", "The monthly budget is used up.");
    if (this.db.runs.some((r) => r.ticket_id === ticket.id && ["queued", "running", "waiting_approval"].includes(r.status))) {
      throw new ApiError(409, "run_active", "This ticket already has an active run.");
    }
    const number = Math.max(...this.db.runs.map((r) => Number(r.number.slice(4)))) + 1;
    const run: RunRow = {
      id: `run_${number}`, number: `RUN-${number}`, client_id: client.id, ticket_id: ticket.id,
      status: "queued", started_at: this.tick(), finished_at: null, model_id: policy.model_id,
      tokens: 0, model_cents: 0, guardrail_cents: 0, tool_cents: 0,
      checkpoint: { head_hash: null, record_count: 0 },
    };
    this.db.runs.push(run);
    this.audit(actor, "run_requested", client.id, ticket.number);
    return run;
  }

  // ---------------------------------------------------------------- setup

  createClient(actor: UserRow, name: string, monthly_budget_cents: number): string {
    const at = this.tick();
    const id = this.id("cl");
    this.db.clients.push({ id, name, mode: "suggest_only", stopped_at: null, stopped_by: null });
    this.db.policies.push({ client_id: id, settings: { ...structuredClone(DEFAULT_POLICY), monthly_budget_cents }, updated_at: at, updated_by: actor.id });
    this.audit(actor, "client_created", id, name);
    return id;
  }

  deleteClientData(actor: UserRow, clientId: string): void {
    this.tick();
    const db = this.db;
    this.audit(actor, "client_data_deleted", clientId, db.clients.find((c) => c.id === clientId)!.name);
    const keep = <T extends { client_id: string }>(rows: T[]): T[] => rows.filter((r) => r.client_id !== clientId);
    db.orders = keep(db.orders);
    db.refunds = db.refunds.filter((r) => db.orders.some((o) => o.id === r.order_id));
    db.customers = keep(db.customers);
    db.tickets = keep(db.tickets);
    db.runs = keep(db.runs);
    db.events = keep(db.events);
    db.approvals = keep(db.approvals);
    db.connections = keep(db.connections);
    db.policies = keep(db.policies);
    db.clients = db.clients.filter((c) => c.id !== clientId);
    for (const person of [...db.users, ...db.invites]) person.client_ids = person.client_ids.filter((id) => id !== clientId);
  }

  savePolicy(actor: UserRow, clientId: string, next: S["PolicyInput"]): void {
    const row = this.db.policies.find((p) => p.client_id === clientId)!;
    const show = (v: unknown): string | number => (typeof v === "string" || typeof v === "number" ? v : JSON.stringify(v));
    const changes = (Object.keys(next) as (keyof S["PolicyInput"])[])
      .filter((k) => JSON.stringify(row.settings[k]) !== JSON.stringify(next[k]))
      .map((k) => ({ field: k, before: show(row.settings[k]), after: show(next[k]) }));
    if (!changes.length) return;
    row.settings = next;
    row.updated_at = this.tick();
    row.updated_by = actor.id;
    this.audit(actor, "policy_updated", clientId, "Policy", { changes });
  }

  addConnection(actor: UserRow, clientId: string, provider: S["ConnectionProvider"], account: string): S["Connection"] {
    this.tick();
    const row: S["Connection"] = { id: this.id("con"), client_id: clientId, provider, account, status: "pending", access_level: "read_only", scopes: scopesFor(provider, "read_only"), last_checked_at: null };
    this.db.connections.push(row);
    this.audit(actor, "connection_created", clientId, account);
    return row;
  }

  testConnection(row: S["Connection"]): void {
    row.last_checked_at = this.tick();
  }

  removeConnection(actor: UserRow, row: S["Connection"]): void {
    this.tick();
    this.db.connections = this.db.connections.filter((c) => c.id !== row.id);
    this.audit(actor, "connection_removed", row.client_id, row.account);
  }

  updateSettings(actor: UserRow, patch: Partial<S["AgencySettings"]>): void {
    const s = this.db.settings;
    const changes = (Object.keys(patch) as (keyof S["AgencySettings"])[])
      .filter((k) => s[k] !== patch[k])
      .map((k) => ({ field: k, before: s[k], after: patch[k] ?? null }));
    if (!changes.length) return;
    Object.assign(s, patch, { updated_at: this.tick() });
    this.db.agency.name = s.agency_name;
    this.audit(actor, "agency_settings_updated", null, "Agency settings", { changes });
  }

  verifyLogs(): void {
    this.db.integrity_checked_at = this.tick();
  }

  // ---------------------------------------------------------------- team

  private requireAnotherAdmin(user: UserRow): void {
    if (user.role === "admin" && !this.db.users.some((u) => u.role === "admin" && u.id !== user.id)) {
      throw new ApiError(409, "last_admin", "An agency needs at least one admin.");
    }
  }

  updateMember(actor: UserRow, user: UserRow, patch: { role?: S["Role"]; client_ids?: string[] }): void {
    if (patch.role === "approver") this.requireAnotherAdmin(user);
    this.tick();
    const changes: AuditRow["changes"] = [];
    if (patch.role && patch.role !== user.role) {
      changes.push({ field: "role", before: user.role, after: patch.role });
      user.role = patch.role;
    }
    if (patch.client_ids) {
      changes.push({ field: "client_ids", before: user.client_ids.join(", "), after: patch.client_ids.join(", ") });
      user.client_ids = patch.client_ids;
    }
    this.audit(actor, "member_updated", null, user.email, { changes });
  }

  removeMember(actor: UserRow, user: UserRow): void {
    this.requireAnotherAdmin(user);
    this.tick();
    this.db.users = this.db.users.filter((u) => u.id !== user.id);
    this.audit(actor, "member_removed", null, user.email);
  }

  invite(actor: UserRow, email: string, role: S["Role"], client_ids: string[]): string {
    const taken = [...this.db.users, ...this.db.invites].some((p) => p.email.toLowerCase() === email.toLowerCase());
    if (taken) throw new ApiError(409, "already_invited", "This person is already a member or invited.");
    const created_at = this.tick();
    const id = this.id("inv");
    this.db.invites.push({ id, email, role, client_ids: role === "admin" ? [] : client_ids, invited_by: actor.id, created_at, expires_at: new Date(this.clock + 7 * 86_400_000).toISOString() });
    this.audit(actor, "member_invited", null, email);
    return id;
  }

  revokeInvite(actor: UserRow, id: string): void {
    const invite = this.db.invites.find((i) => i.id === id);
    if (!invite) throw notFound();
    this.tick();
    this.db.invites = this.db.invites.filter((i) => i.id !== id);
    this.audit(actor, "invite_revoked", null, invite.email);
  }
}

export const store = new MockStore();
