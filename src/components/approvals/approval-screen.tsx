"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleHelp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { approvalQuery, type ApprovalDetail } from "@/api/approvals";
import { ApiFailure } from "@/api/client";
import type { components } from "@/api/schema";
import { sessionQuery } from "@/api/session";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatMoney, formatQuantity, formatWait, formatWhen } from "@/lib/format";
import { approvalIdIn, runPath } from "@/lib/routes";
import { useClientScope } from "@/lib/use-client-scope";
import { useForcedState } from "@/lib/use-forced-state";
import { EventList } from "../events/event-list";
import { LogChip } from "../shell/log-chip";
import { EmptyState } from "../ui/empty-state";
import { SkeletonCard } from "../ui/skeleton";
import { StatusChip } from "../ui/status-chip";
import { CHIP, statusAt } from "./approval-text";
import { DecisionPanel } from "./decision-panel";
import { LoadError } from "./load-error";
import { DraftLabel, Fact, InstructionNotice, MessageText, RequestArgs, RuleNotice } from "./request-parts";

type Order = components["schemas"]["Order"];
type LogEvent = components["schemas"]["LogEvent"];

const AUTHORS: Record<components["schemas"]["TicketMessage"]["author"], string> = { customer: "Customer", agent: "AI agent", staff: "Team member" };
const DELIVERY: Record<Order["status"], string> = { processing: "Processing", in_transit: "In transit", delivered: "Delivered" };
const GRID = "grid items-start gap-4.5 lg:grid-cols-[1.11fr_1fr]";

/** The steps worth reading here. Each call's own policy check and bookkeeping are in the full log. */
const isStep = (e: LogEvent): boolean => !["model_call", "tool_call"].includes(e.kind) && e.outcome !== "allowed";

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 rounded-xl border border-border bg-surface">
      <div className="flex items-start justify-between gap-3 border-b border-border px-4.5 py-3.5">
        <h2 className="text-base font-semibold wrap-anywhere">{title}</h2>
        {aside}
      </div>
      <div className="space-y-4 p-4.5">{children}</div>
    </section>
  );
}

function Message({ author, at, timezone, children }: { author: ReactNode; at: string; timezone: string; children: string }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-medium">{author}</span>
        <time dateTime={at} className="text-xs text-muted">
          {formatWhen(at, timezone, now())}
        </time>
      </div>
      <MessageText>{children}</MessageText>
    </div>
  );
}

