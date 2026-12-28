"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiFailure } from "@/api/client";
import { policyPreviewQuery } from "@/api/policy";
import type { components } from "@/api/schema";
import { sessionQuery } from "@/api/session";
import { cn } from "@/lib/cn";
import { formatCount, formatDayRange, formatQuantity } from "@/lib/format";
import { NOT_ENFORCED_RULES, type PolicySettings } from "@/lib/policy-form";
import { ruleText } from "@/lib/rules";
import { LoadError } from "../approvals/load-error";
import { NotEnforced } from "../ui/rule-field";
import { Skeleton } from "../ui/skeleton";

type Preview = components["schemas"]["PolicyPreview"];
const DELAY_MS = 500;

/** The last draft that stayed the same for a moment, so typing does not send a request per key. */
function useSettled(draft: PolicySettings): PolicySettings {
  const text = JSON.stringify(draft);
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return JSON.parse(settled) as PolicySettings;
}

function Count({ value, label, note, danger = false }: { value: number; label: string; note: string; danger?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn("rounded-lg border border-l-4 border-border bg-canvas/40 px-3.5 py-3", danger ? "border-l-danger" : "border-l-warning")}>
      <p className={cn("text-2xl font-semibold", danger ? "text-danger-text" : "text-warning")}>{formatCount(value)}</p>
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}

export function PreviewResult({ preview: p, thresholdCents, timezone }: { preview: Preview; thresholdCents: number; timezone: string }) {
  return (
    <>
      <p className="mb-3.5 text-sm text-muted">
        Replayed against {formatQuantity(p.actions_evaluated, "logged action")} from {formatDayRange(p.from, p.to, timezone)}.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Count danger value={p.blocked} label="Blocked" note="Would be stopped" />
        <Count value={p.sent_for_approval} label="Sent for approval" note="Would pause for review" />
      </div>
      {p.by_rule.length > 0 ? (
        <ul className="mt-3.5 list-disc space-y-1.5 pl-5 text-sm">
          {p.by_rule.map((r) => (
            <li key={`${r.rule_id} ${r.outcome}`}>
              {ruleText({ id: r.rule_id, threshold_cents: r.rule_id === "refund_over_threshold" ? thresholdCents : null, threshold_percent: null })}: {formatCount(r.count)}{" "}
              {r.outcome === "blocked" ? "blocked" : "sent for approval"}
              {NOT_ENFORCED_RULES.includes(r.rule_id) && (
                <>
                  {" "}
                  <NotEnforced>(not enforced yet)</NotEnforced>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3.5 text-sm">No rule would have stepped in.</p>
      )}
    </>
  );
}

/** `draft` is null while a field has an error. Nothing here is saved. */
export function PolicyPreview({ clientId, draft, saved, timezone }: { clientId: string; draft: PolicySettings | null; saved: PolicySettings; timezone: string }) {
  const settled = useSettled(draft ?? saved);
  const { data, error, isFetching, isPlaceholderData, refetch } = useQuery({ ...policyPreviewQuery(clientId, settled), enabled: draft !== null });
  const cache = useQueryClient();
  const refused = error instanceof ApiFailure && error.status === 403;
  useEffect(() => {
    if (refused) void cache.invalidateQueries({ queryKey: sessionQuery.queryKey }); // The role has changed.
  }, [refused, cache]);

  const updating = draft !== null && (isPlaceholderData || JSON.stringify(draft) !== JSON.stringify(settled));
  return (
    <section aria-label="Policy preview" className="rounded-xl border border-border bg-surface px-4.5 py-4">
      <div className="mb-1 flex items-start justify-between gap-2">
        <h2 className="text-base font-semibold">Preview what this would have done last week</h2>
        <span role="status" className="pt-0.5 text-xs whitespace-nowrap text-muted">
          {updating && "Updating…"}
        </span>
      </div>
      {draft === null ? (
        <p className="text-sm text-muted">Fix the highlighted values to see the preview.</p>
      ) : error ? (
        <LoadError busy={isFetching} onRetry={() => void refetch()}>
          {refused ? "Only an admin can preview rules." : "Could not load the preview."}
        </LoadError>
      ) : data ? (
        <PreviewResult preview={data} thresholdCents={settled.refund_approval_threshold_cents} timezone={timezone} />
      ) : (
        <div role="status" className="space-y-3 pt-2">
          <span className="sr-only">Loading preview</span>
          <Skeleton className="w-2/3" />
          <Skeleton className="h-16" />
        </div>
      )}
    </section>
  );
}
