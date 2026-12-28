"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleHelp, LoaderCircle, TriangleAlert } from "lucide-react";
import { logIntegrityQuery } from "@/api/shell";
import { cn } from "@/lib/cn";
import { formatQuantity } from "@/lib/format";

const STATES = {
  checking: { icon: LoaderCircle, text: "Checking log…", style: "border-border text-muted" },
  verified: { icon: CircleCheck, text: "Log verified", style: "border-success/40 bg-success/15 text-success" },
  broken: { icon: TriangleAlert, text: "Log check failed", style: "border-danger bg-danger/15 text-fg" },
  unknown: { icon: CircleHelp, text: "Log status unavailable", style: "border-border text-muted" },
};

/** The chip on its own. The size is of the log that was checked, and only for one client or one run. */
export function LogStatus({ state, records }: { state: keyof typeof STATES; records?: number | undefined }) {
  const { icon: Icon, text, style } = STATES[state];
  return (
    <span role="status" className={cn("inline-flex h-7 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap", style)}>
      <Icon aria-hidden className="size-3.5" />
      {text}
      {records !== undefined && ` • ${formatQuantity(records, "record")}`}
    </span>
  );
}

/** Says "verified" only when the API's latest answer says so. With a client, checks that client's log only and shows its size. */
export function LogChip({ clientId }: { clientId?: string }) {
  const { data, isPending, isError } = useQuery(logIntegrityQuery(clientId));
  return <LogStatus state={isPending ? "checking" : isError ? "unknown" : data.status} records={clientId && !isError ? data?.record_count : undefined} />;
}
