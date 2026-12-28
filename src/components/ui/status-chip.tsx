import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const TONES = {
  indigo: { chip: "border-primary/50 bg-primary/20 text-fg", dot: "bg-primary" },
  amber: { chip: "border-warning/40 bg-warning/15 text-warning", dot: "bg-warning" },
  green: { chip: "border-success/40 bg-success/15 text-success", dot: "bg-success" },
  red: { chip: "border-danger/40 bg-danger/15 text-danger-text", dot: "bg-danger" },
  grey: { chip: "border-border bg-raised text-muted", dot: "bg-muted" },
  // Nobody decided, so it must not look like Denied, Cancelled or Waiting.
  unanswered: { chip: "border-warning/40 text-muted", dot: "border border-warning" },
};
export type Tone = keyof typeof TONES;

const STATUSES = {
  waiting: { label: "Waiting", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  denied: { label: "Denied", tone: "red" },
  blocked: { label: "Blocked", tone: "red" },
  healthy: { label: "Healthy", tone: "green" },
  stopped: { label: "Stopped", tone: "red" },
  cancelled: { label: "Cancelled", tone: "grey" },
  timed_out: { label: "Timed out", tone: "unanswered" },
  draft: { label: "Draft", tone: "grey" },
  escalated: { label: "Escalated", tone: "amber" },
  review_needed: { label: "Review needed", tone: "amber" },
  // With "stopped", these cover every status a run can have.
  queued: { label: "Queued", tone: "grey" },
  running: { label: "Running", tone: "indigo" },
  waiting_approval: { label: "Waiting for approval", tone: "amber" },
  completed: { label: "Completed", tone: "green" },
  failed: { label: "Failed", tone: "red" },
} satisfies Record<string, { label: string; tone: Tone }>;

export type Status = keyof typeof STATUSES;
export const ALL_STATUSES = Object.keys(STATUSES) as Status[];
export const statusLabel = (status: Status): string => STATUSES[status].label;

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex h-5.5 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap", TONES[tone].chip)}>{children}</span>;
}

/** The label is always shown, so the color is never the only sign of status. */
export function StatusChip({ status }: { status: Status }) {
  const { label, tone } = STATUSES[status];
  return (
    <Pill tone={tone}>
      <span aria-hidden className={cn("size-1.5 rounded-full", TONES[tone].dot)} />
      {label}
    </Pill>
  );
}
