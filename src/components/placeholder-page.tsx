"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { sessionQuery } from "@/api/session";
import { agencyOverviewQuery } from "@/api/shell";
import { MOCKING } from "@/lib/mocking";
import { routes, type RoutePath } from "@/lib/routes";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { ErrorBanner } from "./ui/error-banner";
import { SkeletonCard } from "./ui/skeleton";

/** Stands in for a screen until its session. In mock mode, ?state=loading and ?state=error show those states. */
export function PlaceholderPage({ path, title: ownTitle }: { path: RoutePath; /** For a sub-page of the route. */ title?: string }) {
  const route = routes.find((r) => r.path === path)!;
  const { icon } = route;
  const title = ownTitle ?? route.title;
  const router = useRouter();
  const pathname = usePathname();
  const forced = useSearchParams().get("state");
  const agencyId = useQuery(sessionQuery).data?.agency.id;
  const query = useQuery({ ...agencyOverviewQuery(agencyId ?? ""), enabled: !!agencyId });

  const actual = query.isPending ? "loading" : query.isError ? "error" : "empty";
  const state = MOCKING && (forced === "loading" || forced === "error") ? forced : actual;
  const retry = () => (state === actual ? void query.refetch() : router.replace(pathname));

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
