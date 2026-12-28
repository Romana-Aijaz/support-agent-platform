import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { components } from "./schema";

export type Policy = components["schemas"]["Policy"];
type PolicySettings = components["schemas"]["PolicyInput"];

const params = (client_id: string) => ({ params: { path: { client_id } } });

export const policyQuery = (clientId: string) =>
  queryOptions({
    queryKey: ["policy", clientId],
    queryFn: () => unwrap(api.GET("/clients/{client_id}/policy", params(clientId))),
  });

/** Replaces the whole policy. Build `settings` from the newest copy, so another person's change is not undone. */
export const savePolicy = (clientId: string, settings: PolicySettings): Promise<Policy> => unwrap(api.PUT("/clients/{client_id}/policy", { ...params(clientId), body: settings }));

/** What a draft would have done last week. Saves nothing. For admins only. */
export const policyPreviewQuery = (clientId: string, draft: PolicySettings) =>
  queryOptions({
    queryKey: ["policy-preview", clientId, draft],
    queryFn: () => unwrap(api.POST("/clients/{client_id}/policy/preview", { ...params(clientId), body: draft })),
    placeholderData: keepPreviousData,
  });
