/** Builds every API shape and total from the rows in a Dataset. Nothing here is typed by hand. */
import type { components } from "../api/schema";
import { AGENT_TOOLS, AVAILABLE_MODELS, type ApprovalRow, type AuditRow, type ClientRow, type Dataset, type InviteRow, type RunRow, type TicketRow, type UserRow } from "./fixtures";
import { firstBrokenSeq, type LogEventRow } from "./log-chain";
import { replay } from "./policy-engine";
import { addDays, localDay, localMonth, startOfLocalDay } from "./time";

type S = components["schemas"];

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
const newestFirst = <T>(key: (row: T) => string) => (a: T, b: T): number => key(b).localeCompare(key(a));

function byId<T extends { id: string }>(rows: T[], id: string): T {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`Missing row ${id}`);
  return row;
}
const ref = ({ id, name }: { id: string; name: string }) => ({ id, name });
const clientRef = (db: Dataset, id: string): S["ClientRef"] => ref(byId(db.clients, id));
/** Falls back so history still reads after a member is removed. */
const userRef = (db: Dataset, id: string): S["UserRef"] => ref(db.users.find((u) => u.id === id) ?? { id, name: "Former member" });

export const policyOf = (db: Dataset, clientId: string) => db.policies.find((p) => p.client_id === clientId)!;
const eventsOf = (db: Dataset, runId: string): LogEventRow[] => db.events.filter((e) => e.run_id === runId).sort((a, b) => a.seq - b.seq);

export const visibleClientIds = (db: Dataset, user: UserRow): string[] =>
  db.clients.filter((c) => user.role === "admin" || user.client_ids.includes(c.id)).map((c) => c.id);

// ------------------------------------------------------------------ totals

export function outcomeOf(t: TicketRow): S["TicketOutcome"] | null {
  switch (t.status) {
    case "new": return null;
    case "resolved": return t.resolution === "edited" ? "edited_before_sending" : "resolved_without_edits";
    case "escalated": return "escalated";
    case "draft_ready":
    case "waiting_approval": return "awaiting_review";
  }
}
const costOf = (r: RunRow): number => r.model_cents + r.guardrail_cents + r.tool_cents;

type SummedTotals = Omit<S["Totals"], "resolved_without_edits_percent" | "cost_per_ticket_cents">;

function withRatios(t: SummedTotals): S["Totals"] {
  const handled = t.tickets_handled;
  return {
    ...t,
    resolved_without_edits_percent: handled ? Math.round((100 * t.resolved_without_edits) / handled) : null,
    cost_per_ticket_cents: handled ? Math.round(t.cost_cents / handled) : null,
  };
}

export function clientTotals(db: Dataset, clientId: string, month: string): S["Totals"] {
  const tz = db.agency.timezone;
  const mine = <T extends { client_id: string }>(rows: T[], at: (r: T) => string): T[] =>
    rows.filter((r) => r.client_id === clientId && localMonth(at(r), tz) === month);
  const tickets = mine(db.tickets, (t) => t.created_at);
  const events = mine(db.events, (e) => e.created_at);
  return withRatios({
    tickets_received: tickets.length,
    tickets_handled: tickets.filter((t) => outcomeOf(t) !== null).length,
    resolved_without_edits: tickets.filter((t) => outcomeOf(t) === "resolved_without_edits").length,
    needs_human: tickets.filter((t) => t.status === "draft_ready" || t.status === "escalated").length,
    pending_approvals: db.approvals.filter((a) => a.client_id === clientId && a.status === "pending").length,
    blocked_actions: events.filter((e) => e.outcome === "blocked").length,
    cost_cents: sum(mine(db.runs, (r) => r.started_at).map(costOf)),
    budget_cents: policyOf(db, clientId).settings.monthly_budget_cents,
    log_records: events.length,
  });
}

/** Agency totals are the client totals added up; only the two ratios are worked out again. */
export function addTotals(parts: S["Totals"][]): S["Totals"] {
  const add = (key: keyof SummedTotals): number => sum(parts.map((p) => p[key]));
  return withRatios({
    tickets_received: add("tickets_received"),
    tickets_handled: add("tickets_handled"),
    resolved_without_edits: add("resolved_without_edits"),
    needs_human: add("needs_human"),
    pending_approvals: add("pending_approvals"),
    blocked_actions: add("blocked_actions"),
    cost_cents: add("cost_cents"),
    budget_cents: add("budget_cents"),
    log_records: add("log_records"),
  });
}

// ------------------------------------------------------------------ clients and agency

