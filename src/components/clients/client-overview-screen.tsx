"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ApiFailure } from "@/api/client";
import { clientOverviewQuery, type Client } from "@/api/clients";
import { sessionQuery } from "@/api/session";
import { cn } from "@/lib/cn";
import { formatCount, formatMoney } from "@/lib/format";
import { HOME } from "@/lib/return-to";
import { canOpen, clientIdIn } from "@/lib/routes";
import { useForcedState } from "@/lib/use-forced-state";
import { LogChip } from "../shell/log-chip";
import { BudgetBar } from "../ui/budget-bar";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { ErrorBanner } from "../ui/error-banner";
import { ModeChip } from "../ui/mode-chip";
import { Skeleton, SkeletonTable } from "../ui/skeleton";
import { StatusChip } from "../ui/status-chip";
import { ClientActivity } from "./client-activity";
import { ClientAttention } from "./client-attention";
import { providerName } from "./client-card";
import { ClientControls } from "./client-controls";

const STATS_GRID = "mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4";
const STAT_CARD = "rounded-xl border p-5";
const PANELS_GRID = "grid items-start gap-5 lg:grid-cols-[2.1fr_1fr]";

interface StatProps {
  label: string;
  value: string;
  aside?: string;
  note: string;
  noteStyle?: string;
  attention?: boolean;
  children?: ReactNode;
}

function Stat({ label, value, aside, note, noteStyle = "text-muted", attention = false, children }: StatProps) {
  return (
    <div role="group" aria-label={label} className={cn(STAT_CARD, attention ? "border-warning/50 bg-warning/15" : "border-border bg-surface")}>
      <p className="text-sm text-muted">{label}</p>
      <p className="my-1 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold">{value}</span>
        {aside && <span className="text-xs text-muted">{aside}</span>}
      </p>
      <p className={cn("text-sm", noteStyle)}>{note}</p>
      {children}
    </div>
  );
}

/** Only this client's own totals. */
function Stats({ client: { name, totals: t } }: { client: Client }) {
  return (
    <section aria-label="This month" className={STATS_GRID}>
      <Stat
        label="Pending approvals"
        value={formatCount(t.pending_approvals)}
        attention={t.pending_approvals > 0}
        note={t.pending_approvals ? "Needs attention" : "Nothing waiting"}
        noteStyle={t.pending_approvals ? "text-warning" : undefined}
      />
      <Stat
        label="Blocked by policy"
        value={formatCount(t.blocked_actions)}
        note={t.blocked_actions ? "Guarded actions prevented" : "Nothing blocked"}
        noteStyle={t.blocked_actions ? "text-success" : undefined}
      />
      <Stat
        label="Cost this month"
        value={formatMoney(t.cost_cents)}
        aside={t.cost_per_ticket_cents === null ? undefined : `${formatMoney(t.cost_per_ticket_cents)}/ticket`}
        note={`of ${formatMoney(t.budget_cents, { hideZeroCents: true })} monthly budget`}
      >
        <div className="mt-2.5">
          <BudgetBar barOnly name={name} costCents={t.cost_cents} budgetCents={t.budget_cents} />
        </div>
      </Stat>
      <Stat
        label="Tickets handled"
        value={formatCount(t.tickets_handled)}
        note={t.resolved_without_edits_percent === null ? "No tickets yet" : `${t.resolved_without_edits_percent}% resolved without edits`}
      />
    </section>
  );
}

function LoadingOverview() {
  return (
    <div role="status">
      <span className="sr-only">Loading client overview</span>
      <Skeleton className="mb-9 h-8 w-1/3" />
      <div className="mb-7 rounded-xl border border-border bg-surface px-5 py-6">
        <Skeleton className="h-9" />
      </div>
      <div className={STATS_GRID}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cn(STAT_CARD, "space-y-4 border-border bg-surface")}>
            <Skeleton className="w-2/3" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="w-3/4" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-border bg-surface p-5">
        <SkeletonTable label="" />
      </div>
    </div>
  );
}

/** The same answer for a client that does not exist and one this person is not assigned to. */
export function ClientNotFound({ canList }: { canList: boolean }) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">Client not found</h1>
      <EmptyState icon={Store} title="There is no client here">
        <p>It may have been removed, or you may not be assigned to it.</p>
        <Link href={canList ? "/clients" : HOME} className="mt-4 inline-block rounded-md text-primary hover:underline">
          {canList ? "Go to Client Workspaces" : "Go to Overview"}
        </Link>
      </EmptyState>
    </>
  );
}

export function ClientOverviewScreen() {
  const clientId = clientIdIn(usePathname()) ?? "";
  const session = useQuery(sessionQuery).data;
  const { forced, clear } = useForcedState();
  // The sidebar may already hold a copy, so ask again on opening: a stopped agent must not look healthy.
  const { data, error, isFetching, refetch } = useQuery({ ...clientOverviewQuery(clientId), enabled: !!clientId, refetchOnMount: "always" });

  if (!session) return null; // The app shell shows this page only to a signed-in user.
  const canList = canOpen(session.user.role, "/clients");

  if (forced !== "error" && error instanceof ApiFailure && error.status === 404) return <ClientNotFound canList={canList} />;

  const failed = forced === "error" || (forced === null && error !== null);
  const loading = forced === "loading" || (!failed && !data);
  const shown = forced === null ? data : undefined;

  return (
    <>
      {canList && (
        <Link href="/clients" className="mb-4 inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium hover:bg-raised">
          <ArrowLeft aria-hidden className="size-3.5" />
          All clients
        </Link>
      )}
      {failed && (
        <div className="mb-5">
          <ErrorBanner
            action={
              <Button variant="secondary" aria-disabled={isFetching} onClick={() => (forced ? clear() : void refetch())}>
                Try again
              </Button>
            }
          >
            {shown ? "Could not refresh. This page may be out of date." : "Could not load this client."}
          </ErrorBanner>
        </div>
      )}
      {loading && <LoadingOverview />}
      {shown && (
        <>
          <div className="mb-7 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold wrap-anywhere">{shown.client.name}</h1>
            <span className="inline-flex h-5.5 items-center rounded-full border border-border px-2 text-xs whitespace-nowrap">
              {shown.client.store_provider ? providerName(shown.client.store_provider) : "No store connected"}
            </span>
            <StatusChip status={shown.client.health} />
            <ModeChip mode={shown.client.mode} />
            <div className="ml-auto">
              <LogChip clientId={clientId} />
            </div>
          </div>
          {/* The key drops an open dialog when the page moves to another client. */}
          <ClientControls key={clientId} overview={shown} canAct={session.user.role === "admin"} timezone={session.agency.timezone} />
          <Stats client={shown.client} />
          <div className={PANELS_GRID}>
            <ClientAttention clientId={clientId} name={shown.client.name} items={shown.attention} />
            <ClientActivity client={shown.client} events={shown.recent_events} timezone={session.agency.timezone} />
          </div>
        </>
      )}
    </>
  );
}
