import { describe, expect, it } from "vitest";
import type { components } from "../src/api/schema";
import { ruleReason, ruleText } from "../src/lib/rules";
import { DEFAULT_POLICY, fixtures as db } from "../src/mocks/fixtures";
import type { LogEventRow } from "../src/mocks/log-chain";
import { replay } from "../src/mocks/policy-engine";

type S = components["schemas"];

const call = (tool: string, args: LogEventRow["args"]): LogEventRow => ({ ...db.events[0]!, kind: "tool_call", tool, args });
const decide = (mode: S["Mode"], event: LogEventRow, policy: Partial<S["PolicyInput"]> = {}): string => {
  const [v] = replay([event], { ...DEFAULT_POLICY, ...policy }, mode, "America/New_York");
  return [v!.outcome, v!.rule_id].filter(Boolean).join(" ");
};
const refund = (amount_cents: number) => call("issue_refund", { amount_cents });
const reply = (confidence_percent: number) => call("send_reply", { confidence_percent });

describe("refunds in each mode", () => {
  it.each([
    ["suggest_only", "blocked disabled_tool", "blocked disabled_tool"],
    ["auto_with_approval", "approval_requested refund_review", "approval_requested refund_over_threshold"],
    ["auto", "allowed", "approval_requested refund_over_threshold"],
  ] as const)("%s", (mode, atLimit, overLimit) => {
    expect(decide(mode, refund(10_000))).toBe(atLimit);
    expect(decide(mode, refund(10_001))).toBe(overLimit);
  });

  it("keeps the daily limit and the blocked tools in every mode", () => {
    for (const mode of ["auto_with_approval", "auto"] as const) expect(decide(mode, refund(20_001))).toBe("blocked daily_refund_cap");
    for (const mode of ["suggest_only", "auto_with_approval", "auto"] as const) expect(decide(mode, refund(100), { blocked_tools: ["issue_refund"] })).toBe("blocked blocked_tool");
  });
});

describe("replies", () => {
  it("are never sent by the agent in Suggest only, whatever the send mode", () => {
    for (const reply_approval of ["never", "low_confidence", "always"] as const) expect(decide("suggest_only", reply(99), { reply_approval })).toBe("blocked disabled_tool");
  });

  it("follow the send mode in Auto", () => {
    expect(decide("auto", reply(10), { reply_approval: "never" })).toBe("allowed");
    expect(decide("auto", reply(69))).toBe("approval_requested low_confidence_reply");
    expect(decide("auto", reply(70))).toBe("allowed");
    expect(decide("auto", reply(99), { reply_approval: "always" })).toBe("approval_requested reply_review");
  });
});

it("logs every refund with the rule that made it wait", () => {
  const refunds = db.approvals.filter((a) => a.type === "refund");
  for (const a of refunds) expect(a.rule.id, a.id).toBe(a.amount_cents! > 10_000 ? "refund_over_threshold" : "refund_review");
  const review = refunds.filter((a) => a.rule.id === "refund_review");
  expect(review.map((a) => [db.runs.find((r) => r.id === a.run_id)!.number, a.amount_cents, a.status])).toEqual([["RUN-7393", 3500, "approved"], ["RUN-7394", 4500, "approved"]]);
  for (const r of db.refunds) expect(r.approval_id, r.id).not.toBeNull();
});

it("does not call a small refund too large", () => {
  const rule = { id: "refund_review", threshold_cents: null, threshold_percent: null } as const;
  expect([ruleText(rule), ruleReason({ rule, amount_cents: 3500 })]).toEqual(["Refunds need review", "Every refund needs a review before it is issued."]);
});
