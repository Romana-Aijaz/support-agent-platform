"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleHelp, LoaderCircle, TriangleAlert } from "lucide-react";
import { logIntegrityQuery } from "@/api/shell";
import { cn } from "@/lib/cn";

const STATES = {
  checking: { icon: LoaderCircle, text: "Checking log…", style: "border-border text-muted" },
  verified: { icon: CircleCheck, text: "Log verified", style: "border-success/40 bg-success/15 text-success" },
  broken: { icon: TriangleAlert, text: "Log check failed", style: "border-danger bg-danger/15 text-fg" },
  unknown: { icon: CircleHelp, text: "Log status unavailable", style: "border-border text-muted" },
};

/** Says "verified" only when the API's latest answer says so. */
export function LogChip() {
  const { data, isPending, isError } = useQuery(logIntegrityQuery);
  const { icon: Icon, text, style } = STATES[isPending ? "checking" : isError ? "unknown" : data.status];
  return (
    <span role="status" className={cn("inline-flex h-7 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap", style)}>
      <Icon aria-hidden className="size-3.5" />
      {text}
    </span>
  );
}
