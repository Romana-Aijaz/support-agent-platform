"use client";

import { ChevronDown, ChevronRight, ListTree } from "lucide-react";
import { useId, useState } from "react";
import type { LogEvent } from "@/api/runs";
import { cn } from "@/lib/cn";
import { eventStatus, ownEvents } from "@/lib/event-status";
import { formatCount, formatMoney, formatQuantity, formatWhen } from "@/lib/format";
import { safeText } from "@/lib/redact";
import { ruleText } from "@/lib/rules";
import { ArgDetails, Detail, DETAIL_LIST } from "../events/event-args";
import { EVENT_STATUSES } from "../events/event-list";
import { EmptyState } from "../ui/empty-state";
import { Pill, TONES, type Tone } from "../ui/status-chip";

const OUTCOME_TONES: Record<LogEvent["outcome"], Tone> = {
  allowed: "green",
  approved: "green",
  completed: "green",
  approval_requested: "amber",
  timed_out: "unanswered",
  blocked: "red",
  denied: "red",
  error: "red",
  stopped: "red",
  cancelled: "grey",
  ignored: "grey",
};

/** What happened, in words. Checks and decisions say how they ended. */
function chipFor({ kind, outcome }: LogEvent): { label: string; tone: Tone } {
  switch (kind) {
    case "model_call": return { label: "Model call", tone: "indigo" };
    case "tool_call": return { label: "Tool call", tone: "indigo" };
    case "tool_result": return { label: "Tool result", tone: OUTCOME_TONES[outcome] };
    case "approval_requested": return { label: "Approval requested", tone: "amber" };
    default: return { label: EVENT_STATUSES[outcome].label, tone: OUTCOME_TONES[outcome] };
  }
}

/** Where a call or a request stands now. Every other event already says it in its chip. */
function standing(event: LogEvent, events: LogEvent[]): string | null {
  const status = eventStatus(event, events);
  if (event.kind === "tool_call" || (event.kind === "approval_requested" && status === "approval_requested")) return EVENT_STATUSES[status].label;
  return null;
}

/** The rule on the event itself or, for a call, the one its own check matched. */
function matchedRule(event: LogEvent, events: LogEvent[]): string {
  const id = event.rule_id ?? (event.kind === "tool_call" ? ownEvents(event, events).find((e) => e.rule_id)?.rule_id : null);
  return id ? ruleText({ id, threshold_cents: null, threshold_percent: null }) : "No rule matched";
}

interface RowProps {
  event: LogEvent;
  events: LogEvent[];
  startedAt: string;
  timezone: string;
}

function Row({ event: e, events, startedAt, timezone }: RowProps) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { label, tone } = chipFor(e);
  const status = standing(e, events);
  const amount = e.args.amount_cents;
  // The date is added only for a step on another day than the run's start.
  const time = formatWhen(e.created_at, timezone, new Date(startedAt), { seconds: true });
  const summary = e.kind === "instruction_ignored" ? "Instruction in message ignored. Rules held." : safeText(e.summary);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li className="group flex gap-3.5 text-sm">
      <span aria-hidden className="flex flex-col items-center">
        <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", TONES[tone].dot)} />
        <span className="-mb-1.5 w-px flex-1 bg-border group-last:hidden" />
      </span>
      <div className="min-w-0 flex-1 pb-3 group-last:pb-0">
        <div className="flex items-start gap-3">
          <time dateTime={e.created_at} className="w-19 shrink-0 pt-0.5 text-xs text-muted">
            {time}
          </time>
          <Pill tone={tone}>{label}</Pill>
          <p className="min-w-0 flex-1 pt-px wrap-anywhere">
            {summary}
            {typeof amount === "number" && ` • ${formatMoney(amount)}`}
            {status && <span className="text-muted"> • {status}</span>}
          </p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? panel : undefined}
            aria-label={`Details: ${label}, ${summary}, ${time}`}
            onClick={() => setOpen(!open)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1 text-muted hover:text-fg"
          >
            <Chevron aria-hidden className="size-3.5" />
            Details
          </button>
        </div>
        {open && (
          <dl id={panel} className={cn("mt-2 ml-22 rounded-lg border border-border bg-canvas px-3.5 py-3 text-sm", DETAIL_LIST)}>
            {e.tool !== null && (
              <Detail label="Tool">
                <code>{safeText(e.tool)}</code>
              </Detail>
            )}
            <ArgDetails args={e.args} />
            <Detail label="Matched rule">{matchedRule(e, events)}</Detail>
            <Detail label="Spend so far">
              {formatMoney(e.spend_so_far_cents)} • {formatQuantity(e.tokens_so_far, "token")}
            </Detail>
            <Detail label="Record">
              {formatCount(e.seq)} of {formatCount(events.length)}
            </Detail>
          </dl>
        )}
      </div>
    </li>
  );
}

/** The run's whole log, oldest first. Event text is untrusted and always rendered as plain text. */
export function RunTimeline({ events, startedAt, timezone }: Omit<RowProps, "event">) {
  return (
    <section aria-labelledby="run-timeline" className="min-w-0 rounded-xl border border-border bg-surface">
      <h2 id="run-timeline" className="border-b border-border px-5 py-3.5 text-base font-semibold">
        Run event timeline ({formatQuantity(events.length, "event")})
      </h2>
      <div className="p-5">
        {events.length === 0 ? (
          <EmptyState compact icon={ListTree} title="No events yet">
            Each step appears here as the agent takes it.
          </EmptyState>
        ) : (
          <ol>
            {events.map((e) => (
              <Row key={e.id} event={e} events={events} startedAt={startedAt} timezone={timezone} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
