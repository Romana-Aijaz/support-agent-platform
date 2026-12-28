"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { CircleCheck, Clock, ShieldCheck, ShieldX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { approvalCountQuery, approvalQuery, approvalsQuery, type Approval } from "@/api/approvals";
import { ApiFailure } from "@/api/client";
import { clientOverviewQuery, type ClientOverview } from "@/api/clients";
import { sessionQuery } from "@/api/session";
import { logIntegrityQuery } from "@/api/shell";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatAgo, formatCount, formatMoney, formatQuantity, formatWhen } from "@/lib/format";
import { canOpen, runPath } from "@/lib/routes";
import { useForcedState } from "@/lib/use-forced-state";
import { ClientNotFound } from "../clients/client-overview-screen";
import { StopAgent } from "../clients/stop-agent";
import { LogChip } from "../shell/log-chip";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Skeleton, SkeletonCard } from "../ui/skeleton";
import { StatusChip } from "../ui/status-chip";
import { Tabs } from "../ui/tabs";
import { CHIP, EMPTY, statusAt, TAB_STATUSES, tabsWith, TYPES, type Tab } from "./approval-text";
import { ClientFilter } from "./client-filter";
import { DecisionPanel } from "./decision-panel";
import { LoadError } from "./load-error";
import { DraftLabel, Fact, InstructionNotice, MessageText, RequestArgs, RuleNotice } from "./request-parts";

const PANEL = "min-w-0 rounded-xl border border-border bg-surface";

function SummaryCard({ label, value, note, icon: Icon, tone }: { label: string; value: string; note: string; icon: LucideIcon; tone: "warning" | "danger" | "success" }) {
  const styles = { warning: ["bg-warning/15 text-warning", "text-warning"], danger: ["bg-danger/15 text-danger", "text-danger-text"], success: ["bg-success/15 text-success", "text-success"] }[tone];
  return (
    <div role="group" aria-label={label} className={cn(PANEL, "px-4 py-3.5")}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("flex size-7 items-center justify-center rounded-lg", styles[0])}>
          <Icon className="size-4.5" />
        </span>
        <p className="text-sm font-medium">{label}</p>
      </div>
      <p className="mt-1.5 text-2xl font-semibold">{value}</p>
      <p className={cn("text-sm", styles[1])}>{note}</p>
    </div>
  );
}

/** Only this client's own numbers. */
function Summary({ overview: { client, refund_approval_threshold_cents } }: { overview: ClientOverview }) {
  const { pending_approvals, blocked_actions } = client.totals;
  const refunds = useQuery(approvalCountQuery({ client_id: client.id, status: ["pending"], type: "refund" })).data;
  const log = useQuery(logIntegrityQuery(client.id));
  const logNote = log.isError ? "Log status unavailable" : !log.data ? "Checking log…" : log.data.status === "verified" ? "Tamper-evident log verified" : "Log check failed";
  return (
    <section aria-label="Summary" className="mb-5 grid gap-4 md:grid-cols-3">
      <SummaryCard
        label="Needs approval"
        icon={Clock}
        tone={pending_approvals ? "warning" : "success"}
        value={formatCount(pending_approvals)}
        note={!pending_approvals ? "Nothing waiting" : refunds === undefined ? "Waiting for a person" : `${formatCount(refunds)} over ${formatMoney(refund_approval_threshold_cents, { hideZeroCents: true })} refund limit`}
      />
      <SummaryCard label="Blocked by policy" icon={ShieldX} tone={blocked_actions ? "danger" : "success"} value={formatCount(blocked_actions)} note={blocked_actions ? "Stopped by a rule this month" : "Nothing blocked this month"} />
      <SummaryCard label="Log integrity" icon={ShieldCheck} tone={log.data?.status === "verified" ? "success" : log.data ? "danger" : "warning"} value={log.data ? formatQuantity(log.data.record_count, "record") : "—"} note={logNote} />
    </section>
  );
}

const titleOf = (a: Approval): string => `${TYPES[a.type].label} request • Order #${a.order_number}`;

