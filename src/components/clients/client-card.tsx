import { ArrowRight, Octagon, ShoppingBag } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { components } from "@/api/schema";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatAgo, formatCount } from "@/lib/format";
import { BudgetBar } from "../ui/budget-bar";
import { ModeChip } from "../ui/mode-chip";
import { Skeleton } from "../ui/skeleton";
import { StatusChip } from "../ui/status-chip";

type Client = components["schemas"]["Client"];

const PROVIDERS: Record<string, string> = { shopify: "Shopify" };
export const providerName = (provider: string): string => PROVIDERS[provider] ?? provider;

const CARD = "flex flex-col gap-4 rounded-xl border border-border bg-surface px-4.5 py-5";

function Metric({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-1">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn("text-sm font-medium", className)}>{children}</dd>
    </div>
  );
}

export function ClientCard({ client }: { client: Client }) {
  const { id, name, totals } = client;
  return (
    <article aria-labelledby={`client-${id}`} className={CARD}>
      <div className="flex items-center gap-2">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-raised text-base font-semibold">
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`client-${id}`} title={name} className="truncate text-base font-medium">
            {name}
          </h2>
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
            {client.store_provider && <ShoppingBag aria-hidden className="size-3 text-success" />}
            {client.store_provider ? providerName(client.store_provider) : "No store connected"}
          </span>
        </div>
        <StatusChip status={client.health} />
      </div>

      {client.health === "stopped" && (
        <p className="flex gap-2 text-sm text-danger-text">
          <Octagon aria-hidden className="mt-0.5 size-4 shrink-0" />
          Agent stopped. No new actions until it is resumed.
        </p>
      )}

      <div className="mt-auto border-y border-border py-4">
        <BudgetBar name={name} costCents={totals.cost_cents} budgetCents={totals.budget_cents} />
      </div>

      <dl className="grid grid-cols-3 gap-3">
        <Metric label="Tickets handled">{formatCount(totals.tickets_handled)}</Metric>
        <Metric label="Pending approvals" className={totals.pending_approvals ? "text-warning" : "text-success"}>
          {formatCount(totals.pending_approvals)} waiting
        </Metric>
        <Metric label="Last run">{client.last_run_at ? formatAgo(client.last_run_at, now()) : "No runs yet"}</Metric>
      </dl>

      <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
        <ModeChip mode={client.mode} />
        <Link href={`/clients/${encodeURIComponent(id)}`} className="inline-flex items-center gap-1 rounded-md text-sm font-medium whitespace-nowrap text-primary hover:underline">
          Open workspace
          <span className="sr-only"> for {name}</span>
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </article>
  );
}

export function ClientCardSkeleton() {
  return (
    <div aria-hidden className={CARD}>
      <div className="flex items-center gap-3">
        <Skeleton className="size-9 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="w-1/2" />
          <Skeleton className="w-1/3" />
        </div>
        <Skeleton className="h-5.5 w-16 rounded-full" />
      </div>
      <div className="space-y-3 border-y border-border py-4">
        <Skeleton className="w-2/3" />
        <Skeleton className="h-2" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-3">
            <Skeleton className="w-3/4" />
            <Skeleton className="w-1/2" />
          </div>
        ))}
      </div>
      <div className="flex justify-between border-t border-border pt-4">
        <Skeleton className="h-5.5 w-24 rounded-full" />
        <Skeleton className="w-24" />
      </div>
    </div>
  );
}
