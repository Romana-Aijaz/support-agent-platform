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

export function formatAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${formatQuantity(Math.floor(hours / 24), "day")} ago`;
}
