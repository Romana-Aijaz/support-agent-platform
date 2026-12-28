/** Request checks for the mock API. Limits mirror contract/openapi.yaml. */
import type { components } from "../api/schema";
import { limitError, type LimitField } from "../lib/policy-limits";
import { AGENT_TOOLS, AVAILABLE_MODELS } from "./fixtures";
import { ApiError, invalid } from "./store";

type S = components["schemas"];
export type Body = Record<string, unknown>;

export function text(body: Body, field: string, max: number): string {
  const v = body[field];
  if (typeof v !== "string" || !v.trim()) throw invalid(field, "Required.");
  if (v.length > max) throw invalid(field, `Use ${max} characters or fewer.`);
  return v;
}
export const optionalText = (body: Body, field: string, max: number): string | undefined =>
  body[field] === undefined ? undefined : text(body, field, max);

/** Notes and reasons may be sent empty from an untouched form field. */
export const note = (body: Body, field: string): string | undefined =>
  body[field] === "" ? undefined : optionalText(body, field, 500);

export function email(body: Body, field: string): string {
  const v = text(body, field, 254);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw invalid(field, "Enter a valid email address.");
  return v;
}
export function integer(body: Body, field: string, min: number, max: number): number {
  const v = body[field];
  if (typeof v !== "number" || !Number.isInteger(v)) throw invalid(field, "Enter a whole number.");
  if (v < min) throw invalid(field, "Value too low.");
  if (v > max) throw invalid(field, "Value too high.");
  return v;
}
export function oneOf<const T extends string>(body: Body, field: string, options: readonly T[]): T {
  const match = options.find((o) => o === body[field]);
  if (match === undefined) throw invalid(field, `Use one of: ${options.join(", ")}.`);
  return match;
}
export function strings(body: Body, field: string): string[] {
  const v = body[field];
  if (!Array.isArray(v) || !v.every((x): x is string => typeof x === "string")) throw invalid(field, "Send a list of text values.");
  return v;
}

export function clientIds(body: Body, allowed: string[]): string[] {
  const ids = [...new Set(strings(body, "client_ids"))];
  if (!ids.every((id) => allowed.includes(id))) throw invalid("client_ids", "Unknown client.");
  return ids;
}

/** Says the same as the form, so a refusal by the API reads like one on the page. */
function limit(body: Body, field: LimitField): number {
  const v = body[field];
  if (typeof v !== "number" || !Number.isInteger(v)) throw invalid(field, "Enter a whole number.");
  const error = limitError(field, v);
  if (error) throw invalid(field, error);
  return v;
}

export function policy(body: Body): S["PolicyInput"] {
  const errors: { field: string; message: string }[] = [];
  const check = <T>(read: () => T): T => {
    try {
      return read();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      errors.push(...(e.fields ?? []));
      return undefined as T;
    }
  };
  const result: S["PolicyInput"] = {
    refund_approval_threshold_cents: check(() => limit(body, "refund_approval_threshold_cents")),
    daily_refund_cap_cents: check(() => limit(body, "daily_refund_cap_cents")),
    max_replies_per_day: check(() => limit(body, "max_replies_per_day")),
    reply_approval: check(() => oneOf(body, "reply_approval", ["never", "low_confidence", "always"])),
    low_confidence_percent: check(() => limit(body, "low_confidence_percent")),
    monthly_budget_cents: check(() => limit(body, "monthly_budget_cents")),
    max_spend_per_run_cents: check(() => limit(body, "max_spend_per_run_cents")),
    max_repeat_calls: check(() => limit(body, "max_repeat_calls")),
    max_actions_per_run: check(() => limit(body, "max_actions_per_run")),
    approval_timeout_minutes: check(() => limit(body, "approval_timeout_minutes")),
    enabled_tools: check(() =>
      strings(body, "enabled_tools").map((name) => {
        const tool = AGENT_TOOLS.find((t) => t.name === name);
        if (!tool) throw invalid("enabled_tools", `Unknown tool ${name}.`);
        return tool.name;
      }),
    ),
    blocked_tools: check(() => {
      const names = strings(body, "blocked_tools");
      if (!names.every((n) => /^[a-z][a-z0-9_]{0,63}$/.test(n))) throw invalid("blocked_tools", "Use lowercase letters, numbers and underscores.");
      return names;
    }),
    model_id: check(() => oneOf(body, "model_id", AVAILABLE_MODELS.map((m) => m.id))),
    tone: check(() => (body.tone === "" ? "" : text(body, "tone", 1000))),
    guidance: check(() => {
      const rules = strings(body, "guidance");
      if (rules.length > 20 || rules.some((r) => !r.trim() || r.length > 200)) throw invalid("guidance", "Use up to 20 rules of 200 characters or fewer.");
      return rules;
    }),
  };
  // The SDK treats unknown policy keys as errors, so the API does too.
  for (const key of Object.keys(body)) if (!(key in result)) errors.push({ field: key, message: "Unknown setting." });
  if (errors.length) throw new ApiError(422, "invalid", "Check the highlighted fields.", errors);
  return result;
}
