"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Session } from "@/api/session";
import { clientOverviewQuery } from "@/api/clients";
import { agencyOverviewQuery } from "@/api/shell";
import { cn } from "@/lib/cn";
import { findRoute, routesFor, type AppRoute } from "@/lib/routes";
import { useClientScope } from "@/lib/use-client-scope";
import { Logo } from "../logo";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher } from "./workspace-switcher";

const BADGES = {
  needs_human: { label: "need a person", style: "bg-raised text-fg" },
  pending_approvals: { label: "waiting for approval", style: "bg-warning/20 text-warning" },
};

function NavItem({ route, active, count, clientName }: { route: AppRoute; active: boolean; count: number | undefined; clientName: string | undefined }) {
  const Icon = route.icon;
  const badge = route.badge && BADGES[route.badge];
  return (
    <li>
      <Link
        href={route.path}
        aria-current={active ? "page" : undefined}
        className={cn("flex h-9.5 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-raised", active && "bg-raised")}
      >
        <Icon aria-hidden className={cn("size-4.5 shrink-0 text-muted", active && "text-primary")} />
        <span className="flex-1">{route.title}</span>
        {badge && !!count && (
          <span className={cn("rounded-xl px-2.5 py-0.5 text-xs", badge.style)}>
            {count}
            <span className="sr-only">
              {" "}
              {badge.label}
              {clientName && ` at ${clientName}`}
            </span>
          </span>
        )}
      </Link>
    </li>
  );
}

export function Sidebar({ session, onSignOut }: { session: Session; onSignOut: () => Promise<void> }) {
  const pathname = usePathname();
  const current = findRoute(pathname);
  const clientId = useClientScope();
  const agency = useQuery(agencyOverviewQuery(session.agency.id)).data;
  // On a page about one client the badges count that client only, never the whole agency.
  const { client } = useQuery({ ...clientOverviewQuery(clientId ?? ""), enabled: !!clientId }).data ?? {};
  // Without counts there is simply no badge. A wrong number would be worse.
  const totals = clientId === null ? agency?.totals : client?.totals;
  const visible = routesFor(session.user.role);

  return (
    <aside className="sticky top-0 flex h-dvh w-sidebar shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex h-topbar shrink-0 items-center border-b border-border px-5">
        <Logo />
      </div>
      <div className="border-b border-border p-4">
        <WorkspaceSwitcher agency={session.agency} />
      </div>
      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3.5 py-4">
        {(["Workspace", "Management"] as const).map((group) => {
          const items = visible.filter((r) => r.group === group);
          if (!items.length) return null;
          return (
            <div key={group}>
              <h2 id={`nav-${group}`} className="mb-2 px-2 text-xs font-medium tracking-wider text-muted uppercase">
                {group}
              </h2>
              <ul aria-labelledby={`nav-${group}`} className="space-y-0.5">
                {items.map((r) => (
                  <NavItem key={r.path} route={r} active={r.path === current?.path} count={r.badge && totals?.[r.badge]} clientName={client?.name} />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-border p-3">
        <UserMenu session={session} onSignOut={onSignOut} />
      </div>
    </aside>
  );
}
