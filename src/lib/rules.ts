import type { components } from "@/api/schema";
import { formatMoney } from "./format";

type Rule = components["schemas"]["TriggeredRule"];
type Approval = components["schemas"]["Approval"];

/** The rule in a few words, for tables. */
export function ruleText({ id, threshold_cents }: Rule): string {
  switch (id) {
    case "refund_over_threshold": return threshold_cents === null ? "Refund over limit" : `Refund over ${formatMoney(threshold_cents, { hideZeroCents: true })}`;
    case "refund_review": return "Refunds need review";
    case "daily_refund_cap": return "Daily refund cap";
    case "low_confidence_reply": return "Low confidence";
    case "reply_review": return "Replies need review";
    case "blocked_tool": return "Blocked tool";
    case "disabled_tool": return "Tool turned off";
    case "action_limit": return "Action limit";
  }
}

/** Why this request needs a person, with the numbers behind it. */
export function ruleReason({ rule, amount_cents }: Pick<Approval, "rule" | "amount_cents">, confidence?: unknown): string {
  if (rule.id === "refund_over_threshold" && amount_cents !== null && rule.threshold_cents !== null) {
    return `Refund amount (${formatMoney(amount_cents)}) is above the approval threshold (${formatMoney(rule.threshold_cents)}).`;
  }
  if (rule.id === "low_confidence_reply" && rule.threshold_percent !== null) {
    return `Reply confidence${typeof confidence === "number" ? ` (${confidence}%)` : ""} is below the ${rule.threshold_percent}% threshold.`;
  }
  if (rule.id === "refund_review") return "Every refund needs a review before it is issued.";
  if (rule.id === "reply_review") return "Every reply needs a review before it is sent.";
  return `${ruleText(rule)}.`;
}
