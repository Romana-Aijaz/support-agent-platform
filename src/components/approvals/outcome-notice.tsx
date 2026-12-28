import { CircleCheck, CircleSlash, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Approval } from "@/api/approvals";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatWhen } from "@/lib/format";
import { statusAt, timeoutMinutes } from "./approval-text";

type Tone = "success" | "warning" | "danger" | "neutral";
const TONES: Record<Tone, { box: string; icon: string }> = {
  success: { box: "border-success/40 bg-success/15", icon: "text-success" },
  warning: { box: "border-warning/50 bg-warning/15", icon: "text-warning" },
  danger: { box: "border-danger/40 bg-danger/15", icon: "text-danger" },
  neutral: { box: "border-border bg-raised", icon: "text-muted" },
};

function describe(a: Approval, status: Exclude<Approval["status"], "pending">, timezone: string): { tone: Tone; icon: LucideIcon; title: string; text: ReactNode } {
  const refund = a.type === "refund";
  const action = refund ? "refund" : "reply";
  const notDone = refund ? "The refund was not issued." : "The reply was not sent.";
  const who = a.decided_by?.name ?? "a team member";
  const when = a.decided_at && formatWhen(a.decided_at, timezone, now());

  switch (status) {
    case "denied": return { tone: "danger", icon: CircleSlash, title: `Denied by ${who}`, text: `${when}. ${notDone}` };
    case "cancelled": return { tone: "neutral", icon: CircleSlash, title: "Cancelled by Stop agent", text: `${who} stopped the agent, ${when}. Nobody approved or denied this. ${notDone}` };
    case "timed_out": return { tone: "warning", icon: Clock, title: `Timed out after ${timeoutMinutes(a)} min`, text: `Nobody answered in time. ${notDone}` };
    case "approved":
      switch (a.execution_status) {
        case "executed": return { tone: "success", icon: CircleCheck, title: `Approved by ${who}`, text: `${when}. ${refund ? "The refund was issued." : "The reply was sent."}` };
        case "manual_required":
          return {
            tone: "warning",
            icon: TriangleAlert,
            title: "Approved, but nothing was executed",
            text: `Approved by ${who}, ${when}. The connection is read-only, so ${refund ? "no refund was issued. A person must issue it in the store" : "no reply was sent. A person must send it from the inbox"}.`,
          };
        case "failed": return { tone: "danger", icon: TriangleAlert, title: "Approved, but the action failed", text: `Approved by ${who}, ${when}. Check the ${refund ? "store" : "inbox"} before doing the ${action} by hand.` };
        case "not_executed": return { tone: "neutral", icon: Clock, title: `Approved by ${who}`, text: `${when}. The ${action} has not run yet.` };
      }
  }
}

/** How a request ended: who decided, and what was or was not executed. */
export function OutcomeNotice({ approval, timezone }: { approval: Approval; timezone: string }) {
  const status = statusAt(approval, now());
  if (status === "pending") return null;
  const { tone, icon: Icon, title, text } = describe(approval, status, timezone);
  return (
    <div className={cn("flex gap-3 rounded-lg border px-4 py-3 text-sm", TONES[tone].box)}>
      <Icon aria-hidden className={cn("mt-0.5 size-4.5 shrink-0", TONES[tone].icon)} />
      <div className="min-w-0 wrap-anywhere">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5">{text}</p>
        {approval.note && <p className="mt-1.5 text-muted">Note: {approval.note}</p>}
      </div>
    </div>
  );
}
