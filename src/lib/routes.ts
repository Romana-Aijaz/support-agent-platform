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

/** Approvers may read Agent settings and Policies & Rules for their clients. Only admins may change them.
 * Navigation, breadcrumbs and access checks all read this list, so they cannot disagree. */
export const routes = [
  { path: "/overview", title: "Overview", group: "Workspace", icon: House, roles: EVERYONE },
  { path: "/inbox", title: "Support Inbox", group: "Workspace", icon: Mail, roles: EVERYONE, badge: "needs_human" },
  { path: "/agent-settings", title: "Agent settings", group: "Workspace", icon: Bot, roles: EVERYONE },
  { path: "/policies", title: "Policies & Rules", group: "Workspace", icon: Shield, roles: EVERYONE },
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

/** Who may approve or deny. The API decides for real, and answers 403. */
const DECIDERS: readonly Role[] = ["admin", "approver"];
export const canDecide = (role: Role): boolean => DECIDERS.includes(role);

/** The id in `/{section}/{id}`, or null on any other page. */
function idIn(section: string, pathname: string): string | null {
  const [, first, id, ...rest] = pathname.replace(/\/$/, "").split("/");
  if (first !== section || rest.length > 0) return null;
  if (!id) return null;
  try {
    return decodeURIComponent(id);
  } catch {
    return id; // Not a valid encoding, so not a real id. The API answers 404.
  }
}
export const clientIdIn = (pathname: string): string | null => idIn("clients", pathname);
export const approvalIdIn = (pathname: string): string | null => idIn("approvals", pathname);
/** A run's page sits under Activity Logs, so it has that page's access, breadcrumb and place in the sidebar. */
export const runIdIn = (pathname: string): string | null => idIn("activity-logs", pathname);
export const runPath = (runId: string): string => `/activity-logs/${encodeURIComponent(runId)}`;

/**
 * A path missing from the list is refused, so a new page is hidden until it is added there.
 * One client's page is open to everyone, unlike the client list: the API answers 404 for a client the user is not assigned to.
 */
export const canOpen = (role: Role, pathname: string): boolean => clientIdIn(pathname) !== null || (findRoute(pathname)?.roles.includes(role) ?? false);
