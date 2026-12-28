import type { components } from "@/api/schema";

type LogEvent = components["schemas"]["LogEvent"];
export type EventStatus = LogEvent["outcome"] | "sent_for_approval";

/** The events after a call that belong to it: everything up to the run's next call, oldest first. */
export function ownEvents(event: LogEvent, events: LogEvent[]): LogEvent[] {
  const later = events.filter((e) => e.run_id === event.run_id && e.seq > event.seq).sort((a, b) => a.seq - b.seq);
  const nextCall = later.findIndex((e) => e.kind === "tool_call");
  return nextCall === -1 ? later : later.slice(0, nextCall);
}

/**
 * What to show for a log event. The log is only ever added to, so a tool call keeps the outcome it was
 * written with, even when the call then waits for a person or is refused. The events after it tell.
 * `events` is everything known about the run, in any order. Newer events must not be missing.
 */
export function eventStatus(event: LogEvent, events: LogEvent[]): EventStatus {
  if (event.kind !== "tool_call" && event.kind !== "approval_requested") return event.outcome;

  const own = ownEvents(event, events);
  const decision = own.find((e) => e.kind === "human_decision");

  if (event.kind === "approval_requested") return decision ? "sent_for_approval" : "approval_requested";
  if (own.some((e) => e.kind === "approval_requested")) return decision?.outcome ?? "approval_requested";
  return own.find((e) => e.outcome === "blocked" || e.outcome === "error")?.outcome ?? event.outcome;
}
