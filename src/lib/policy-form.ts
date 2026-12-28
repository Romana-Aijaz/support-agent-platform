import { z } from "zod";
import type { components } from "@/api/schema";
import { GUIDANCE_LENGTH, GUIDANCE_MAX, LIMITS, limitText, readLimit, TONE_MAX, type LimitField } from "./policy-limits";

export type PolicySettings = components["schemas"]["PolicyInput"];
export type AgentToolName = components["schemas"]["AgentToolName"];

export const TOOL_LABELS: Record<AgentToolName, string> = {
  list_open_tickets: "List open tickets",
  get_ticket: "Read ticket",
  lookup_order: "Look up order",
  get_customer: "Look up customer",
  draft_reply: "Draft reply",
  send_reply: "Send reply",
  issue_refund: "Issue refund",
  close_ticket: "Close ticket",
  escalate_to_human: "Hand to a person",
};
const isAgentTool = (name: string): name is AgentToolName => name in TOOL_LABELS;
/** Names on the blocked list that are not tools the agent has. Kept, but not edited here. */
export const otherBlocked = (settings: PolicySettings): string[] => settings.blocked_tools.filter((n) => !isAgentTool(n));

/** Settings the agent cannot be held to yet. See the SDK gaps in PLAN.md. */
export const NOT_ENFORCED_RULES: readonly components["schemas"]["RuleId"][] = ["daily_refund_cap", "low_confidence_reply"];

const limit = (field: LimitField) =>
  z.string().transform((text, ctx) => {
    const read = readLimit(field, text);
    if ("value" in read) return read.value;
    ctx.addIssue({ code: "custom", message: read.error });
    return z.NEVER;
  });

const toolNames = z.array(z.custom<AgentToolName>((v) => typeof v === "string" && isAgentTool(v)));

// ------------------------------------------------------------------ Policies & Rules

const RULE_LIMITS = [
  "refund_approval_threshold_cents",
  "daily_refund_cap_cents",
  "max_replies_per_day",
  "monthly_budget_cents",
  "max_spend_per_run_cents",
  "max_repeat_calls",
  "max_actions_per_run",
] as const satisfies readonly (keyof typeof LIMITS)[];
export type RuleLimit = (typeof RULE_LIMITS)[number];

export const rulesSchema = z.object({
  ...(Object.fromEntries(RULE_LIMITS.map((f) => [f, limit(f)])) as Record<RuleLimit, ReturnType<typeof limit>>),
  reply_approval: z.enum(["never", "low_confidence", "always"]),
  blocked_tools: toolNames,
});
export type RulesInput = z.input<typeof rulesSchema>;
export type Rules = z.output<typeof rulesSchema>;

/** The part of the policy this page edits. */
export const pickRules = (s: PolicySettings): Rules => ({
  ...(Object.fromEntries(RULE_LIMITS.map((f) => [f, s[f]])) as Record<RuleLimit, number>),
  reply_approval: s.reply_approval,
  blocked_tools: s.blocked_tools.filter(isAgentTool),
});
export const rulesToForm = (r: Rules): RulesInput => ({ ...r, ...(Object.fromEntries(RULE_LIMITS.map((f) => [f, limitText(f, r[f])])) as Record<RuleLimit, string>) });

// ------------------------------------------------------------------ Agent settings

export const agentSchema = z.object({
  enabled_tools: toolNames,
  model_id: z.string().min(1, "Choose a model."),
  tone: z.string().trim().max(TONE_MAX, `Use ${TONE_MAX} characters or fewer.`),
  // Objects, because React Hook Form cannot track a list of plain strings.
  guidance: z
    .array(z.object({ text: z.string().trim().min(1, "Write the guidance or remove it.").max(GUIDANCE_LENGTH, `Use ${GUIDANCE_LENGTH} characters or fewer.`) }))
    .max(GUIDANCE_MAX)
    .transform((rows) => rows.map((r) => r.text)),
});
export type AgentInput = z.input<typeof agentSchema>;
export type AgentSettings = z.output<typeof agentSchema>;

export const pickAgent = ({ enabled_tools, model_id, tone, guidance }: PolicySettings): AgentSettings => ({ enabled_tools, model_id, tone, guidance });
export const agentToForm = (a: AgentSettings): AgentInput => ({ ...a, guidance: a.guidance.map((text) => ({ text })) });

// ------------------------------------------------------------------ saving

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Puts one person's changes on top of the newest policy. `base` is what the form started from and `mine` what it
 * holds now, so a setting this person did not touch keeps its newest value. For a list, only the entries they added or
 * removed change. Returns null when nothing changed.
 */
export function mergeChanges<P extends Partial<PolicySettings>>(base: P, mine: P, latest: PolicySettings, pick: (s: PolicySettings) => P): PolicySettings | null {
  const changed = (Object.keys(mine) as (keyof P & keyof PolicySettings)[]).filter((k) => !same(base[k], mine[k]));
  if (!changed.length) return null;
  const latestPart = pick(latest);
  const merged = changed.map((k) => {
    const next: unknown = mine[k];
    if (!Array.isArray(next)) return [k, next];
    const [before, now, all] = [base[k], latestPart[k], latest[k]] as string[][];
    const notShown = all!.filter((x) => !now!.includes(x));
    const list = same(now, before) ? (next as string[]) : [...now!.filter((x) => !before!.includes(x) || next.includes(x)), ...(next as string[]).filter((x) => !before!.includes(x) && !now!.includes(x))];
    return [k, [...notShown, ...list]];
  });
  return { ...latest, ...(Object.fromEntries(merged) as Partial<PolicySettings>) };
}
