import { Activity, Bot, ChartNoAxesColumn, CircleCheck, House, Mail, Settings, Shield, Store, Users, type LucideIcon } from "lucide-react";
import type { Role } from "@/api/session";

export interface AppRoute {
  path: string;
  title: string;
  group: "Workspace" | "Management";
  icon: LucideIcon;
  roles: readonly Role[];
  badge?: "needs_human" | "pending_approvals";
}

const ADMIN: readonly Role[] = ["admin"];
const EVERYONE: readonly Role[] = ["admin", "approver"];

/** Navigation, breadcrumbs and access checks all read this list, so they cannot disagree. */
export const routes = [
  { path: "/overview", title: "Overview", group: "Workspace", icon: House, roles: EVERYONE },
  { path: "/inbox", title: "Support Inbox", group: "Workspace", icon: Mail, roles: EVERYONE, badge: "needs_human" },
  { path: "/agent-settings", title: "Agent settings", group: "Workspace", icon: Bot, roles: ADMIN },
  { path: "/policies", title: "Policies & Rules", group: "Workspace", icon: Shield, roles: ADMIN },
  { path: "/approvals", title: "Approvals", group: "Workspace", icon: CircleCheck, roles: EVERYONE, badge: "pending_approvals" },
  { path: "/activity-logs", title: "Activity Logs", group: "Workspace", icon: Activity, roles: EVERYONE },
  { path: "/reports", title: "Reports", group: "Workspace", icon: ChartNoAxesColumn, roles: EVERYONE },
  { path: "/clients", title: "Client Workspaces", group: "Management", icon: Store, roles: ADMIN },
  { path: "/team", title: "Team Members", group: "Management", icon: Users, roles: ADMIN },
  { path: "/settings", title: "Settings", group: "Management", icon: Settings, roles: ADMIN },
] as const satisfies readonly AppRoute[];

export type RoutePath = (typeof routes)[number]["path"];

export const findRoute = (pathname: string): AppRoute | undefined => routes.find((r) => pathname === r.path || pathname.startsWith(`${r.path}/`));

export const routesFor = (role: Role): AppRoute[] => routes.filter((r: AppRoute) => r.roles.includes(role));

/** A path missing from the list is refused, so a new page is hidden until it is added there. */
export const canOpen = (role: Role, pathname: string): boolean => findRoute(pathname)?.roles.includes(role) ?? false;
