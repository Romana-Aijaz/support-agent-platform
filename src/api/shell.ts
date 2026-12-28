import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "./client";

/** Totals here cover only the clients the signed-in user can see. */
export const agencyOverviewQuery = (agencyId: string) =>
  queryOptions({
    queryKey: ["agency-overview", agencyId],
    queryFn: () => unwrap(api.GET("/agencies/{agency_id}/overview", { params: { path: { agency_id: agencyId } } })),
  });

export const agenciesQuery = queryOptions({
  queryKey: ["agencies"],
  queryFn: () => unwrap(api.GET("/agencies")),
});

/** For one client, or for every client the user can see. */
export const logIntegrityQuery = (clientId?: string) =>
  queryOptions({
    queryKey: ["log-integrity", clientId ?? null],
    queryFn: () => unwrap(api.GET("/log-integrity", { params: { query: { client_id: clientId } } })),
  });
