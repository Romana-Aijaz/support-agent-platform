"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleHelp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode, type RefObject } from "react";
import { ApiFailure } from "@/api/client";
import { clientOverviewQuery } from "@/api/clients";
import { isActive, pollWhileActive, runQuery, type Run, type RunDetail } from "@/api/runs";
import { sessionQuery } from "@/api/session";
import { now } from "@/lib/clock";
import { formatCount, formatDuration, formatMoney, formatWhen } from "@/lib/format";
import { runIdIn } from "@/lib/routes";
import { runTotals } from "@/lib/run-totals";
import { useForcedState } from "@/lib/use-forced-state";
import { LoadError } from "../approvals/load-error";
import { StopAgent } from "../clients/stop-agent";
import { LogStatus } from "../shell/log-chip";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { SkeletonCard, SkeletonTable } from "../ui/skeleton";
import { StatusChip } from "../ui/status-chip";
import { RunLimits } from "./run-limits";
import { RunTimeline } from "./run-timeline";

const GRID = "grid items-start gap-4.5 lg:grid-cols-[2.05fr_1fr]";
const clientPath = (id: string): string => `/clients/${encodeURIComponent(id)}`;

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold">{children}</dd>
    </div>
  );
}

/** Stops the whole client, not only this run, so it is here on finished runs too. For admins only; the API enforces that. */
function StopControl({ clientId, focusAfter }: { clientId: string; focusAfter: RefObject<HTMLElement | null> }) {
  const { data, isError, isFetching, refetch } = useQuery({ ...clientOverviewQuery(clientId), refetchOnMount: "always" });
  if (!data) {
    if (!isError) return null;
    return (
      <Button variant="secondary" aria-disabled={isFetching} onClick={() => !isFetching && void refetch()}>
        Stop agent did not load. Try again
      </Button>
    );
  }
  return (
    <>
      {data.client.stopped_at && (
        <Link href={clientPath(clientId)} className="rounded-md text-sm font-medium text-primary hover:underline">
          Agent stopped. Go to resume
        </Link>
      )}
      <StopAgent client={data.client} focusAfter={focusAfter} />
    </>
  );
}

function durationText(run: Run): string {
  if (run.status === "queued") return "Not started";
  const seconds = (Date.parse(run.finished_at ?? now().toISOString()) - Date.parse(run.started_at)) / 1000;
  return isActive(run) ? `${formatDuration(seconds)} so far` : formatDuration(seconds);
}

function RunView({ detail: { run, events }, canStop, timezone }: { detail: RunDetail; canStop: boolean; timezone: string }) {
  const header = useRef<HTMLElement>(null);
  const totals = runTotals(events);
  return (
    <>
      <section ref={header} tabIndex={-1} aria-label="Run summary" className="mb-4.5 rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4.5">
          <h1 className="text-lg font-semibold">Run #{run.number}</h1>
          <Link href={clientPath(run.client.id)} className="inline-flex h-5.5 items-center rounded-full border border-border px-2 text-xs whitespace-nowrap hover:bg-raised">
            {run.client.name}
          </Link>
          <StatusChip status={run.status} />
          <LogStatus state={run.integrity} records={totals.records} />
          {canStop && (
            <div className="ml-auto flex items-center gap-3">
              <StopControl clientId={run.client.id} focusAfter={header} />
            </div>
          )}
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-3 px-5 py-4">
          <Stat label="Ticket">#{run.ticket_number}</Stat>
          <Stat label="Started">
            <time dateTime={run.started_at}>{formatWhen(run.started_at, timezone, now(), { date: true })}</time>
          </Stat>
          <Stat label="Duration">{durationText(run)}</Stat>
          <Stat label="Tokens">{formatCount(totals.tokens)}</Stat>
          <Stat label="Cost">{formatMoney(totals.spendCents)}</Stat>
          <Stat label="Model">{run.model_id}</Stat>
        </dl>
      </section>
      <div className={GRID}>
        <RunTimeline events={events} startedAt={run.started_at} timezone={timezone} />
        <RunLimits limits={run.limits} loopCheck={run.loop_check} spendCents={totals.spendCents} actions={totals.actions} />
      </div>
    </>
  );
}

export function RunScreen() {
  const id = runIdIn(usePathname()) ?? "";
  const session = useQuery(sessionQuery).data;
  const { forced, clear } = useForcedState({ empty: true });
  // "all" renders again after every poll, also when nothing changed, so the duration of an active run keeps moving.
  const { data, error, isFetching, refetch } = useQuery({ ...runQuery(id), enabled: !!session && !!id, refetchOnMount: "always", refetchInterval: pollWhileActive, notifyOnChangeProps: "all" });

  if (!session) return null;

  // The same answer for a run that does not exist and one at a client this person is not assigned to.
  if (forced !== "error" && error instanceof ApiFailure && error.status === 404) {
    return (
      <>
        <h1 className="mb-6 text-3xl font-semibold">Run not found</h1>
        <EmptyState icon={CircleHelp} title="There is no run here">
          <p>It may have been removed, or you may not be assigned to its client.</p>
          <Link href="/activity-logs" className="mt-4 inline-block rounded-md text-primary hover:underline">
            Go to Activity Logs
          </Link>
        </EmptyState>
      </>
    );
  }

  const failed = forced === "error" || (forced === null && error !== null);
  const shown = forced === null ? data : forced === "empty" && data ? { ...data, events: [] } : undefined;
  return (
    <>
      <Link href={data ? `/activity-logs?client_id=${encodeURIComponent(data.run.client.id)}` : "/activity-logs"} className="mb-3 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-primary hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        Back to activity logs
      </Link>
      {failed && (
        <div className="mb-5">
          <LoadError busy={isFetching} onRetry={() => (forced ? clear() : void refetch())}>
            {shown ? "Could not refresh. This run may be out of date." : "Could not load this run."}
          </LoadError>
        </div>
      )}
      {!failed && !shown && (
        <div className="space-y-4.5">
          <SkeletonCard label="Loading run" />
          <div className="rounded-xl border border-border bg-surface p-5">
            <SkeletonTable label="" rows={6} />
          </div>
        </div>
      )}
      {/* The key closes open details and dialogs when the page moves to another run. */}
      {shown && <RunView key={shown.run.id} detail={shown} canStop={session.user.role === "admin"} timezone={session.agency.timezone} />}
    </>
  );
}
