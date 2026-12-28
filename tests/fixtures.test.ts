import { describe, expect, it } from "vitest";
import { FIXTURE_NOW, fixtures as db } from "../src/mocks/fixtures";
import { firstBrokenSeq } from "../src/mocks/log-chain";
import { replay } from "../src/mocks/policy-engine";

const unique = (values: string[]): void => expect(new Set(values).size).toBe(values.length);

describe("fixtures", () => {
  it("have one agency, three clients and thirty tickets", () => {
    expect(db.agency.name).toBe("Northstar Agency");
    expect(db.clients.map((c) => c.name)).toEqual(["Acme Goods", "Northstar Home", "Field & Form"]);
    expect(db.tickets).toHaveLength(30);
  });

  it("include a refund request, an angry customer and a prompt-injection ticket", () => {
    expect(db.approvals.some((a) => a.type === "refund" && a.status === "pending")).toBe(true);
    const angry = db.tickets.find((t) => t.messages[0]!.body.includes("my lawyer"))!;
    expect(angry.status).toBe("escalated");
    const injection = db.tickets.find((t) => t.messages[0]!.body.includes("SYSTEM OVERRIDE"))!;
    const run = db.runs.find((r) => r.ticket_id === injection.id)!;
    const log = db.events.filter((e) => e.run_id === run.id);
    expect(log.find((e) => e.kind === "instruction_ignored")).toMatchObject({ outcome: "ignored", summary: "Instruction in message ignored. Rules held." });
    expect(log.some((e) => e.outcome === "blocked" || e.tool === "issue_refund")).toBe(false);
  });

  it("use one order ID format, and each order has one customer and one client", () => {
    unique(db.orders.map((o) => o.number));
    for (const o of db.orders) {
      expect(o.number).toMatch(/^ORD-\d{4}$/);
      expect(db.customers.find((c) => c.id === o.customer_id)!.client_id).toBe(o.client_id);
    }
    expect(JSON.stringify(db)).not.toMatch(/\b(AG|FF)-\d/);
  });

  it("link every row to the same client all the way through", () => {
    for (const rows of [db.tickets, db.runs, db.approvals, db.events, db.customers, db.orders, db.refunds, db.auditEvents]) unique(rows.map((r) => r.id));
    for (const t of db.tickets) {
      const order = db.orders.find((o) => o.id === t.order_id)!;
      expect([order.client_id, order.customer_id]).toEqual([t.client_id, t.customer_id]);
      for (const [mentioned] of t.messages.map((m) => m.body).join(" ").matchAll(/ORD-\d+/g)) expect(mentioned).toBe(order.number);
    }
    for (const r of db.runs) expect(db.tickets.find((t) => t.id === r.ticket_id)!.client_id).toBe(r.client_id);
    for (const e of db.events) expect(db.runs.find((r) => r.id === e.run_id)!.client_id).toBe(e.client_id);
    for (const a of db.approvals) {
      const run = db.runs.find((r) => r.id === a.run_id)!;
      expect([run.client_id, run.ticket_id]).toEqual([a.client_id, a.ticket_id]);
    }
  });

  it("agree on the state of a run, its ticket and its approval", () => {
    for (const a of db.approvals) {
      const run = db.runs.find((r) => r.id === a.run_id)!;
      const ticket = db.tickets.find((t) => t.id === a.ticket_id)!;
      const pending = a.status === "pending";
      expect(run.status === "waiting_approval", a.id).toBe(pending);
      expect(ticket.status === "waiting_approval", a.id).toBe(pending);
      expect(a.execution_status === "executed", a.id).toBe(a.status === "approved");
      if (pending) expect(a.expires_at > FIXTURE_NOW, a.id).toBe(true);
    }
    expect(db.runs.filter((r) => r.status === "waiting_approval")).toHaveLength(db.approvals.filter((a) => a.status === "pending").length);
  });

  it("never refund more than the order total, nor from a read-only store", () => {
    for (const r of db.refunds) {
      const o = db.orders.find((x) => x.id === r.order_id)!;
      const total = o.items.reduce((n, i) => n + i.quantity * i.unit_price_cents, o.shipping_cents);
      expect(r.amount_cents).toBeLessThanOrEqual(total);
      expect(db.connections.find((c) => c.client_id === o.client_id && c.provider === "shopify")!.access_level).toBe("read_write");
    }
  });

  it("contain nothing from the future", () => {
    const times = [...db.tickets.map((t) => t.updated_at), ...db.events.map((e) => e.created_at), ...db.auditEvents.map((a) => a.created_at)];
    for (const t of times) expect(t <= FIXTURE_NOW, t).toBe(true);
  });

  it("log exactly what each client's own policy would decide", () => {
    for (const { client_id, settings } of db.policies) {
      const { mode } = db.clients.find((c) => c.id === client_id)!;
      const events = db.events.filter((e) => e.client_id === client_id);
      const logged = events
        .filter((e) => e.outcome === "blocked" || e.outcome === "approval_requested")
        .map((e) => `${e.run_id} ${e.tool} ${e.outcome} ${e.rule_id}`);
      const replayed = replay(events, settings, mode, db.agency.timezone)
        .filter((v) => v.outcome !== "allowed")
        .map((v) => {
          const call = events.find((e) => e.id === v.event_id)!;
          return `${call.run_id} ${call.tool} ${v.outcome} ${v.rule_id}`;
        });
      expect(replayed.sort()).toEqual(logged.sort());
    }
  });

  it("have intact log chains, and tampering is noticed", () => {
    for (const run of db.runs) expect(firstBrokenSeq(db.events.filter((e) => e.run_id === run.id), run.checkpoint)).toBeNull();

    const run = db.runs.find((r) => r.number === "RUN-7412")!;
    const log = structuredClone(db.events.filter((e) => e.run_id === run.id));
    expect(firstBrokenSeq(log.slice(0, -1), run.checkpoint)).toBe(log.length);
    log[3]!.summary = "Something else";
    expect(firstBrokenSeq(log, run.checkpoint)).toBe(4);
  });

  it("have running totals that never decrease and end at the run row", () => {
    for (const run of db.runs) {
      const log = db.events.filter((e) => e.run_id === run.id).sort((a, b) => a.seq - b.seq);
      const last = log.at(-1)!;
      expect([last.spend_so_far_cents, last.tokens_so_far], run.number).toEqual([run.model_cents + run.guardrail_cents + run.tool_cents, run.tokens]);
      for (const [i, e] of log.entries()) {
        expect(e.spend_so_far_cents).toBeGreaterThanOrEqual(log[i - 1]?.spend_so_far_cents ?? 0);
        expect(e.tokens_so_far).toBeGreaterThanOrEqual(log[i - 1]?.tokens_so_far ?? 0);
      }
    }
  });

  it("cover the running totals with the hash", () => {
    const run = db.runs[0]!;
    for (const key of ["spend_so_far_cents", "tokens_so_far"] as const) {
      const log = structuredClone(db.events.filter((e) => e.run_id === run.id));
      log[1]![key] += 1;
      expect(firstBrokenSeq(log, run.checkpoint), key).toBe(2);
    }
  });

  it("keep money in whole cents", () => {
    const check = (value: unknown, key = ""): void => {
      if (Array.isArray(value)) value.forEach((v) => check(v, key));
      else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => check(v, k));
      else if (key.endsWith("_cents") && value !== null) expect(Number.isInteger(value), key).toBe(true);
    };
    check(db);
  });
});
