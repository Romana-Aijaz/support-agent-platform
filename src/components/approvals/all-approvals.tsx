"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { approvalsQuery, bulkDeny, MAX_BULK_DENY, refuseDecisions, useDecisionsRefused, type Approval, type ApprovalStatus, type ApprovalType } from "@/api/approvals";
import { ApiFailure } from "@/api/client";
import { refreshAll } from "@/api/clients";
import { sessionQuery } from "@/api/session";
import { agencyOverviewQuery } from "@/api/shell";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatMoney, formatQuantity, formatWait, formatWhen } from "@/lib/format";
import { canDecide } from "@/lib/routes";
import { ruleText } from "@/lib/rules";
import { useForcedState } from "@/lib/use-forced-state";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { EmptyState } from "../ui/empty-state";
import { FilterMenu } from "../ui/filter-menu";
import { SkeletonTable } from "../ui/skeleton";
import { StatusChip } from "../ui/status-chip";
import { Tabs } from "../ui/tabs";
import { useToast } from "../ui/toast";
import { CHIP, EMPTY, TAB_STATUSES, tabsWith, timeoutMinutes, TYPES, type Tab } from "./approval-text";
import { ClientFilter } from "./client-filter";
import { LoadError } from "./load-error";

const HEAD = "px-3 py-3 font-medium whitespace-nowrap";
const CELL = "px-3 py-2.5";
const CHECKBOX = "size-4 cursor-pointer accent-primary-strong align-middle disabled:cursor-not-allowed";

const TYPE_OPTIONS = [{ value: "all", label: "All types" }, { value: "refund", label: "Refund" }, { value: "reply", label: "Reply" }] as const;
const STATUS_OPTIONS = [{ value: "all", label: "All decisions" }, { value: "approved", label: "Approved" }, { value: "denied", label: "Denied" }, { value: "cancelled", label: "Cancelled" }] as const;

/** Urgent once half the time to answer has passed. */
const isUrgent = (a: Approval): boolean => (now().getTime() - Date.parse(a.requested_at)) / 60_000 >= timeoutMinutes(a) / 2;

function WaitingTime({ approval }: { approval: Approval }) {
  return (
    <span className={cn("inline-block text-xs font-medium whitespace-nowrap", isUrgent(approval) ? "rounded-full bg-danger-strong px-2 py-1 text-on-danger" : "text-warning")}>
      {formatWait(approval.requested_at, now())}
      <span className="sr-only">
        {" "}
        of {timeoutMinutes(approval)} min{isUrgent(approval) && ", urgent"}
      </span>
    </span>
  );
}

function Outcome({ approval: a, timezone }: { approval: Approval; timezone: string }) {
  const when = formatWhen(a.decided_at ?? a.expires_at, timezone, now());
  return (
    <>
      <StatusChip status={CHIP[a.status]} />
      <p className="mt-1 text-xs text-muted">{a.decided_by ? `${a.decided_by.name}, ${when}` : when}</p>
      {a.execution_status === "manual_required" && <p className="text-xs text-warning">Not executed. A person must do it.</p>}
      {a.execution_status === "failed" && <p className="text-xs text-danger-text">The action failed.</p>}
    </>
  );
}

interface TableProps {
  rows: Approval[];
  waiting: boolean;
  timezone: string;
  /** Null when rows cannot be selected. */
  selection: { ids: string[]; set: (ids: string[]) => void } | null;
}