function Request({ detail, timezone }: { detail: ApprovalDetail; timezone: string }) {
  const { approval, ticket: t, run, run_events } = detail;
  const { order, customer } = t;
  const waiting = statusAt(approval, now()) === "pending";
  const action = approval.type === "refund" ? `issue a refund of ${formatMoney(approval.amount_cents ?? 0)} for order #${approval.order_number}` : `send a reply about order #${approval.order_number}`;
  return (
    <div className={GRID}>
      <div className="space-y-3.5">
        <Card
          title={`Ticket #${t.ticket.number} • ${t.ticket.subject}`}
          aside={
            <Link href={runPath(run.id)} className="shrink-0 rounded-md text-sm font-medium text-primary hover:underline">
              Open run #{run.number}
            </Link>
          }
        >
          <p className="text-sm text-muted">
            {customer.name} ({customer.email_masked})
          </p>
          {t.ticket.instruction_ignored && <InstructionNotice />}
          {t.messages.map((m) => (
            <Message key={m.id} author={AUTHORS[m.author]} at={m.created_at} timezone={timezone}>
              {m.body}
            </Message>
          ))}
          {t.draft && (
            <Message author={<>AI agent <DraftLabel /></>} at={t.draft.created_at} timezone={timezone}>
              {t.draft.body}
            </Message>
          )}
        </Card>
        <Card title={`Order #${order.number}`} aside={<span className={cn("rounded-full border px-2 py-0.5 text-xs whitespace-nowrap", order.delivered_at ? "border-success/40 bg-success/15 text-success" : "border-border text-muted")}>{order.delivered_at ? `Delivered ${formatWhen(order.delivered_at, timezone, now())}` : DELIVERY[order.status]}</span>}>
          <ul className="space-y-2 border-b border-border pb-4 text-sm">
            {order.items.map((i) => (
              <li key={i.name} className="flex justify-between gap-3">
                <span>
                  {i.quantity}x {i.name} ({formatMoney(i.unit_price_cents)} each)
                </span>
                <span>{formatMoney(i.quantity * i.unit_price_cents)}</span>
              </li>
            ))}
            {order.shipping_cents > 0 && (
              <li className="flex justify-between gap-3 text-muted">
                <span>Shipping</span>
                <span>{formatMoney(order.shipping_cents)}</span>
              </li>
            )}
          </ul>
          <dl className="grid grid-cols-2 gap-4">
            <Fact label="Order total">{formatMoney(order.total_cents)}</Fact>
            <Fact label="Delivery status">{DELIVERY[order.status]}</Fact>
            <Fact label="Refunds on this order">
              {formatMoney(order.refunded_cents)} ({formatQuantity(order.refund_count, "refund")})
            </Fact>
            <Fact label="Customer history">
              {formatQuantity(customer.order_count, "order")} • {formatMoney(customer.lifetime_cents)} lifetime
            </Fact>
          </dl>
        </Card>
      </div>
      <div className="space-y-3.5">
        <Card title={`The agent ${waiting ? "wants" : "asked"} to: ${action}`}>
          <div className="text-sm">
            <h3 className="font-medium">Why the agent chose this</h3>
            <p className="mt-0.5 text-muted wrap-anywhere">{approval.agent_reason}</p>
          </div>
          <RuleNotice detail={detail} />
          <p className="text-sm text-muted">
            Run spend so far: {formatMoney(run.cost.total_cents)} of {formatMoney(run.limits.max_spend_cents)} • {formatQuantity(run.action_count, "action")} in this run
          </p>
          <RequestArgs detail={detail} />
          <DecisionPanel key={approval.id} detail={detail} timezone={timezone} />
        </Card>
        <Card title={`This run (${formatQuantity(run.action_count, "action")})`}>
          <EventList events={run_events.filter(isStep)} known={run_events} timezone={timezone} />
        </Card>
      </div>
    </div>
  );
}

export function ApprovalScreen() {
  const id = approvalIdIn(usePathname()) ?? "";
  const scope = useClientScope();
  const session = useQuery(sessionQuery).data;
  const { forced, clear } = useForcedState();
  // Ask again on opening: someone may have decided since the copy in the cache.
  const { data, error, isFetching, refetch } = useQuery({ ...approvalQuery(id), enabled: !!id, refetchOnMount: "always" });

  if (!session) return null;
  const back = scope ? `/approvals?client_id=${encodeURIComponent(scope)}` : "/approvals";

  // The same answer for a request that does not exist and one at a client this person is not assigned to.
  if (forced !== "error" && error instanceof ApiFailure && error.status === 404) {
    return (
      <>
        <h1 className="mb-6 text-3xl font-semibold">Request not found</h1>
        <EmptyState icon={CircleHelp} title="There is no request here">
          <p>It may have been removed, or you may not be assigned to its client.</p>
          <Link href="/approvals" className="mt-4 inline-block rounded-md text-primary hover:underline">
            Go to Approvals
          </Link>
        </EmptyState>
      </>
    );
  }

  const failed = forced === "error" || (forced === null && error !== null);
  const shown = forced === null ? data : undefined;
  const status = shown && statusAt(shown.approval, now());
  return (
    <>
      <Link href={back} className="mb-3 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-primary hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        Back to approvals
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl font-semibold">Approval request</h1>
        {shown && status && (
          <>
            <span className="inline-flex h-5.5 items-center rounded-full border border-border px-2 text-xs whitespace-nowrap">{shown.approval.client.name}</span>
            <StatusChip status={CHIP[status]} />
            {status === "pending" && <span className="text-xs text-warning">{formatWait(shown.approval.requested_at, now())} waiting</span>}
            <LogChip clientId={shown.approval.client.id} />
          </>
        )}
      </div>
      {failed && (
        <div className="mb-5">
          <LoadError busy={isFetching} onRetry={() => (forced ? clear() : void refetch())}>
            {shown ? "Could not refresh. This request may be out of date." : "Could not load this request."}
          </LoadError>
        </div>
      )}
      {!failed && !shown && (
        <div className={GRID}>
          <SkeletonCard label="Loading request" />
          <SkeletonCard label="" />
        </div>
      )}
      {shown && <Request detail={shown} timezone={session.agency.timezone} />}
    </>
  );
}
