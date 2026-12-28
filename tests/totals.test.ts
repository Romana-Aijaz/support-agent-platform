/**
 * Every total the API returns is added up again here from the raw rows.
 * This file must not import selectors.ts: the point is a second, independent count.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Dataset } from "../src/mocks/fixtures";
import { store } from "../src/mocks/store";
import { ACME, AGENCY, api, FIELD, MONTH, NORTHSTAR, ok, signIn } from "./api";

const CLIENTS = [ACME, NORTHSTAR, FIELD];
/** New York is UTC-5 all December. */
const day = (iso: string): string => new Date(Date.parse(iso) - 5 * 3_600_000).toISOString().slice(0, 10);
const inMonth = (iso: string): boolean => day(iso).startsWith(MONTH);
const add = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);

function recount(db: Dataset, ids: string[]) {
  const tickets = db.tickets.filter((t) => ids.includes(t.client_id) && inMonth(t.created_at));
  const runs = db.runs.filter((r) => ids.includes(r.client_id) && inMonth(r.started_at));
  const events = db.events.filter((e) => ids.includes(e.client_id) && inMonth(e.created_at));
  const handled = tickets.filter((t) => t.status !== "new");
  const clean = handled.filter((t) => t.status === "resolved" && t.resolution === "without_edits").length;
  const cost = add(runs.flatMap((r) => [r.model_cents, r.guardrail_cents, r.tool_cents]));
  return {
    tickets_received: tickets.length,
    tickets_handled: handled.length,
    resolved_without_edits: clean,
    resolved_without_edits_percent: handled.length ? Math.round((clean / handled.length) * 100) : null,
    needs_human: tickets.filter((t) => ["draft_ready", "escalated"].includes(t.status)).length,
    pending_approvals: db.approvals.filter((a) => ids.includes(a.client_id) && a.status === "pending").length,
    blocked_actions: events.filter((e) => e.outcome === "blocked").length,
    cost_cents: cost,
    budget_cents: add(db.policies.filter((p) => ids.includes(p.client_id)).map((p) => p.settings.monthly_budget_cents)),
    cost_per_ticket_cents: handled.length ? Math.round(cost / handled.length) : null,
    log_records: events.length,
  };
}

async function checkEveryTotal(): Promise<void> {
  const db = store.db;
  const overview = await ok(api.GET("/agencies/{agency_id}/overview", { params: { path: { agency_id: AGENCY } } }));
  const clients = await ok(api.GET("/clients"));

  // Agency = sum of rows = sum of the client totals.
  expect(overview.totals).toEqual(recount(db, CLIENTS));
  for (const key of ["cost_cents", "budget_cents", "pending_approvals", "blocked_actions", "log_records", "tickets_received", "tickets_handled", "resolved_without_edits", "needs_human"] as const) {
    expect(overview.totals[key], key).toBe(add(clients.items.map((c) => c.totals[key])));
  }
  expect(add(overview.daily_activity.map((d) => d.ai_handled + d.human_handled))).toBe(overview.totals.tickets_handled);

  // Lists are as long as the badges say.
  const pending = await ok(api.GET("/approvals", { params: { query: { status: ["pending"] } } }));
  expect(pending.total).toBe(overview.totals.pending_approvals);
  expect(overview.attention.filter((a) => a.kind === "approval")).toHaveLength(overview.totals.pending_approvals);
  expect(overview.attention.filter((a) => a.kind !== "approval")).toHaveLength(overview.totals.needs_human);
  const blocked = await ok(api.GET("/log-events", { params: { query: { outcome: "blocked" } } }));
  expect(blocked.total).toBe(overview.totals.blocked_actions);
  const integrity = await ok(api.GET("/log-integrity"));
  expect(integrity.record_count).toBe(overview.totals.log_records);

  for (const id of CLIENTS) {
    const expected = recount(db, [id]);
    const path = { client_id: id };
    const query = { client_id: id };
    expect(clients.items.find((c) => c.id === id)!.totals, id).toEqual(expected);
    expect((await ok(api.GET("/clients/{client_id}/overview", { params: { path } }))).client.totals).toEqual(expected);

    const runs = await ok(api.GET("/runs", { params: { query: { ...query, limit: 100 } } }));
    expect(add(runs.items.map((r) => r.cost.total_cents))).toBe(expected.cost_cents);
    expect(add(runs.items.map((r) => r.record_count))).toBe(expected.log_records);
    for (const r of runs.items) {
      expect(r.cost.total_cents).toBe(r.cost.model_cents + r.cost.guardrail_cents + r.cost.tool_cents);
      expect(r.record_count).toBe(db.events.filter((e) => e.run_id === r.id).length);
    }
    expect((await ok(api.GET("/approvals", { params: { query: { ...query, status: ["pending"] } } }))).total).toBe(expected.pending_approvals);
    expect((await ok(api.GET("/log-events", { params: { query } }))).total).toBe(expected.log_records);
    expect((await ok(api.GET("/log-integrity", { params: { query } }))).record_count).toBe(expected.log_records);
    expect((await ok(api.GET("/tickets", { params: { query } }))).total).toBe(expected.tickets_received);

    const report = await ok(api.GET("/clients/{client_id}/reports/{month}", { params: { path: { ...path, month: MONTH } } }));
    expect(report.totals).toEqual(expected);
    expect(add(Object.values(report.outcomes))).toBe(expected.tickets_handled);
    expect(add(report.blocked.map((b) => b.count))).toBe(expected.blocked_actions);
    const { total, ...byStatus } = report.approvals_requested;
    expect(add(Object.values(byStatus))).toBe(total);
    expect(report.approvals).toHaveLength(total);
    expect(byStatus.pending).toBe(expected.pending_approvals);
    expect(report.cost.total_cents).toBe(expected.cost_cents);
    expect(report.cost.model_cents + report.cost.guardrail_cents + report.cost.tool_cents).toBe(expected.cost_cents);
    expect(report.tokens).toBe(add(db.runs.filter((r) => r.client_id === id).map((r) => r.tokens)));
    expect(report.integrity.record_count).toBe(expected.log_records);
  }
}

