import { formatCount, formatMoney } from "./format";

/** The same limits as PolicyInput in contract/openapi.yaml. A test compares the two. */
export const LIMITS = {
  refund_approval_threshold_cents: { min: 0, max: 500_000 },
  daily_refund_cap_cents: { min: 0, max: 500_000 },
  max_replies_per_day: { min: 0, max: 1000 },
  low_confidence_percent: { min: 0, max: 100 },
  monthly_budget_cents: { min: 0, max: 10_000_000 },
  max_spend_per_run_cents: { min: 1, max: 10_000 },
  max_repeat_calls: { min: 1, max: 20 },
  max_actions_per_run: { min: 1, max: 200 },
  approval_timeout_minutes: { min: 1, max: 1440 },
} as const;
export type LimitField = keyof typeof LIMITS;

export const TONE_MAX = 1000;
export const GUIDANCE_MAX = 20;
export const GUIDANCE_LENGTH = 200;

const isMoney = (field: LimitField): boolean => field.endsWith("_cents");

/** Why a value is not allowed, or null. The mock API answers with these words too. */
export function limitError(field: LimitField, value: number): string | null {
  const { min, max } = LIMITS[field];
  const show = (n: number) => (isMoney(field) ? formatMoney(n, { hideZeroCents: true }) : formatCount(n));
  if (value > max) return `Value too high. Maximum allowed is ${show(max)}.`;
  if (value < min) return `Value too low. Minimum allowed is ${show(min)}.`;
  return null;
}

const WHOLE = String.raw`(\d+|\d{1,3}(?:,\d{3})+)`;
const DOLLARS = new RegExp(String.raw`^(-?)\$?${WHOLE}(?:\.(\d{1,2}))?$`);
const COUNT = new RegExp(`^(-?)${WHOLE}$`);

/** "1,250.5" to 125050, or null when it is not an amount. Works on the digits, so no cent is lost to rounding. */
export function dollarsToCents(text: string): number | null {
  const match = DOLLARS.exec(text.trim());
  if (!match) return null;
  const [, sign, whole = "", fraction = ""] = match;
  const cents = Number(whole.replaceAll(",", "") + fraction.padEnd(2, "0"));
  return sign && cents ? -cents : cents;
}

function toCount(text: string): number | null {
  const match = COUNT.exec(text.trim());
  return match && Number(`${match[1]}${match[2]!.replaceAll(",", "")}`);
}

/** What someone typed, as the number to store, or what is wrong with it. */
export function readLimit(field: LimitField, text: string): { value: number } | { error: string } {
  const money = isMoney(field);
  if (!text.trim()) return { error: money ? "Enter an amount." : "Enter a number." };
  const value = money ? dollarsToCents(text) : toCount(text);
  if (value === null) return { error: money ? "Enter an amount in dollars, such as 100 or 99.50." : "Enter a whole number." };
  const error = limitError(field, value);
  return error ? { error } : { value };
}

/** The stored number as it is typed: "5,000" or "99.50". */
export const limitText = (field: LimitField, value: number): string => (isMoney(field) ? formatMoney(value, { hideZeroCents: true }).replace("$", "") : formatCount(value));