function QueueItem({ approval: a, selected, onSelect }: { approval: Approval; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn("w-full cursor-pointer rounded-lg border px-2.5 py-3 text-left text-sm", selected ? "border-primary bg-primary/20" : "border-transparent hover:bg-raised")}
      >
        <span className="block font-semibold">{titleOf(a)}</span>
        <span className="mt-0.5 block text-muted">
          {a.customer_name}
          {a.amount_cents !== null && ` • ${formatMoney(a.amount_cents)}`}
        </span>
        <span className="mt-1.5 flex items-center gap-2 text-muted">
          <StatusChip status={CHIP[a.status]} />
          {formatAgo(a.requested_at, now())}
        </span>
      </button>
    </li>
  );
}

function RequestPane({ approvalId, clientId, timezone }: { approvalId: string; clientId: string; timezone: string }) {
  const { data, error, isFetching, refetch } = useQuery({ ...approvalQuery(approvalId), refetchOnMount: "always" });
  // A link can name another client's request. It never shows inside this client's queue.
  if ((error instanceof ApiFailure && error.status === 404) || (data && data.approval.client.id !== clientId)) {
    return <p className="p-5 text-sm text-muted">This request does not exist, or you may not be assigned to it.</p>;
  }
  if (!data) {
    return (
      <div className="p-5">
        {error ? <LoadError busy={isFetching} onRetry={() => void refetch()}>Could not load this request.</LoadError> : <SkeletonCard label="Loading request" />}
      </div>
    );
  }
  const { approval, ticket, run } = data;
  return (
    <div className="space-y-4 p-4.5">
      {error && <LoadError busy={isFetching} onRetry={() => void refetch()}>Could not refresh. This request may be out of date.</LoadError>}
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-semibold">{titleOf(approval)}</h2>
          <StatusChip status={CHIP[statusAt(approval, now())]} />
          <Link href={`/approvals/${encodeURIComponent(approval.id)}?client_id=${encodeURIComponent(clientId)}`} className="ml-auto rounded-md text-sm font-medium text-primary hover:underline">
            Open full request
          </Link>
        </div>
        <p className="text-sm text-muted">
          {approval.client.name} • Paused at {formatWhen(approval.requested_at, timezone, now())}
        </p>
      </div>
      <RuleNotice detail={data} />
      {ticket.ticket.instruction_ignored && <InstructionNotice />}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
        <Fact label="Customer">
          {ticket.customer.name} ({ticket.customer.email_masked})
        </Fact>
        <Fact label="Order total">
          {formatMoney(ticket.order.total_cents)} ({formatQuantity(ticket.order.items.reduce((n, i) => n + i.quantity, 0), "item")})
        </Fact>
        <Fact label="Why the agent chose this">{approval.agent_reason}</Fact>
        <Fact label="Run spend so far">
          {formatMoney(run.cost.total_cents)} • {formatQuantity(run.action_count, "action")} •{" "}
          <Link href={runPath(run.id)} className="rounded-md font-medium text-primary hover:underline">
            Open run #{run.number}
          </Link>
        </Fact>
      </dl>
      {ticket.draft && (
        <div className="space-y-2">
          <DraftLabel />
          <MessageText>{ticket.draft.body}</MessageText>
        </div>
      )}
      <RequestArgs detail={data} />
      {/* Stays in view, so the decision is reachable without scrolling past the details. */}
      <div className="sticky bottom-0 -mx-4.5 -mb-4.5 rounded-b-xl border-t border-border bg-surface p-4.5">
        <DecisionPanel key={approval.id} detail={data} timezone={timezone} />
      </div>
    </div>
  );
}

