"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, Store } from "lucide-react";
import type { ReactNode } from "react";
import type { components } from "@/api/schema";
import { sessionQuery } from "@/api/session";
import { agencyOverviewQuery } from "@/api/shell";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatCount, formatMonth, formatQuantity, formatSpend } from "@/lib/format";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { ErrorBanner } from "../ui/error-banner";
import { Skeleton } from "../ui/skeleton";
import { ClientCard, ClientCardSkeleton, providerName } from "./client-card";

type Overview = components["schemas"]["AgencyOverview"];

const SUMMARY_GRID = "mb-5 grid gap-3.5 md:grid-cols-3";
const CARD_GRID = "grid gap-3.5 md:grid-cols-2 xl:grid-cols-3";
const SUMMARY_CARD = "rounded-xl border border-border bg-surface p-5";

function AddClient({ label }: { label: string }) {
  return (
    <Dialog
      title="Add client is coming later"
      trigger={
        <Button>
          <Plus aria-hidden className="size-4" />
          {label}
        </Button>
      }
    >
      You cannot add a client here yet. This will be available in a later version.
    </Dialog>
  );
}

function SummaryCard({ label, value, noteStyle = "text-muted", children }: { label: string; value: string; noteStyle?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={SUMMARY_CARD}>
      <p className="text-sm text-muted">{label}</p>
      <p className="my-1 text-lg font-semibold xl:text-2xl">{value}</p>
      <p className={cn("text-sm", noteStyle)}>{children}</p>
    </div>
  );
}

function connectionNote(clients: Overview["clients"]): string {
  const connected = clients.flatMap((c) => c.store_provider ?? []);
  if (connected.length < clients.length) return `${formatCount(connected.length)} of ${formatCount(clients.length)} connected to a store`;
  return new Set(connected).size === 1 ? `All connected via ${providerName(connected[0]!)}` : "All connected to a store";
}

function Summary({ overview: { clients, totals }, timezone }: { overview: Overview; timezone: string }) {
  const stopped = clients.filter((c) => c.health === "stopped").length;
  const waitingAt = clients.filter((c) => c.totals.pending_approvals > 0).length;
  return (
    <section aria-label="Summary" className={SUMMARY_GRID}>
      <SummaryCard label="Active clients" value={formatQuantity(clients.length - stopped, "store")} noteStyle={stopped ? "text-danger-text" : undefined}>
        {stopped ? `${formatCount(stopped)} stopped` : connectionNote(clients)}
      </SummaryCard>
      <SummaryCard label="Total agency spend" value={formatSpend(totals.cost_cents, totals.budget_cents)}>
        {formatMonth(now(), timezone)} budget
      </SummaryCard>
      <SummaryCard label="Pending approvals" value={`${formatCount(totals.pending_approvals)} waiting`} noteStyle={waitingAt ? "text-warning" : undefined}>
        {waitingAt ? `Across ${formatQuantity(waitingAt, "store")}` : "Nothing waiting"}
      </SummaryCard>
    </section>
  );
}

function LoadingCards() {
  return (
    <div role="status">
      <span className="sr-only">Loading client workspaces</span>
      <div className={SUMMARY_GRID}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={cn(SUMMARY_CARD, "space-y-4")}>
            <Skeleton className="w-1/3" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="w-1/2" />
          </div>
        ))}
      </div>
      <div className={CARD_GRID}>
        {[0, 1, 2].map((i) => (
          <ClientCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export function ClientsScreen() {
  const agency = useQuery(sessionQuery).data?.agency;
  // Totals and cards come from one response, so they cannot disagree. The sidebar already holds a copy
  // of it, so ask again on opening: a stopped agent must not look healthy.
  const { data, isError, isFetching, refetch } = useQuery({ ...agencyOverviewQuery(agency?.id ?? ""), enabled: !!agency, refetchOnMount: "always" });

  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Client Workspaces</h1>
          <p className="mt-1 text-sm text-muted">Manage connected client stores, safety modes, and monthly spend limits.</p>
        </div>
        <AddClient label="Add client" />
      </div>

      {isError && (
        <div className="mb-5">
          <ErrorBanner
            action={
              <Button variant="secondary" aria-disabled={isFetching} onClick={() => void refetch()}>
                Try again
              </Button>
            }
          >
            {data ? "Could not refresh. These numbers may be out of date." : "Could not load client workspaces."}
          </ErrorBanner>
        </div>
      )}
      {!data && !isError && <LoadingCards />}
      {data && agency && data.clients.length > 0 && (
        <>
          <Summary overview={data} timezone={agency.timezone} />
          <div className={CARD_GRID}>
            {data.clients.map((c) => (
              <ClientCard key={c.id} client={c} />
            ))}
          </div>
        </>
      )}
      {data?.clients.length === 0 && (
        <EmptyState icon={Store} title="No clients yet">
          <p className="mb-4">Each client store gets its own workspace, rules and budget.</p>
          <AddClient label="Add your first client" />
        </EmptyState>
      )}
    </>
  );
}