describe("totals", () => {
  beforeEach(() => signIn());

  it("equal the sum of their rows", checkEveryTotal);

  it("still do after approving, denying, sending a draft and stopping an agent", async () => {
    await ok(api.POST("/approvals/{approval_id}/decision", { params: { path: { approval_id: "apr_904" } }, body: { decision: "approve" } }));
    await ok(api.POST("/approvals/{approval_id}/decision", { params: { path: { approval_id: "apr_901" } }, body: { decision: "deny" } }));
    await ok(api.POST("/tickets/{ticket_id}/draft/send", { params: { path: { ticket_id: "tkt_903" } }, body: {} }));
    await ok(api.POST("/clients/{client_id}/stop", { params: { path: { client_id: ACME } }, body: {} }));
    await checkEveryTotal();
  });

  it("are the approved small dataset", async () => {
    const { totals, clients } = await ok(api.GET("/agencies/{agency_id}/overview", { params: { path: { agency_id: AGENCY } } }));
    expect(clients.map((c) => [c.name, c.totals.tickets_received, c.totals.pending_approvals, c.totals.blocked_actions])).toEqual([
      ["Acme Goods", 14, 3, 2],
      ["Northstar Home", 10, 2, 1],
      ["Field & Form", 6, 0, 0],
    ]);
    expect([totals.tickets_received, totals.pending_approvals, totals.blocked_actions, totals.budget_cents]).toEqual([30, 5, 3, 150_000]);
  });

  it("for an approver cover only assigned clients", async () => {
    await signIn("daniel");
    const overview = await ok(api.GET("/agencies/{agency_id}/overview", { params: { path: { agency_id: AGENCY } } }));
    expect(overview.totals).toEqual(recount(store.db, [ACME, NORTHSTAR]));
  });

  it("for orders and customers add up", async () => {
    for (const t of store.db.tickets) {
      const { order, customer } = await ok(api.GET("/tickets/{ticket_id}", { params: { path: { ticket_id: t.id } } }));
      expect(order.total_cents).toBe(add(order.items.map((i) => i.quantity * i.unit_price_cents)) + order.shipping_cents);
      const refunds = store.db.refunds.filter((r) => r.order_id === order.id);
      expect([order.refund_count, order.refunded_cents]).toEqual([refunds.length, add(refunds.map((r) => r.amount_cents))]);
      const theirs = store.db.orders.filter((o) => o.customer_id === customer.id);
      expect(customer.order_count).toBe(theirs.length);
      expect(customer.lifetime_cents).toBe(add(theirs.flatMap((o) => [o.shipping_cents, ...o.items.map((i) => i.quantity * i.unit_price_cents)])));
    }
  });
});
