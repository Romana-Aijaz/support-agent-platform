import type { components } from "@/api/schema";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { eventStatus, type EventStatus } from "@/lib/event-status";
import { formatMoney, formatWhen } from "@/lib/format";
import { safeText } from "@/lib/redact";

type LogEvent = components["schemas"]["LogEvent"];

export const EVENT_STATUSES: Record<EventStatus, { label: string; dot: string }> = {
  allowed: { label: "Allowed", dot: "bg-success" },
  approved: { label: "Approved", dot: "bg-success" },
  completed: { label: "Completed", dot: "bg-success" },
  approval_requested: { label: "Waiting for approval", dot: "bg-warning" },
  sent_for_approval: { label: "Sent for approval", dot: "bg-muted" },
  timed_out: { label: "Timed out", dot: "bg-warning" },
  blocked: { label: "Blocked", dot: "bg-danger" },
  denied: { label: "Denied", dot: "bg-danger" },
  error: { label: "Error", dot: "bg-danger" },
  stopped: { label: "Stopped", dot: "bg-danger" },
  cancelled: { label: "Cancelled", dot: "bg-muted" },
  ignored: { label: "Ignored", dot: "bg-muted" },
};

interface Props {
  /** The events to show. */
  events: LogEvent[];
  /** Everything loaded, also what is not shown: later events decide how an earlier one reads. */
  known: LogEvent[];
  timezone: string;
  /** For a list that covers more than one run. */
  showRun?: boolean;
}

/** Event text is untrusted and always rendered as plain text. */
export function EventList({ events, known, timezone, showRun = false }: Props) {
  return (
    <ol>
      {events.map((e) => {
        const { label, dot } = EVENT_STATUSES[eventStatus(e, known)];
        const amount = e.args.amount_cents;
        return (
          <li key={e.id} className="group flex gap-2.5 text-sm">
            <time dateTime={e.created_at} className="w-16 shrink-0 pt-0.5 text-xs text-muted">
              {formatWhen(e.created_at, timezone, now())}
            </time>
            <span aria-hidden className="flex flex-col items-center">
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot)} />
              <span className="my-1 w-px flex-1 bg-border group-last:hidden" />
            </span>
            <div className="min-w-0 flex-1 pb-3 wrap-anywhere group-last:pb-0">
              <p>
                {safeText(e.summary)}
                {typeof amount === "number" && ` • ${formatMoney(amount)}`}
              </p>
              <p className="text-xs text-muted">{showRun ? `${e.run_number} • ${label}` : label}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
