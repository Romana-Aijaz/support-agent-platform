"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { approvalQuery } from "@/api/approvals";
import { clientOverviewQuery } from "@/api/clients";
import { runQuery } from "@/api/runs";
import { sessionQuery, setSession, signOut } from "@/api/session";
import { HOME, loginPath } from "@/lib/return-to";
import { approvalIdIn, canOpen, clientIdIn, findRoute, runIdIn } from "@/lib/routes";
import { useClientScope } from "@/lib/use-client-scope";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { ErrorBanner } from "../ui/error-banner";
import { SkeletonCard } from "../ui/skeleton";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

/**
 * Wraps every signed-in page: session check, access check, sidebar and top bar.
 * This only decides what to show. The API enforces the real permissions.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const { data: session, isError, refetch } = useQuery(sessionQuery);
  const clientId = useClientScope();
  const approvalId = approvalIdIn(pathname);
  const clientName = useQuery({ ...clientOverviewQuery(clientId ?? ""), enabled: !!session && !!clientId }).data?.client.name;
  const orderNumber = useQuery({ ...approvalQuery(approvalId ?? ""), enabled: !!session && approvalId !== null }).data?.approval.order_number;
  const runId = runIdIn(pathname);
  const runNumber = useQuery({ ...runQuery(runId ?? ""), enabled: !!session && runId !== null }).data?.run.number;
  const choseToLeave = useRef(false);

  useEffect(() => {
    if (session !== null) return;
    // After signing out on purpose, the next person should not land on this user's page.
    router.replace(choseToLeave.current ? "/login" : loginPath(window.location.pathname + window.location.search + window.location.hash));
  }, [session, router]);

  if (!session) {
    return (
      <main className="mx-auto max-w-login px-4 py-16">
        {session === undefined && isError ? (
          <ErrorBanner
            action={
              <Button variant="secondary" onClick={() => refetch()}>
                Try again
              </Button>
            }
          >
            Could not check your session.
          </ErrorBanner>
        ) : (
          <SkeletonCard label="Loading your workspace" />
        )}
      </main>
    );
  }

  const allowed = canOpen(session.user.role, pathname);
  const { title } = findRoute(pathname) ?? {};
  const clientCrumb = clientId !== null && (clientName ?? "Client");
  const crumbs =
    clientIdIn(pathname) !== null
      ? [canOpen(session.user.role, "/clients") && title, clientCrumb] // The client list is a step on the way only for people who can open it.
      : runId !== null
        ? [title, runNumber ? `Run #${runNumber}` : "Run"]
        : [clientCrumb, title, approvalId !== null && (orderNumber ? `#${orderNumber}` : "Request")];
  const leave = async () => {
    await signOut();
    choseToLeave.current = true;
    setSession(client, null);
  };

  return (
    <div className="flex">
      <a href="#content" className="sr-only z-50 rounded-lg bg-surface px-4 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <Sidebar session={session} onSignOut={leave} />
      <div className="min-w-0 flex-1">
        <Topbar crumbs={[session.agency.name, ...(allowed ? crumbs.filter((c) => !!c).map(String) : ["No access"])]} showLogChip={clientId === null && approvalId === null} />
        <main id="content" tabIndex={-1} className="px-10 py-6">
          {allowed ? (
            children
          ) : (
            <>
              <h1 className="mb-6 text-3xl font-semibold">No access</h1>
              <EmptyState icon={Lock} title="You do not have access to this page">
                <p>Ask an agency admin if you need it.</p>
                <Link href={HOME} className="mt-4 inline-block rounded-md text-primary hover:underline">
                  Go to Overview
                </Link>
              </EmptyState>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
