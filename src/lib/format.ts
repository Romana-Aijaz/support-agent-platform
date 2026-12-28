/** Money is integer cents everywhere else. This is the only place it becomes text. */
export function formatMoney(cents: number, { hideZeroCents = false } = {}): string {
  const digits = hideZeroCents && cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
}

/** "$2.69 of $300" */
export const formatSpend = (costCents: number, budgetCents: number): string => `${formatMoney(costCents)} of ${formatMoney(budgetCents, { hideZeroCents: true })}`;

export const formatCount = (n: number): string => new Intl.NumberFormat("en-US").format(n);

/** "1 store", "3 stores" */
export const formatQuantity = (n: number, noun: string): string => `${formatCount(n)} ${noun}${n === 1 ? "" : "s"}`;

/** Rounds down, so 99.9% never reads as 100%. */
export const formatPercent = (ratio: number): string => (ratio > 0 && ratio < 0.01 ? "less than 1%" : `${formatCount(Math.floor(ratio * 100 + 1e-9))}%`);

export const formatMonth = (at: Date, timeZone: string): string => new Intl.DateTimeFormat("en-US", { month: "long", timeZone }).format(at);

/** "10:22 AM" for today, "Dec 27, 4:40 PM" for any other day. `date` always adds the day, `seconds` shows "10:22:05 AM". */
export function formatWhen(iso: string, timeZone: string, now: Date, { seconds = false, date: alwaysDate = false } = {}): string {
  const at = new Date(iso);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone }).format(d);
  const date = !alwaysDate && day(at) === day(now) ? {} : ({ month: "short", day: "numeric" } as const);
  // Some engines put a narrow no-break space before AM and PM.
  return new Intl.DateTimeFormat("en-US", { ...date, hour: "numeric", minute: "2-digit", ...(seconds && { second: "2-digit" as const }), timeZone }).format(at).replaceAll("\u202f", " ");
}

/** "Dec 21–27". `to` is exclusive, as in the API, so the day before it is the last one shown. */
export const formatDayRange = (from: string, to: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).formatRange(new Date(from), new Date(Date.parse(to) - 1)).replace(/\s*–\s*/, "–");

/** "19m", "2h 5m" */
export function formatWait(sinceIso: string, now: Date): string {
  const minutes = Math.max(Math.floor((now.getTime() - Date.parse(sinceIso)) / 60_000), 0);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** "45s", "2m 14s", "1h 5m" */
export function formatDuration(seconds: number): string {
  const s = Math.max(Math.floor(seconds), 0);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function formatAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${formatQuantity(Math.floor(hours / 24), "day")} ago`;
}
