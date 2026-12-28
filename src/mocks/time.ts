/** Calendar day (YYYY-MM-DD) of an instant in the agency's timezone. */
export function localDay(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
export const localMonth = (iso: string, timezone: string): string => localDay(iso, timezone).slice(0, 7);

/** Start of a local calendar day as an ISO instant. */
export function startOfLocalDay(day: string, timezone: string): string {
  const base = Date.parse(`${day}T00:00:00Z`);
  // Offsets run from -14h to +12h, in quarter hours. The first match is midnight.
  for (let q = -14 * 4; q <= 14 * 4; q++) {
    const at = new Date(base + q * 15 * 60_000).toISOString();
    if (localDay(at, timezone) === day) return at;
  }
  throw new Error(`No midnight for ${day} in ${timezone}`);
}
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
