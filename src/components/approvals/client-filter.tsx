"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { sessionQuery } from "@/api/session";
import { agencyOverviewQuery } from "@/api/shell";
import type { RoutePath } from "@/lib/routes";
import { FilterMenu } from "../ui/filter-menu";

/** Lists only the clients the signed-in person may see. Choosing one opens this page for it. "All clients" is only for a page that has such a view. */
export function ClientFilter({ clientId, path = "/approvals" }: { clientId: string | null; path?: RoutePath }) {
  const router = useRouter();
  const agencyId = useQuery(sessionQuery).data?.agency.id;
  const clients = useQuery({ ...agencyOverviewQuery(agencyId ?? ""), enabled: !!agencyId }).data?.clients ?? [];
  return (
    <FilterMenu
      label="Client"
      value={clientId ?? ""}
      options={[...(path === "/approvals" ? [{ value: "", label: "All clients" }] : []), ...clients.map((c) => ({ value: c.id, label: c.name }))]}
      onChange={(id) => router.push(id ? `${path}?client_id=${encodeURIComponent(id)}` : path)}
    />
  );
}