/** approvals.jpg: one client's requests next to the one that is open. */
export function ClientQueue({ clientId, firstApprovalId }: { clientId: string; firstApprovalId: string | null }) {
  const session = useQuery(sessionQuery).data;
  const { forced, clear } = useForcedState({ empty: true });
  const overview = useQuery({ ...clientOverviewQuery(clientId), refetchOnMount: "always" });
  const [tab, setTab] = useState<Tab>("waiting");
  const list = useInfiniteQuery({ ...approvalsQuery({ client_id: clientId, status: TAB_STATUSES[tab] }), refetchOnMount: "always" });
  const [openId, setOpenId] = useState(firstApprovalId);
  const heading = useRef<HTMLHeadingElement>(null);

  const rows = forced === null ? list.data?.pages.flatMap((p) => p.items) : forced === "empty" ? [] : undefined;
  // Kept once chosen. If it followed the top of the list, a refresh could swap the request under someone's cursor.
  if (openId === null && rows?.[0]) setOpenId(rows[0].id);

  if (!session) return null;
  const canList = canOpen(session.user.role, "/clients");
  if (forced !== "error" && [overview.error, list.error].some((e) => e instanceof ApiFailure && e.status === 404)) return <ClientNotFound canList={canList} />;

  const failed = forced === "error" || (forced === null && (overview.isError || list.isError));
  const shown = forced === "loading" || forced === "error" ? undefined : overview.data;
  const count = forced === "empty" ? 0 : shown?.client.totals.pending_approvals;
  const retry = () => {
    if (forced) return clear();
    void overview.refetch();
    void list.refetch();
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 ref={heading} tabIndex={-1} className="rounded-md text-3xl font-semibold">
          Approval queue
        </h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <ClientFilter clientId={clientId} />
          {shown && <LogChip clientId={clientId} />}
          {shown?.client.stopped_at && <StatusChip status="stopped" />}
          {shown && session.user.role === "admin" && <StopAgent client={shown.client} focusAfter={heading} />}
        </div>
      </div>
      <p className="mt-1 mb-4 min-h-5 text-sm text-muted">
        {shown && `Actions paused by policy rules for ${shown.client.name}. Refund approval threshold: ${formatMoney(shown.refund_approval_threshold_cents, { hideZeroCents: true })}.`}
      </p>

      {failed && (
        <div className="mb-5">
          <LoadError busy={overview.isFetching || list.isFetching} onRetry={retry}>
            {shown && rows ? "Could not refresh. This page may be out of date." : "Could not load this approval queue."}
          </LoadError>
        </div>
      )}
      {!failed && !(shown && rows) && (
        <div role="status">
          <span className="sr-only">Loading approval queue</span>
          <div className="mb-5 grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className={cn(PANEL, "space-y-4 p-4")}>
                <Skeleton className="w-1/2" />
                <Skeleton className="h-6 w-1/4" />
                <Skeleton className="w-2/3" />
              </div>
            ))}
          </div>
        </div>
      )}
      {shown && (
        <>
          {forced === null && <Summary overview={shown} />}
          <div className="grid items-start gap-4.5 lg:grid-cols-[1fr_1.95fr]">
            <section aria-labelledby="queue" className={cn(PANEL, "p-2.5")}>
              <h2 id="queue" className="px-2.5 py-2 text-lg font-semibold">
                Queue
              </h2>
              <Tabs label="Requests by state" tabs={tabsWith(count)} value={tab} onChange={setTab}>
                <div className="pt-3">
                  {!rows && !list.isError && <SkeletonCard label="Loading requests" />}
                  {rows?.length === 0 && (
                    <div className="p-2.5">
                      <EmptyState compact icon={CircleCheck} title={EMPTY[tab].title}>
                        {EMPTY[tab].text}
                      </EmptyState>
                    </div>
                  )}
                  {rows && rows.length > 0 && (
                    <ul aria-label="Requests" className="space-y-1">
                      {rows.map((a) => (
                        <QueueItem key={a.id} approval={a} selected={a.id === openId} onSelect={() => setOpenId(a.id)} />
                      ))}
                    </ul>
                  )}
                  {forced === null && list.hasNextPage && (
                    <Button variant="secondary" className="mt-3 w-full" aria-disabled={list.isFetchingNextPage} onClick={() => !list.isFetchingNextPage && void list.fetchNextPage()}>
                      Load more
                    </Button>
                  )}
                </div>
              </Tabs>
            </section>
            <section aria-label="Open request" className={PANEL}>
              {openId && forced === null ? (
                <RequestPane key={openId} approvalId={openId} clientId={clientId} timezone={session.agency.timezone} />
              ) : (
                <p className="p-5 text-sm text-muted">{rows ? "No request is open." : "Loading…"}</p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
