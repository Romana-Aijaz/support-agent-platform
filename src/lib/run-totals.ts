import type { components } from "@/api/schema";

type LogEvent = components["schemas"]["LogEvent"];

/** Counted from the run's own records, oldest first. Each record holds the running totals, so the last one has the run's. */
export function runTotals(events: LogEvent[]): { records: number; actions: number; spendCents: number; tokens: number } {
  const last = events.at(-1);
  return {
    records: events.length,
    actions: events.filter((e) => e.kind === "tool_call").length,
    spendCents: last?.spend_so_far_cents ?? 0,
    tokens: last?.tokens_so_far ?? 0,
  };
}
