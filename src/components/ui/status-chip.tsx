import { cn } from "@/lib/cn";

const amber = { chip: "border-warning/40 bg-warning/15 text-warning", dot: "bg-warning" };
const green = { chip: "border-success/40 bg-success/15 text-success", dot: "bg-success" };
const red = { chip: "border-danger/40 bg-danger/15 text-danger-text", dot: "bg-danger" };
const grey = { chip: "border-border bg-raised text-muted", dot: "bg-muted" };

const STATUSES = {
  waiting: { label: "Waiting", ...amber },
  approved: { label: "Approved", ...green },
  denied: { label: "Denied", ...red },
  blocked: { label: "Blocked", ...red },
  healthy: { label: "Healthy", ...green },
  stopped: { label: "Stopped", ...red },
  cancelled: { label: "Cancelled", ...grey },
  // Nobody decided, so it must not look like Denied, Cancelled or Waiting.
  timed_out: { label: "Timed out", chip: "border-warning/40 text-muted", dot: "border border-warning" },
  draft: { label: "Draft", ...grey },
  escalated: { label: "Escalated", ...amber },
  review_needed: { label: "Review needed", ...amber },
};

export type Status = keyof typeof STATUSES;
export const ALL_STATUSES = Object.keys(STATUSES) as Status[];

/** The label is always shown, so the color is never the only sign of status. */
export function StatusChip({ status }: { status: Status }) {
  const { label, chip, dot } = STATUSES[status];
  return (
    <span className={cn("inline-flex h-5.5 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap", chip)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
      {label}
    </span>
  );
}