export function integrity(db: Dataset, clientIds: string[]): S["LogIntegrity"] {
  const runs = db.runs.filter((r) => clientIds.includes(r.client_id));
  const broken = runs.flatMap((r) => {
    const seq = firstBrokenSeq(eventsOf(db, r.id), r.checkpoint);
    return seq === null ? [] : [{ run_id: r.id, run_number: r.number, seq }];
  });
  return {
    status: broken.length ? "broken" : "verified",
    record_count: db.events.filter((e) => clientIds.includes(e.client_id)).length,
    run_count: runs.length,
    checked_at: db.integrity_checked_at,
    broken,
  };
}

const latestRun = (db: Dataset, clientId: string): RunRow | undefined =>
  db.runs.filter((r) => r.client_id === clientId).sort(newestFirst((r) => r.started_at))[0];

function healthOf(db: Dataset, client: ClientRow): S["Health"] {
  if (client.stopped_at) return "stopped";
  const connectionDown = db.connections.some((c) => c.client_id === client.id && c.status === "error");
  const lastRunFailed = latestRun(db, client.id)?.status === "failed";
  const logBroken = integrity(db, [client.id]).status === "broken";
  return connectionDown || lastRunFailed || logBroken ? "review_needed" : "healthy";
}

export function toClient(db: Dataset, id: string, month: string): S["Client"] {
  const c = byId(db.clients, id);
  return {
    id: c.id,
    name: c.name,
    mode: c.mode,
    health: healthOf(db, c),
    stopped_at: c.stopped_at,
    stopped_by: c.stopped_by ? userRef(db, c.stopped_by) : null,
    store_provider: db.connections.find((x) => x.client_id === id && x.provider === "shopify")?.provider ?? null,
    last_run_at: latestRun(db, id)?.started_at ?? null,
    totals: clientTotals(db, id, month),
  };
}

function attention(db: Dataset, clientIds: string[]): S["AttentionItem"][] {
  const kinds: Partial<Record<S["TicketStatus"], S["AttentionItem"]["kind"]>> = { waiting_approval: "approval", draft_ready: "draft", escalated: "escalation" };
  return db.tickets
    .filter((t) => clientIds.includes(t.client_id))
    .flatMap((t) => {
      const kind = kinds[t.status];
      if (!kind) return [];
      const approval = db.approvals.find((a) => a.ticket_id === t.id && a.status === "pending");
      return [{
        kind,
        client: clientRef(db, t.client_id),
        ticket_id: t.id,
        ticket_number: t.number,
        subject: t.subject,
        customer_name: byId(db.customers, t.customer_id).name,
        order_number: byId(db.orders, t.order_id).number,
        approval_id: approval?.id ?? null,
        amount_cents: approval?.amount_cents ?? null,
        rule: approval?.rule ?? null,
        since: approval?.requested_at ?? t.updated_at,
      }];
    })
    .sort((a, b) => Number(b.kind === "approval") - Number(a.kind === "approval") || a.since.localeCompare(b.since));
}

export function agencyOverview(db: Dataset, clientIds: string[], now: string): S["AgencyOverview"] {
  const tz = db.agency.timezone;
  const today = localDay(now, tz);
  const month = today.slice(0, 7);
  const clients = clientIds.map((id) => toClient(db, id, month));
  const handled = db.tickets.filter((t) => clientIds.includes(t.client_id) && outcomeOf(t) !== null);
  return {
    totals: addTotals(clients.map((c) => c.totals)),
    clients,
    attention: attention(db, clientIds),
    daily_activity: Array.from({ length: Number(today.slice(8)) }, (_, i) => {
      const date = addDays(`${month}-01`, i);
      const onDay = handled.filter((t) => localDay(t.created_at, tz) === date);
      const human = onDay.filter((t) => handledBy(t) === "human").length;
      return { date, ai_handled: onDay.length - human, human_handled: human };
    }),
  };
}

export function clientOverview(db: Dataset, id: string, month: string): S["ClientOverview"] {
  return {
    client: toClient(db, id, month),
    refund_approval_threshold_cents: policyOf(db, id).settings.refund_approval_threshold_cents,
    attention: attention(db, [id]),
    recent_events: logEvents(db, [id]).slice(0, 10),
  };
}

// ------------------------------------------------------------------ tickets

const handledBy = (t: TicketRow): S["HandledBy"] => (t.status === "escalated" ? "human" : "ai");