function ApprovalTable({ rows, waiting, timezone, selection }: TableProps) {
  const selectable = rows.slice(0, MAX_BULK_DENY).map((a) => a.id);
  const picked = selection?.ids ?? [];
  const all = picked.length > 0 && picked.length >= selectable.length;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="bg-raised text-xs tracking-wide text-muted uppercase">
          <tr>
            {selection && (
              <th scope="col" className="w-10 py-3 pl-4">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  className={CHECKBOX}
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = picked.length > 0 && !all;
                  }}
                  onChange={() => selection.set(all ? [] : selectable)}
                />
              </th>
            )}
            <th scope="col" className={HEAD}>Type</th>
            <th scope="col" className={HEAD}>Customer</th>
            <th scope="col" className={HEAD}>Client</th>
            <th scope="col" className={HEAD}>Amount</th>
            <th scope="col" className={HEAD}>Triggered rule</th>
            <th scope="col" className={HEAD}>{waiting ? "Time waiting" : "Outcome"}</th>
            <th scope="col" className={cn(HEAD, "text-right")}>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const { label, icon: Icon } = TYPES[a.type];
            const checked = picked.includes(a.id);
            const name = `${label} for ${a.customer_name}, ${a.order_number}`;
            return (
              <tr key={a.id} className={cn("border-t border-border", waiting && (isUrgent(a) ? "border-l-4 border-l-danger" : "border-l-4 border-l-warning"))}>
                {selection && (
                  <td className="py-2.5 pl-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${name}`}
                      className={CHECKBOX}
                      checked={checked}
                      disabled={!checked && picked.length >= MAX_BULK_DENY}
                      onChange={() => selection.set(checked ? picked.filter((id) => id !== a.id) : [...picked, a.id])}
                    />
                  </td>
                )}
                <td className={CELL}>
                  <span className="flex items-center gap-2">
                    <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                    {label}
                  </span>
                </td>
                <td className={CELL}>
                  {a.customer_name}
                  <span className="block text-xs text-muted">#{a.order_number}</span>
                </td>
                <td className={CELL}>{a.client.name}</td>
                <td className={CELL}>{a.amount_cents === null ? "—" : formatMoney(a.amount_cents)}</td>
                <td className={CELL}>{ruleText(a.rule)}</td>
                <td className={CELL}>{waiting ? <WaitingTime approval={a} /> : <Outcome approval={a} timezone={timezone} />}</td>
                <td className={cn(CELL, "text-right")}>
                  <Link href={`/approvals/${encodeURIComponent(a.id)}`} className="inline-flex h-8 items-center rounded-md border border-border bg-canvas px-3 text-sm font-medium hover:bg-raised">
                    {waiting ? "Review" : "View"} <span className="sr-only">{name}</span>
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AllApprovals() {
  const cache = useQueryClient();
  const toast = useToast();
  const session = useQuery(sessionQuery).data;
  const refused = useDecisionsRefused();
  const { forced, clear } = useForcedState({ empty: true });
  const [tab, setTab] = useState<Tab>("waiting");
  const [type, setType] = useState<ApprovalType | "all">("all");
  const [decision, setDecision] = useState<ApprovalStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  // The same number as the sidebar badge, so the two cannot disagree.
  const waitingCount = useQuery({ ...agencyOverviewQuery(session?.agency.id ?? ""), enabled: !!session, refetchOnMount: "always" }).data?.totals.pending_approvals;
  const list = useInfiniteQuery({
    ...approvalsQuery({
      status: tab === "decided" && decision !== "all" ? [decision] : TAB_STATUSES[tab],
      type: type === "all" ? undefined : type,
      q: q || undefined,
    }),
    refetchOnMount: "always",
  });

  if (!session) return null; // The app shell shows this page only to a signed-in user.
  const rows = forced === null ? list.data?.pages.flatMap((p) => p.items) : forced === "empty" ? [] : undefined;
  const failed = forced === "error" || (forced === null && list.isError);
  const filtered = forced === null && (type !== "all" || !!q || (tab === "decided" && decision !== "all"));
  const mayDeny = tab === "waiting" && canDecide(session.user.role) && !refused;
  // A selected row that left the list, because it was decided or filtered out, is never denied unseen.
  const picked = mayDeny ? selected.filter((id) => rows?.some((a) => a.id === id)) : [];
  const count = forced === "empty" ? 0 : waitingCount;

  const denySelected = async () => {
    try {
      const { denied_ids, skipped_ids } = await bulkDeny(picked);
      setSelected([]);
      refreshAll(cache);
      const skipped = skipped_ids.length ? ` ${formatQuantity(skipped_ids.length, "request")} no longer waiting, so not changed.` : "";
      toast(skipped ? "warning" : "success", `${formatQuantity(denied_ids.length, "request")} denied.${skipped}`);
    } catch (error) {
      if (!(error instanceof ApiFailure) || ![401, 403, 404].includes(error.status)) throw error;
      if (error.status === 403) {
        toast("danger", "You do not have permission to decide requests.");
        refuseDecisions(cache);
      } else {
        if (error.status === 404) toast("danger", "One of these requests is no longer available to you. Nothing was denied.");
        setSelected([]);
        refreshAll(cache, { session: true });
      }
    }
  };

  return (
    <>
      <h1 className="text-3xl font-semibold">Approvals</h1>
      <p className="mt-1 mb-5 text-base text-muted">{count === undefined ? "Actions waiting for human review across your client stores." : `${formatQuantity(count, "action")} waiting for human review across your client stores.`}</p>

      <Tabs
        label="Approvals by state"
        tabs={tabsWith(count)}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setSelected([]);
        }}
      >
        <div className="my-5 flex flex-wrap items-center gap-3">
          <ClientFilter clientId={null} />
          <FilterMenu label="Type" options={TYPE_OPTIONS} value={type} onChange={setType} />
          {tab === "decided" && <FilterMenu label="Status" options={STATUS_OPTIONS} value={decision} onChange={setDecision} />}
          <div className="relative ml-auto w-78">
            <Search aria-hidden className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted" />
            <input
              type="search"
              aria-label="Search approvals"
              placeholder="Search customer, ticket or order…"
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-canvas pr-3 pl-9 text-sm placeholder:text-muted"
            />
          </div>
        </div>

        {picked.length > 0 && (
          <section aria-label="Selected requests" className="mb-5 flex items-center gap-4 rounded-xl border border-primary bg-primary/20 px-4 py-3.5 text-sm">
            <p className="font-semibold">{picked.length} selected</p>
            <button type="button" className="cursor-pointer rounded-md text-primary hover:underline" onClick={() => setSelected([])}>
              Clear
            </button>
            <Button variant="danger" className="ml-auto" onClick={() => setAsking(true)}>
              Deny selected ({picked.length})
            </Button>
            <p className="text-muted">Requests are approved one at a time</p>
          </section>
        )}

        {failed && (
          <div className="mb-5">
            <LoadError busy={list.isFetching} onRetry={() => (forced ? clear() : void list.refetch())}>
              {rows ? "Could not refresh. This list may be out of date." : "Could not load approvals."}
            </LoadError>
          </div>
        )}
        {!rows && !failed && (
          <div className="rounded-xl border border-border bg-surface p-3">
            <SkeletonTable label="Loading approvals" rows={5} />
          </div>
        )}
        {rows?.length === 0 &&
          (filtered ? (
            <EmptyState icon={Search} title="No requests match">
              Change the filters or the search.
            </EmptyState>
          ) : (
            <EmptyState icon={CircleCheck} title={EMPTY[tab].title}>
              {EMPTY[tab].text}
            </EmptyState>
          ))}
        {rows && rows.length > 0 && <ApprovalTable rows={rows} waiting={tab === "waiting"} timezone={session.agency.timezone} selection={mayDeny ? { ids: picked, set: setSelected } : null} />}
        {rows && forced === null && list.hasNextPage && (
          <div className="mt-4 text-center">
            <Button variant="secondary" aria-disabled={list.isFetchingNextPage} onClick={() => !list.isFetchingNextPage && void list.fetchNextPage()}>
              Load more
            </Button>
          </div>
        )}
      </Tabs>

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        destructive
        title={`Deny ${formatQuantity(picked.length, "request")}?`}
        description="None of these actions will run, and their tickets go to a person. This cannot be undone."
        confirmLabel={`Deny ${formatQuantity(picked.length, "request")}`}
        onConfirm={denySelected}
      />
    </>
  );
}
