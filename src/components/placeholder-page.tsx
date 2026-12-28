"use client";

import { useQuery } from "@tanstack/react-query";
import { sessionQuery } from "@/api/session";
import { agencyOverviewQuery } from "@/api/shell";
import { routes, type RoutePath } from "@/lib/routes";
import { useForcedState } from "@/lib/use-forced-state";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { ErrorBanner } from "./ui/error-banner";
import { SkeletonCard } from "./ui/skeleton";

/** Stands in for a screen until its session. In mock mode, ?state=loading and ?state=error show those states. */
export function PlaceholderPage({ path }: { path: RoutePath }) {
  const route = routes.find((r) => r.path === path)!;
  const { icon, title } = route;
  const { forced, clear } = useForcedState();
  const agencyId = useQuery(sessionQuery).data?.agency.id;
  const query = useQuery({ ...agencyOverviewQuery(agencyId ?? ""), enabled: !!agencyId });

  const actual = query.isPending ? "loading" : query.isError ? "error" : "empty";
  const state = forced ?? actual;
  const retry = () => (state === actual ? void query.refetch() : clear());

  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">{title}</h1>
      {state === "loading" && <SkeletonCard label={`Loading ${title}`} />}
      {state === "error" && (
        <ErrorBanner
          action={
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          }
        >
          Could not load {title}.
        </ErrorBanner>
      )}
      {state === "empty" && (
        <EmptyState icon={icon} title="Nothing to show yet">
          This screen has not been built.
        </EmptyState>
      )}
    </>
  );
}