export function toTicket(db: Dataset, t: TicketRow): S["Ticket"] {
  const runIds = db.runs.filter((r) => r.ticket_id === t.id).map((r) => r.id);
  return {
    id: t.id,
    number: t.number,
    client: clientRef(db, t.client_id),
    subject: t.subject,
    customer_name: byId(db.customers, t.customer_id).name,
    order_number: byId(db.orders, t.order_id).number,
    status: t.status,
    outcome: outcomeOf(t),
    handled_by: handledBy(t),
    instruction_ignored: db.events.some((e) => e.kind === "instruction_ignored" && runIds.includes(e.run_id)),
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

export function toOrder(db: Dataset, id: string): S["Order"] {
  const o = byId(db.orders, id);
  const refunds = db.refunds.filter((r) => r.order_id === id);
  return {
    ...o,
    total_cents: sum(o.items.map((i) => i.quantity * i.unit_price_cents)) + o.shipping_cents,
    refunded_cents: sum(refunds.map((r) => r.amount_cents)),
    refund_count: refunds.length,
  };
}

export function toCustomer(db: Dataset, id: string): S["Customer"] {
  const orders = db.orders.filter((o) => o.customer_id === id).map((o) => toOrder(db, o.id));
  return { ...byId(db.customers, id), order_count: orders.length, lifetime_cents: sum(orders.map((o) => o.total_cents)) };
}

export function toTicketDetail(db: Dataset, id: string): S["TicketDetail"] {
  const t = byId(db.tickets, id);
  return {
    ticket: toTicket(db, t),
    client_mode: byId(db.clients, t.client_id).mode,
    messages: t.messages,
    draft: t.draft,
    customer: toCustomer(db, t.customer_id),
    order: toOrder(db, t.order_id),
    run_ids: db.runs.filter((r) => r.ticket_id === id).map((r) => r.id),
  };
}

// ------------------------------------------------------------------ runs and logs

function costBreakdown(runs: RunRow[]): S["CostBreakdown"] {
  return {
    model_cents: sum(runs.map((r) => r.model_cents)),
    guardrail_cents: sum(runs.map((r) => r.guardrail_cents)),
    tool_cents: sum(runs.map((r) => r.tool_cents)),
    total_cents: sum(runs.map(costOf)),
  };
}

export function toRun(db: Dataset, r: RunRow): S["Run"] {
  const events = eventsOf(db, r.id);
  const policy = policyOf(db, r.client_id).settings;
  return {
    id: r.id,
    number: r.number,
    client: clientRef(db, r.client_id),
    ticket_id: r.ticket_id,
    ticket_number: byId(db.tickets, r.ticket_id).number,
    status: r.status,
    started_at: r.started_at,
    finished_at: r.finished_at,
    model_id: r.model_id,
    tokens: r.tokens,
    cost: costBreakdown([r]),
    action_count: events.filter((e) => e.kind === "tool_call").length,
    record_count: events.length,
    limits: { max_spend_cents: policy.max_spend_per_run_cents, max_actions: policy.max_actions_per_run },
    loop_check: "ok",
    integrity: firstBrokenSeq(events, r.checkpoint) === null ? "verified" : "broken",
  };
}

const toEvent = (db: Dataset, { client_id, ...e }: LogEventRow): S["LogEvent"] => ({
  ...e,
  client: clientRef(db, client_id),
  run_number: byId(db.runs, e.run_id).number,
});

export const runEvents = (db: Dataset, runId: string): S["LogEvent"][] => eventsOf(db, runId).map((e) => toEvent(db, e));

export const logEvents = (db: Dataset, clientIds: string[]): S["LogEvent"][] =>
  db.events
    .filter((e) => clientIds.includes(e.client_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.run_id.localeCompare(a.run_id) || b.seq - a.seq)
    .map((e) => toEvent(db, e));

// ------------------------------------------------------------------ approvals

export function toApproval(db: Dataset, a: ApprovalRow): S["Approval"] {
  const ticket = byId(db.tickets, a.ticket_id);
  const { client_id, ...row } = a;
  return {
    ...row,
    client: clientRef(db, client_id),
    ticket_number: ticket.number,
    run_number: byId(db.runs, a.run_id).number,
    tool: a.type === "refund" ? "issue_refund" : "send_reply",
    customer_name: byId(db.customers, ticket.customer_id).name,
    order_number: byId(db.orders, ticket.order_id).number,
    decided_by: a.decided_by ? userRef(db, a.decided_by) : null,
  };
}

export const toApprovalDetail = (db: Dataset, a: ApprovalRow): S["ApprovalDetail"] => ({
  approval: toApproval(db, a),
  ticket: toTicketDetail(db, a.ticket_id),
  run: toRun(db, byId(db.runs, a.run_id)),
  run_events: runEvents(db, a.run_id),
});

// ------------------------------------------------------------------ policy

export function toPolicy(db: Dataset, clientId: string): S["Policy"] {
  const p = policyOf(db, clientId);
  return {
    client_id: clientId,
    settings: p.settings,
    tools: AGENT_TOOLS.map((t) => ({ ...t, enabled: p.settings.enabled_tools.includes(t.name) })),
    available_models: AVAILABLE_MODELS,
    updated_at: p.updated_at,
    updated_by: userRef(db, p.updated_by),
  };
}

export function policyPreview(db: Dataset, clientId: string, draft: S["PolicyInput"], now: string): S["PolicyPreview"] {
  const tz = db.agency.timezone;
  const today = localDay(now, tz);
  const from = startOfLocalDay(addDays(today, -7), tz);
  const to = startOfLocalDay(today, tz);
  const verdicts = replay(db.events.filter((e) => e.client_id === clientId && e.created_at >= from && e.created_at < to), draft, byId(db.clients, clientId).mode, tz);

  const byRule = new Map<string, S["PolicyPreview"]["by_rule"][number]>();
  for (const v of verdicts) {
    if (v.outcome === "allowed" || !v.rule_id) continue;
    const entry = byRule.get(v.rule_id) ?? { rule_id: v.rule_id, outcome: v.outcome, count: 0 };
    entry.count += 1;
    byRule.set(v.rule_id, entry);
  }
  return {
    from,
    to,
    actions_evaluated: verdicts.length,
    blocked: verdicts.filter((v) => v.outcome === "blocked").length,
    sent_for_approval: verdicts.filter((v) => v.outcome === "approval_requested").length,
    by_rule: [...byRule.values()],
  };
}

// ------------------------------------------------------------------ reports

export function report(db: Dataset, clientId: string, now: string): S["Report"] {
  const tz = db.agency.timezone;
  const today = localDay(now, tz);
  const month = today.slice(0, 7);
  const inMonth = (iso: string): boolean => localMonth(iso, tz) === month;
  const outcomes = db.tickets.filter((t) => t.client_id === clientId && inMonth(t.created_at)).map(outcomeOf);
  const runs = db.runs.filter((r) => r.client_id === clientId && inMonth(r.started_at));
  const events = db.events.filter((e) => e.client_id === clientId && inMonth(e.created_at));
  const approvals = db.approvals.filter((a) => a.client_id === clientId && inMonth(a.requested_at)).sort(newestFirst((a) => a.requested_at));

  const outcomeCount = (o: S["TicketOutcome"]): number => outcomes.filter((x) => x === o).length;
  const statusCount = (s: S["ApprovalStatus"]): number => approvals.filter((a) => a.status === s).length;

  const blocked = new Map<string, S["Report"]["blocked"][number]>();
  for (const e of events) {
    if (e.outcome !== "blocked" || !e.rule_id || !e.tool) continue;
    const key = `${e.rule_id}:${e.tool}`;
    const entry = blocked.get(key) ?? { rule_id: e.rule_id, tool: e.tool, count: 0 };
    entry.count += 1;
    blocked.set(key, entry);
  }

  return {
    client: clientRef(db, clientId),
    month,
    period_start: `${month}-01`,
    period_end: today,
    generated_at: now,
    branding: { agency_name: db.settings.agency_name, logo_url: db.settings.logo_url, accent_color: db.settings.accent_color },
    totals: clientTotals(db, clientId, month),
    previous_month_tickets_handled: null,
    outcomes: {
      resolved_without_edits: outcomeCount("resolved_without_edits"),
      edited_before_sending: outcomeCount("edited_before_sending"),
      escalated: outcomeCount("escalated"),
      awaiting_review: outcomeCount("awaiting_review"),
    },
    approvals_requested: {
      total: approvals.length,
      pending: statusCount("pending"),
      approved: statusCount("approved"),
      denied: statusCount("denied"),
      timed_out: statusCount("timed_out"),
      cancelled: statusCount("cancelled"),
    },
    approvals: approvals.map((a) => toApproval(db, a)),
    blocked: [...blocked.values()],
    instructions_ignored: events.filter((e) => e.kind === "instruction_ignored").length,
    stops: runs.filter((r) => r.status === "stopped").length,
    tokens: sum(runs.map((r) => r.tokens)),
    cost: costBreakdown(runs),
    integrity: integrity(db, [clientId]),
  };
}

// ------------------------------------------------------------------ team and audit

export const toMember = (db: Dataset, u: UserRow): S["TeamMember"] => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  clients: visibleClientIds(db, u).map((id) => clientRef(db, id)),
  last_active_at: u.last_active_at,
});

export const toInvite = (db: Dataset, i: InviteRow): S["Invite"] => ({
  id: i.id,
  email: i.email,
  role: i.role,
  clients: db.clients.filter((c) => i.role === "admin" || i.client_ids.includes(c.id)).map(ref),
  invited_by: userRef(db, i.invited_by),
  created_at: i.created_at,
  expires_at: i.expires_at,
});

export const toAuditEvent = (a: AuditRow): S["AuditEvent"] => ({
  id: a.id,
  created_at: a.created_at,
  actor: { id: a.actor_id, name: a.actor_name },
  client: a.client_id ? { id: a.client_id, name: a.client_name ?? "Deleted client" } : null,
  action: a.action,
  target: a.target,
  note: a.note,
  changes: a.changes,
});
