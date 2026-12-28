import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";
import { sessionQuery } from "./session";

export type Client = components["schemas"]["Client"];
export type ClientOverview = components["schemas"]["ClientOverview"];
type Mode = components["schemas"]["Mode"];

const path = (client_id: string) => ({ path: { client_id } });

/** One client's own totals, attention list and newest events. */
export const clientOverviewQuery = (clientId: string) =>
  queryOptions({
    queryKey: ["client-overview", clientId],
    queryFn: () => unwrap(api.GET("/clients/{client_id}/overview", { params: path(clientId) })),
  });

/** The client's newest run. The start time is in the key, so a newer run is never shown as the old one. */
export const lastRunQuery = (clientId: string, startedAt: string | null) =>
  queryOptions({
    queryKey: ["last-run", clientId, startedAt],
    queryFn: async () => (await unwrap(api.GET("/runs", { params: { query: { client_id: clientId, limit: 1 } } }))).items[0] ?? null,
  });

/** Tells whether an approved action can run here, or a person must do it. */
export const connectionsQuery = (clientId: string) =>
  queryOptions({
    queryKey: ["connections", clientId],
    queryFn: async () => (await unwrap(api.GET("/clients/{client_id}/connections", { params: path(clientId) }))).items,
  });

export const stopAgent = (clientId: string) => unwrap(api.POST("/clients/{client_id}/stop", { params: path(clientId), body: {} }));

export const resumeAgent = (clientId: string): Promise<Client> => unwrap(api.POST("/clients/{client_id}/resume", { params: path(clientId) }));

/** A looser mode without `confirm` is refused with 409 `confirmation_required`. */
export const setClientMode = (clientId: string, mode: Mode, confirm: boolean): Promise<Client> =>
  unwrap(api.PUT("/clients/{client_id}/mode", { params: path(clientId), body: { mode, ...(confirm && { confirm }) } }));

/** Asks again for everything on screen, and marks the rest out of date. Does not wait for the answers. */
export function refreshAll(cache: QueryClient, { session = false } = {}): void {
  void cache.invalidateQueries({ predicate: (q) => session || q.queryKey[0] !== sessionQuery.queryKey[0] });
}

/** Shows the API's answer to a change at once, then refreshes every count that may depend on it. */
export async function applyClient(cache: QueryClient, client: Client): Promise<void> {
  const { queryKey } = clientOverviewQuery(client.id);
  await cache.cancelQueries({ queryKey }); // An older answer must not land on top of this one.
  cache.setQueryData(queryKey, (old) => {
    if (!old) return old;
    // Stopping cancels every waiting approval, so none may stay in the list.
    return { ...old, client, attention: client.stopped_at ? old.attention.filter((a) => a.kind !== "approval") : old.attention };
  });
  refreshAll(cache);
}
