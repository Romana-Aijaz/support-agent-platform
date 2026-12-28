"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Store } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ApiFailure } from "@/api/client";
import { clientOverviewQuery, type Client } from "@/api/clients";
import { policyQuery, type Policy } from "@/api/policy";
import { sessionQuery } from "@/api/session";
import { agencyOverviewQuery } from "@/api/shell";
import { canOpen, routes, type RoutePath } from "@/lib/routes";
import { useClientScope } from "@/lib/use-client-scope";
import { useForcedState } from "@/lib/use-forced-state";
import { ClientFilter } from "../approvals/client-filter";
import { LoadError } from "../approvals/load-error";
import { ClientNotFound } from "../clients/client-overview-screen";
import { LogChip } from "../shell/log-chip";
import { EmptyState } from "../ui/empty-state";
import { SkeletonCard } from "../ui/skeleton";

type SettingsPath = Extract<RoutePath, "/policies" | "/agent-settings">;
export interface SettingsProps {
  policy: Policy;
  client: Client;
  canEdit: boolean;
  timezone: string;
}

export function SettingsHeader({ path, client, subtitle, children }: { path: SettingsPath; client: Client; subtitle: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start gap-3">
      <div className="mr-auto">
        <h1 className="text-3xl font-semibold">{routes.find((r) => r.path === path)!.title}</h1>
        <p className="mt-1 text-base text-muted">{subtitle}</p>
      </div>
      <ClientFilter clientId={client.id} path={path} />
      <div className="flex h-9 items-center">
        <LogChip clientId={client.id} />
      </div>
      {children}
    </div>
  );
}

export const ReadOnlyNote = () => <p className="mb-4 rounded-lg border border-border bg-raised px-4 py-2.5 text-sm">Only an admin can change these.</p>;

export function Section({ title, aside, className, children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={className ?? "rounded-xl border border-border bg-surface px-4.5 py-4"}>
      <div className="mb-3.5 flex items-center gap-2.5">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** These settings belong to one client, so without one in the URL the first step is to choose. */
function ChooseClient({ path, agencyId }: { path: SettingsPath; agencyId: string }) {
  const { title } = routes.find((r) => r.path === path)!;
  const { forced, clear } = useForcedState({ empty: true });
  const { data, isFetching, refetch } = useQuery(agencyOverviewQuery(agencyId));
  const clients = forced === "empty" ? [] : forced === null ? data?.clients : undefined;
  const failed = forced === "error" || (forced === null && !data && !isFetching);
  return (
    <>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-1 mb-5 text-base text-muted">Each client has its own settings. Choose one to continue.</p>
      {failed ? (
        <LoadError busy={isFetching} onRetry={() => (forced ? clear() : void refetch())}>
          Could not load your clients.
        </LoadError>
      ) : !clients ? (
        <SkeletonCard label="Loading clients" />
      ) : clients.length === 0 ? (
        <EmptyState icon={Store} title="No clients yet">
          A client&apos;s settings appear here once it is added.
        </EmptyState>
      ) : (
        <ul className="grid gap-3.5 lg:grid-cols-3">
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`${path}?client_id=${encodeURIComponent(c.id)}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4.5 py-4 font-medium hover:bg-raised">
                {c.name}
                <ArrowRight aria-hidden className="size-4 text-primary" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ClientSettings({ path, clientId, canEdit, canList, timezone, children }: { path: SettingsPath; clientId: string; canEdit: boolean; canList: boolean; timezone: string; children: (props: SettingsProps) => ReactNode }) {
  const { title } = routes.find((r) => r.path === path)!;
  const { forced, clear } = useForcedState();
  const client = useQuery({ ...clientOverviewQuery(clientId), refetchOnMount: "always" });
  const policy = useQuery({ ...policyQuery(clientId), refetchOnMount: "always" });

  const errors = [client.error, policy.error];
  if (forced !== "error" && errors.some((e) => e instanceof ApiFailure && e.status === 404)) return <ClientNotFound canList={canList} />;

  const shown = forced === null && client.data && policy.data ? { client: client.data.client, policy: policy.data, canEdit, timezone } : undefined;
  const failed = forced === "error" || (forced === null && errors.some((e) => e !== null));
  const busy = client.isFetching || policy.isFetching;
  const retry = () => {
    if (forced) return clear();
    void client.refetch();
    void policy.refetch();
  };
  return (
    <>
      {!shown && <h1 className="mb-5 text-3xl font-semibold">{title}</h1>}
      {failed && (
        <div className="mb-5">
          <LoadError busy={busy} onRetry={retry}>
            {shown ? "Could not refresh. These settings may be out of date." : "Could not load these settings."}
          </LoadError>
        </div>
      )}
      {!failed && !shown && <SkeletonCard label={`Loading ${title}`} />}
      {shown && children(shown)}
    </>
  );
}

/** Finds the client in the URL and loads its policy. `children` gets both. */
export function SettingsPage({ path, children }: { path: SettingsPath; children: (props: SettingsProps) => ReactNode }) {
  const clientId = useClientScope();
  const session = useQuery(sessionQuery).data;
  if (!session) return null;
  if (!clientId) return <ChooseClient path={path} agencyId={session.agency.id} />;
  const { role } = session.user;
  // The key starts a new form for another client.
  return (
    <ClientSettings key={clientId} path={path} clientId={clientId} canEdit={role === "admin"} canList={canOpen(role, "/clients")} timezone={session.agency.timezone}>
      {children}
    </ClientSettings>
  );
}
