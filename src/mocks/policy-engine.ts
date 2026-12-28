import type { components } from "../api/schema";
import { AGENT_TOOLS } from "./fixtures";
import type { LogEventRow } from "./log-chain";
import { localDay } from "./time";

type S = components["schemas"];

export interface Verdict {
  event_id: string;
  outcome: "allowed" | "blocked" | "approval_requested";
  rule_id: S["RuleId"] | null;
}

/**
 * Replays logged tool calls for ONE client against a policy and a mode. The stricter of the two wins.
 * See "Mode behavior" in PLAN.md. The loop limit is not replayed.
 * Not done yet: in Auto with approval every reply should wait. Six logged runs sent one without approval.
 * A refund that waits for approval still counts toward the daily cap, which errs on the strict side.
 */
export function replay(events: LogEventRow[], policy: S["PolicyInput"], mode: S["Mode"], timezone: string): Verdict[] {
  const refundedByDay = new Map<string, number>();
  const actionsByRun = new Map<string, number>();
  const calls = events.filter((e) => e.kind === "tool_call").sort((a, b) => a.created_at.localeCompare(b.created_at));

  return calls.map((e): Verdict => {
    const tool = e.tool ?? "";
    const verdict = (outcome: Verdict["outcome"], rule_id: Verdict["rule_id"] = null): Verdict => ({ event_id: e.id, outcome, rule_id });

    const actions = (actionsByRun.get(e.run_id) ?? 0) + 1;
    actionsByRun.set(e.run_id, actions);

    if (policy.blocked_tools.includes(tool)) return verdict("blocked", "blocked_tool");
    if (!AGENT_TOOLS.some((t) => t.name === tool) || !policy.enabled_tools.some((t) => t === tool)) return verdict("blocked", "disabled_tool");
    if (actions > policy.max_actions_per_run) return verdict("blocked", "action_limit");

    // The agent never runs these in Suggest only, so they count as turned off.
    if (mode === "suggest_only" && (tool === "issue_refund" || tool === "send_reply")) return verdict("blocked", "disabled_tool");

    if (tool === "issue_refund") {
      const amount = Number(e.args.amount_cents);
      const day = localDay(e.created_at, timezone);
      const total = (refundedByDay.get(day) ?? 0) + amount;
      if (total > policy.daily_refund_cap_cents) return verdict("blocked", "daily_refund_cap");
      refundedByDay.set(day, total);
      if (amount > policy.refund_approval_threshold_cents) return verdict("approval_requested", "refund_over_threshold");
      if (mode === "auto_with_approval") return verdict("approval_requested", "refund_review");
    }
    if (tool === "send_reply") {
      if (policy.reply_approval === "always") return verdict("approval_requested", "reply_review");
      if (policy.reply_approval === "low_confidence" && Number(e.args.confidence_percent) < policy.low_confidence_percent) {
        return verdict("approval_requested", "low_confidence_reply");
      }
    }
    return verdict("allowed");
  });
}
