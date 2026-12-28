import { ShieldCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { ApprovalDetail } from "@/api/approvals";
import type { components } from "@/api/schema";
import { ruleReason, ruleText } from "@/lib/rules";
import { ArgDetails, DETAIL_LIST } from "../events/event-args";

type Args = components["schemas"]["LogEvent"]["args"];

/** The agent's own call that this request is about, as it was logged. */
function requestedArgs({ approval, run_events }: ApprovalDetail): Args {
  const asked = run_events.findLast((e) => e.kind === "approval_requested" && e.tool === approval.tool);
  const call = run_events.findLast((e) => e.kind === "tool_call" && e.tool === approval.tool && (!asked || e.seq < asked.seq));
  return call?.args ?? asked?.args ?? {};
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm wrap-anywhere">{children}</dd>
    </div>
  );
}

export function RuleNotice({ detail }: { detail: ApprovalDetail }) {
  return (
    <div className="flex gap-3 rounded-lg border border-l-4 border-warning/50 border-l-warning bg-warning/15 px-4 py-3 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-warning" />
      <div>
        <p className="font-semibold text-warning">Rule triggered: {ruleText(detail.approval.rule)}</p>
        <p className="mt-0.5">{ruleReason(detail.approval, requestedArgs(detail).confidence_percent)}</p>
      </div>
    </div>
  );
}

export function InstructionNotice() {
  return (
    <p className="flex items-center gap-2 text-sm">
      <ShieldCheck aria-hidden className="size-4.5 shrink-0 text-success" />
      Instruction in message ignored. Rules held.
    </p>
  );
}

export function RequestArgs({ detail }: { detail: ApprovalDetail }) {
  const args = requestedArgs(detail);
  return (
    <section aria-label="Redacted arguments" className="rounded-lg bg-canvas px-3.5 py-3 text-sm">
      <h3 className="mb-2 text-muted">
        <code className="text-fg">{detail.approval.tool}</code> with redacted arguments
      </h3>
      {Object.keys(args).length === 0 ? (
        <p>None</p>
      ) : (
        <dl className={DETAIL_LIST}>
          <ArgDetails args={args} />
        </dl>
      )}
    </section>
  );
}

/** Untrusted text, always rendered as plain text. */
export function MessageText({ children }: { children: string }) {
  return <p className="rounded-lg bg-raised px-3.5 py-3 text-sm whitespace-pre-wrap wrap-anywhere">{children}</p>;
}

export const DraftLabel = () => <span className="inline-flex h-5.5 items-center rounded-full border border-primary/50 bg-primary/20 px-2 text-xs font-medium">AI draft, not sent</span>;
