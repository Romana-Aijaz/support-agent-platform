import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_POLICY, fixtures } from "../src/mocks/fixtures";
import { routes } from "../src/mocks/handlers";
import { store } from "../src/mocks/store";
import { ACME, AGENCY, api, FIELD, MONTH, NORTHSTAR, ok, seen, signIn } from "./api";
import { contractOperations, contractText } from "./contract";

const decide = (approval_id: string, decision: "approve" | "deny", note?: string) =>
  api.POST("/approvals/{approval_id}/decision", { params: { path: { approval_id } }, body: { decision, note } });
const stop = (client_id: string) => api.POST("/clients/{client_id}/stop", { params: { path: { client_id } }, body: {} });
const setMode = (client_id: string, mode: "suggest_only" | "auto_with_approval" | "auto", confirm?: boolean) =>
  api.PUT("/clients/{client_id}/mode", { params: { path: { client_id } }, body: { mode, ...(confirm !== undefined && { confirm }) } });
const auditActions = async (action: "approval_cancelled" | "agent_stopped") => (await ok(api.GET("/audit-events", { params: { query: { action } } }))).items;

describe("contract", () => {
  it("has a handler for every operation, and no extra ones", () => {
    const key = (r: { operationId: string; method: string; path: string }): string => `${r.method} ${r.path} ${r.operationId}`;
    expect(routes.map(key).sort()).toEqual(contractOperations.map(key).sort());
  });

  it("uses integers for every _cents field", () => {
    for (const line of contractText.split("\n").filter((l) => /^\s+\w+_cents: /.test(l))) {
      expect(line).toMatch(/schemas\/Cents'|type: integer|type: \[integer, 'null'\]/);
    }
  });
});

/** Calls every read endpoint. Each response is checked against the contract by the test client. */
async function readEverything(): Promise<void> {
  const agency = { params: { path: { agency_id: AGENCY } } };
  await ok(api.GET("/auth/session"));
  await ok(api.GET("/agencies"));
  await ok(api.GET("/agencies/{agency_id}", agency));
  await ok(api.GET("/agencies/{agency_id}/overview", agency));
  await ok(api.GET("/agencies/{agency_id}/settings", agency));
  await ok(api.GET("/clients"));
  for (const { id: client_id } of store.db.clients) {
    const path = { params: { path: { client_id } } };
    await ok(api.GET("/clients/{client_id}", path));
    await ok(api.GET("/clients/{client_id}/overview", path));
    await ok(api.GET("/clients/{client_id}/connections", path));
    await ok(api.GET("/clients/{client_id}/policy", path));
    await ok(api.GET("/clients/{client_id}/reports/{month}", { params: { path: { client_id, month: MONTH } } }));
  }
  await ok(api.GET("/tickets"));
  for (const { id } of store.db.tickets) await ok(api.GET("/tickets/{ticket_id}", { params: { path: { ticket_id: id } } }));
  await ok(api.GET("/runs"));
  for (const { id } of store.db.runs) {
    await ok(api.GET("/runs/{run_id}", { params: { path: { run_id: id } } }));
    await ok(api.GET("/runs/{run_id}/events", { params: { path: { run_id: id } } }));
  }
  await ok(api.GET("/log-events", { params: { query: { limit: 100 } } }));
  await ok(api.GET("/log-events/export", { params: { query: { format: "json" } } }));
  await ok(api.GET("/log-events/export", { params: { query: { format: "csv" } }, parseAs: "text" }));
  await ok(api.GET("/log-integrity"));
  await ok(api.GET("/approvals"));
  for (const { id } of store.db.approvals) await ok(api.GET("/approvals/{approval_id}", { params: { path: { approval_id: id } } }));
  await ok(api.GET("/reports"));
  await ok(api.GET("/audit-events"));
  await ok(api.GET("/team-members"));
  await ok(api.GET("/invites"));
}

describe("privacy", () => {
  it("no response holds a raw customer email or a payment token", async () => {
    await signIn();
    seen.length = 0;
    await decide("apr_904", "deny", "Customer wrote from sarah.m@example.com");
    await ok(api.POST("/tickets/{ticket_id}/draft/send", { params: { path: { ticket_id: "tkt_903" } }, body: { body: "Hi Liam, we will write to liam.g@example.com. Ask support@acmegoods.example if stuck." } }));
    await readEverything();

    const readable = new Set([...fixtures.users.map((u) => u.email), ...fixtures.invites.map((i) => i.email), ...fixtures.connections.map((c) => c.account)]);
    for (const { url, body } of seen) {
      const raw = (body.match(/[\w.%+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).filter((e) => !readable.has(e));
      expect(raw, url).toEqual([]);
      expect(body, url).not.toMatch(/payment_token|card_number/i);
    }
    const sent = store.db.tickets.find((t) => t.id === "tkt_903")!.messages.at(-1)!.body;
    expect(sent).toBe("Hi Liam, we will write to l•••@example.com. Ask support@acmegoods.example if stuck.");
  });
});

describe("access", () => {
  it("needs a sign-in, with the right password", async () => {
    expect((await api.GET("/clients")).response.status).toBe(401);
    expect((await api.POST("/auth/login", { body: { email: "alex@northstar.agency", password: "nope" } })).response.status).toBe(401);
  });

  it("answers 404 for clients an approver is not assigned to", async () => {
    await signIn("sana");
    expect((await ok(api.GET("/clients"))).items.map((c) => c.id)).toEqual([ACME]);
    expect((await api.GET("/clients/{client_id}", { params: { path: { client_id: NORTHSTAR } } })).response.status).toBe(404);
    expect((await api.GET("/tickets", { params: { query: { client_id: FIELD } } })).response.status).toBe(404);
    expect((await api.GET("/tickets/{ticket_id}", { params: { path: { ticket_id: "tkt_901" } } })).response.status).toBe(404);
    expect((await decide("apr_901", "approve")).response.status).toBe(404);
    expect(store.db.approvals.find((a) => a.id === "apr_901")!.status).toBe("pending");
  });

  it("lets approvers decide but not change rules, modes or the team", async () => {
    await signIn("sana");
    expect((await decide("apr_905", "approve")).response.status).toBe(200);
    expect((await setMode(ACME, "suggest_only")).response.status).toBe(403);
    expect((await stop(ACME)).response.status).toBe(403);
    expect((await api.PUT("/clients/{client_id}/policy", { params: { path: { client_id: ACME } }, body: DEFAULT_POLICY })).response.status).toBe(403);
    expect((await api.GET("/team-members")).response.status).toBe(403);
    expect((await api.GET("/audit-events")).response.status).toBe(403);
  });
});

describe("approvals", () => {
  beforeEach(() => signIn());

  it("approving issues the refund, sends the reply and finishes the run", async () => {
    const approval = await ok(decide("apr_904", "approve", "Photos checked"));
    expect(approval).toMatchObject({ status: "approved", execution_status: "executed", decided_by: { name: "Alex Morgan" }, note: "Photos checked" });
    const { ticket, run } = await ok(api.GET("/approvals/{approval_id}", { params: { path: { approval_id: "apr_904" } } }));
    expect(ticket.order).toMatchObject({ refunded_cents: 25_000, refund_count: 1 });
    expect(ticket.ticket.status).toBe("resolved");
    expect(ticket.messages.at(-1)!.author).toBe("agent");
    expect(run).toMatchObject({ status: "completed", integrity: "verified" });
  });

  it("keeps the first decision", async () => {
    await ok(decide("apr_904", "deny"));
    const late = await decide("apr_904", "approve");
    expect([late.response.status, late.error?.code]).toEqual([409, "already_decided"]);
    expect(store.db.refunds.some((r) => r.approval_id === "apr_904")).toBe(false);
  });

  it("does not accept an edited amount", async () => {
    const body = { decision: "approve" as const, amount_cents: 100 };
    const res = await api.POST("/approvals/{approval_id}/decision", { params: { path: { approval_id: "apr_904" } }, body });
    expect(res.response.status).toBe(422);
  });

  it("needs a person to finish an approved refund when the store is read-only", async () => {
    store.db.connections.find((c) => c.id === "con_acme_shopify")!.access_level = "read_only";
    expect(await ok(decide("apr_904", "approve"))).toMatchObject({ status: "approved", execution_status: "manual_required" });
    expect(store.db.refunds.some((r) => r.approval_id === "apr_904")).toBe(false);
  });

  it("bulk denies pending requests and reports the rest", async () => {
    const res = await ok(api.POST("/approvals/bulk-deny", { body: { approval_ids: ["apr_904", "apr_905", "apr_889"] } }));
    expect(res).toEqual({ denied_ids: ["apr_904", "apr_905"], skipped_ids: ["apr_889"] });
  });
});

describe("Stop agent and resume", () => {
  beforeEach(() => signIn());

  it("stops runs, cancels (not denies) approvals, and audits each cancellation", async () => {
    const res = await ok(stop(ACME));
    expect(res.client.health).toBe("stopped");
    expect(res.client.stopped_by?.name).toBe("Alex Morgan");
    expect(res.cancelled_approval_ids.sort()).toEqual(["apr_900", "apr_904", "apr_905"]);
    expect(res.stopped_run_ids).toHaveLength(4); // Three waiting for approval and one running.

    for (const approval_id of res.cancelled_approval_ids) {
      const { approval, run } = await ok(api.GET("/approvals/{approval_id}", { params: { path: { approval_id } } }));
      expect(approval).toMatchObject({ status: "cancelled", execution_status: "not_executed" });
      expect(run).toMatchObject({ status: "stopped", integrity: "verified" });
    }
    const cancelled = await auditActions("approval_cancelled");
    expect(cancelled.map((e) => e.target).sort()).toEqual(["ORD-4804", "ORD-8291", "TCK-900"]);
    expect(cancelled.every((e) => e.actor.name === "Alex Morgan" && e.client?.id === ACME)).toBe(true);
    expect(await auditActions("agent_stopped")).toHaveLength(1);

    const report = await ok(api.GET("/clients/{client_id}/reports/{month}", { params: { path: { client_id: ACME, month: MONTH } } }));
    expect(report.approvals_requested).toMatchObject({ pending: 0, cancelled: 3, denied: 1 });
  });

  it("leaves other clients alone and does nothing the second time", async () => {
    await ok(stop(ACME));
    expect((await ok(api.GET("/clients/{client_id}", { params: { path: { client_id: NORTHSTAR } } }))).totals.pending_approvals).toBe(2);
    expect(await ok(stop(ACME))).toMatchObject({ stopped_run_ids: [], cancelled_approval_ids: [] });
    expect(await auditActions("agent_stopped")).toHaveLength(1);
  });

  it("refuses decisions and new runs until resumed", async () => {
    const run = () => api.POST("/runs", { body: { ticket_id: "tkt_906" } });
    const resume = () => api.POST("/clients/{client_id}/resume", { params: { path: { client_id: ACME } } });
    await ok(stop(ACME));
    expect((await decide("apr_904", "approve")).error?.code).toBe("already_decided");
    expect((await run()).error?.code).toBe("agent_stopped");
    expect((await ok(resume())).stopped_at).toBeNull();
    expect((await ok(run())).status).toBe("queued");
    expect((await run()).error?.code).toBe("run_active");
    expect((await resume()).response.status).toBe(409);
  });
});

describe("modes and policy", () => {
  beforeEach(() => signIn());

  it("tightens in one step and loosens only when confirmed", async () => {
    expect((await setMode(ACME, "auto")).error?.code).toBe("confirmation_required");
    expect((await ok(setMode(ACME, "auto", true))).mode).toBe("auto");
    expect((await ok(setMode(ACME, "suggest_only"))).mode).toBe("suggest_only");
  });

  it("starts new clients in Suggest only and new connections read-only", async () => {
    const created = await ok(api.POST("/clients", { body: { name: "Pine & Co", monthly_budget_cents: 20_000 } }));
    expect(created).toMatchObject({ mode: "suggest_only", totals: { budget_cents: 20_000, tickets_received: 0, cost_per_ticket_cents: null } });
    const { connection } = await ok(api.POST("/clients/{client_id}/connections", { params: { path: { client_id: created.id } }, body: { provider: "shopify", account: "pine.myshopify.com" } }));
    expect(connection).toMatchObject({ access_level: "read_only", status: "pending" });
    expect(connection.scopes.find((s) => s.name === "issue_refunds")?.granted).toBe(false);
  });

  it("rejects a daily refund cap above the maximum and names the field", async () => {
    const res = await api.PUT("/clients/{client_id}/policy", { params: { path: { client_id: ACME } }, body: { ...DEFAULT_POLICY, daily_refund_cap_cents: 2_500_000 } });
    expect(res.response.status).toBe(422);
    expect(res.error?.fields?.map((f) => f.field)).toEqual(["daily_refund_cap_cents"]);
  });

  it("previews a draft policy against last week's actions", async () => {
    const preview = (patch: Partial<typeof DEFAULT_POLICY>) =>
      ok(api.POST("/clients/{client_id}/policy/preview", { params: { path: { client_id: ACME } }, body: { ...DEFAULT_POLICY, ...patch } }));
    // Dec 21-27 holds Grace's $132 and Sarah's $145 refunds for Acme.
    const current = await preview({});
    expect(current).toMatchObject({ from: "2026-12-21T05:00:00.000Z", to: "2026-12-28T05:00:00.000Z", blocked: 0, sent_for_approval: 2 });
    // Auto with approval: a higher limit changes why the $132 refund waits, not whether it waits.
    const higher = await preview({ refund_approval_threshold_cents: 14_000 });
    expect(higher).toMatchObject({ blocked: 0, sent_for_approval: 2 });
    expect(higher.by_rule.map((r) => [r.rule_id, r.count]).sort()).toEqual([["refund_over_threshold", 1], ["refund_review", 1]]);
    await setMode(ACME, "auto", true);
    expect(await preview({ refund_approval_threshold_cents: 14_000 })).toMatchObject({ blocked: 0, sent_for_approval: 1 });
    await setMode(ACME, "auto_with_approval");
    const strict = await preview({ daily_refund_cap_cents: 14_000 });
    expect(strict).toMatchObject({ blocked: 1, sent_for_approval: 1 });
    expect(strict.by_rule.reduce((n, r) => n + r.count, 0)).toBe(strict.blocked + strict.sent_for_approval);
  });
});

describe("drafts, team, settings and data", () => {
  beforeEach(() => signIn());

  it("tells an unedited draft from an edited one", async () => {
    const send = (body: { body?: string }) => api.POST("/tickets/{ticket_id}/draft/send", { params: { path: { ticket_id: "tkt_903" } }, body });
    expect((await ok(send({}))).ticket.outcome).toBe("resolved_without_edits");
    store.reset();
    await signIn();
    expect((await ok(send({ body: "Hi Liam, all good?" }))).ticket.outcome).toBe("edited_before_sending");
    expect((await send({})).error?.code).toBe("no_draft");
  });

  it("will not send through Field & Form's read-only inbox", async () => {
    const path = { params: { path: { ticket_id: "tkt_896" } } };
    expect((await api.POST("/tickets/{ticket_id}/draft/send", { ...path, body: {} })).error?.code).toBe("connection_read_only");
    expect((await ok(api.POST("/tickets/{ticket_id}/draft/discard", path))).ticket.status).toBe("escalated");
  });

  it("invites, updates and removes members, but keeps one admin", async () => {
    const invite = (body: { email: string; role: "admin" | "approver"; client_ids?: string[] }) => api.POST("/invites", { body });
    expect((await invite({ email: "new@northstar.agency", role: "approver" })).response.status).toBe(422);
    const created = await ok(invite({ email: "new@northstar.agency", role: "approver", client_ids: [FIELD] }));
    expect((await invite({ email: "new@northstar.agency", role: "admin" })).response.status).toBe(409);
    await ok(api.DELETE("/invites/{invite_id}", { params: { path: { invite_id: created.id } } }));

    const member = (user_id: string) => ({ params: { path: { user_id } } });
    expect((await ok(api.PATCH("/team-members/{user_id}", { ...member("usr_sana"), body: { client_ids: [ACME, FIELD] } }))).clients).toHaveLength(2);
    await ok(api.DELETE("/team-members/{user_id}", member("usr_maya")));
    expect((await api.PATCH("/team-members/{user_id}", { ...member("usr_alex"), body: { role: "approver" } })).error?.code).toBe("last_admin");
    await readEverything(); // History by a removed member still reads.
  });

  it("updates settings, tests and removes a connection, and deletes one client's data", async () => {
    const agency = { params: { path: { agency_id: AGENCY } } };
    expect((await ok(api.PATCH("/agencies/{agency_id}/settings", { ...agency, body: { retention_days: 90 } }))).retention_days).toBe(90);
    const connection = { params: { path: { connection_id: "con_field_gmail" } } };
    await ok(api.POST("/connections/{connection_id}/test", connection));
    await ok(api.DELETE("/connections/{connection_id}", connection));

    const wipe = (confirm_name: string) => api.POST("/clients/{client_id}/delete-data", { params: { path: { client_id: FIELD } }, body: { confirm_name } });
    expect((await wipe("field")).response.status).toBe(422);
    await ok(wipe("Field & Form"));
    expect(store.db.tickets).toHaveLength(24);
    await readEverything();
  });

  it("shows a changed log as broken", async () => {
    store.db.events.find((e) => e.run_id === "run_7412" && e.seq === 5)!.summary = "Edited later";
    const result = await ok(api.POST("/log-integrity/verify"));
    expect(result).toMatchObject({ status: "broken", broken: [{ run_number: "RUN-7412", seq: 5 }] });
    expect((await ok(api.GET("/clients/{client_id}", { params: { path: { client_id: ACME } } }))).health).toBe("review_needed");
  });

  it("pages and searches lists", async () => {
    const first = await ok(api.GET("/tickets", { params: { query: { limit: 20 } } }));
    const second = await ok(api.GET("/tickets", { params: { query: { limit: 20, cursor: first.next_cursor! } } }));
    expect([first.items.length, second.items.length, second.next_cursor]).toEqual([20, 10, null]);
    expect((await ok(api.GET("/tickets", { params: { query: { q: "sarah" } } }))).items.map((t) => t.number)).toEqual(["TCK-904", "TCK-889"]);
  });

  it("signs out", async () => {
    await ok(api.POST("/auth/logout"));
    expect((await api.GET("/auth/session")).response.status).toBe(401);
  });
});
