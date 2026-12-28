import { CircleCheck, FilePen, Mail, RefreshCw, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { components } from "@/api/schema";
import { formatCount, formatMoney } from "@/lib/format";
import { ruleText } from "@/lib/rules";
import { EmptyState } from "../ui/empty-state";

type Item = components["schemas"]["AttentionItem"];

const MAX_ROWS = 6;

function describe(item: Item): { type: string; icon: LucideIcon; reason: string; list: "/approvals" | "/inbox" } {
  switch (item.kind) {
    case "approval":
      return { ...(item.amount_cents === null ? { type: "Reply", icon: Mail } : { type: "Refund", icon: RefreshCw }), reason: item.rule ? ruleText(item.rule) : "Needs approval", list: "/approvals" };
    case "draft": return { type: "Draft", icon: FilePen, reason: "Draft to review", list: "/inbox" };
    case "escalation": return { type: "Escalated", icon: UserRound, reason: "Needs a person", list: "/inbox" };
  }
}

const HEAD = "px-2 py-2.5 font-medium whitespace-nowrap first:rounded-l-md last:rounded-r-md";
const CELL = "px-2 py-2.5";

/** Waiting approvals come first, then drafts and escalated tickets. The API sets the order. */
export function ClientAttention({ clientId, name, items }: { clientId: string; name: string; items: Item[] }) {
  return (
    <section aria-labelledby="attention" className="min-w-0 rounded-xl border border-border bg-surface px-2.5 py-5">
      <h2 id="attention" className="mb-4 px-2.5 text-base font-semibold">
        Needs your attention — {name}
      </h2>
      {items.length === 0 ? (
        <div className="px-2.5">
          <EmptyState compact icon={CircleCheck} title="Nothing needs your attention">
            Waiting approvals, drafts and escalated tickets appear here.
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-raised text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className={HEAD}>Type</th>
                <th scope="col" className={HEAD}>Customer</th>
                <th scope="col" className={HEAD}>Amount</th>
                <th scope="col" className={HEAD}>Triggered rule</th>
                <th scope="col" className={HEAD}>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.slice(0, MAX_ROWS).map((item) => {
                const { type, icon: Icon, reason, list } = describe(item);
                return (
                  <tr key={item.approval_id ?? item.ticket_id} className="border-b border-border last:border-0">
                    <td className={CELL}>
                      <span className="flex items-center gap-2">
                        <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                        {type}
                      </span>
                    </td>
                    <td className={CELL}>
                      {item.customer_name} <span className="whitespace-nowrap">(#{item.order_number})</span>
                    </td>
                    <td className={CELL}>{item.amount_cents === null ? "—" : formatMoney(item.amount_cents)}</td>
                    <td className={`${CELL} whitespace-nowrap`}>{reason}</td>
                    <td className={CELL}>
                      <Link href={`${list}?${new URLSearchParams({ client_id: clientId, ...(item.approval_id && { approval_id: item.approval_id }) })}`} className="inline-flex h-7.5 items-center rounded-md border border-border bg-canvas px-2.5 text-xs font-medium hover:bg-raised">
                        Review{" "}
                        <span className="sr-only">
                          {type} for {item.customer_name}, {item.order_number}
                        </span>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {items.length > MAX_ROWS && (
        <p className="mt-3 px-2.5 text-sm text-muted">
          Showing {MAX_ROWS} of {formatCount(items.length)}. See the rest in{" "}
          <Link href={`/approvals?client_id=${encodeURIComponent(clientId)}`} className="rounded-md text-primary hover:underline">
            Approvals
          </Link>{" "}
          and{" "}
          <Link href={`/inbox?client_id=${encodeURIComponent(clientId)}`} className="rounded-md text-primary hover:underline">
            Support Inbox
          </Link>
          .
        </p>
      )}
    </section>
  );
}
