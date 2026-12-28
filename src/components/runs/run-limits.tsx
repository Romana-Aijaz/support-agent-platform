import { CircleCheck, TriangleAlert } from "lucide-react";
import type { Run } from "@/api/runs";
import { cn } from "@/lib/cn";
import { formatCount, formatMoney } from "@/lib/format";
import { Meter } from "../ui/meter";
import { Pill } from "../ui/status-chip";

function Limit({ label, used, limit, format }: { label: string; used: number; limit: number; format: (n: number) => string }) {
  const text = `${format(used)} of ${format(limit)}`;
  return (
    <div>
      <p className="mb-2 flex justify-between gap-2 text-sm font-medium">
        <span>{label}</span>
        <span>{text}</span>
      </p>
      <Meter label={`${label} limit for this run`} used={used} limit={limit} valueText={text} />
    </div>
  );
}

export function RunLimits({ limits, loopCheck, spendCents, actions }: { limits: Run["limits"]; loopCheck: Run["loop_check"]; spendCents: number; actions: number }) {
  const ok = loopCheck === "ok";
  const Icon = ok ? CircleCheck : TriangleAlert;
  return (
    <section aria-labelledby="run-limits" className="min-w-0 rounded-xl border border-border bg-surface">
      <h2 id="run-limits" className="border-b border-border px-5 py-3.5 text-base font-semibold">
        Run limits
      </h2>
      <div className="space-y-5 p-5">
        <Limit label="Spend" used={spendCents} limit={limits.max_spend_cents} format={formatMoney} />
        <Limit label="Actions" used={actions} limit={limits.max_actions} format={formatCount} />
        <div className="flex items-start gap-2.5 text-sm">
          <Icon aria-hidden className={cn("size-5 shrink-0", ok ? "text-success" : "text-danger")} />
          <div className="flex-1">
            <p className="font-medium">Loop check</p>
            <p className="mt-0.5 text-xs text-muted">{ok ? "No repeated tool calls detected" : "The agent kept repeating a tool call"}</p>
          </div>
          <Pill tone={ok ? "green" : "red"}>{ok ? "OK" : "Tripped"}</Pill>
        </div>
      </div>
    </section>
  );
}
