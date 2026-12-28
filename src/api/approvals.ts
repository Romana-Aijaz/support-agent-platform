import { infiniteQueryOptions, queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import { refreshAll } from "./clients";
import type { components } from "./schema";

export type Approval = components["schemas"]["Approval"];
export type ApprovalDetail = components["schemas"]["ApprovalDetail"];
export type ApprovalStatus = components["schemas"]["ApprovalStatus"];
export type ApprovalType = components["schemas"]["ApprovalType"];

export interface ApprovalFilters {
  client_id?: string | undefined;
  status: ApprovalStatus[];
  type?: ApprovalType | undefined;
  q?: string | undefined;
}

/** Longest waiting first, one page at a time. */
export const approvalsQuery = (filters: ApprovalFilters) =>
  infiniteQueryOptions({
    queryKey: ["approvals", filters],
    queryFn: ({ pageParam }) => unwrap(api.GET("/approvals", { params: { query: { ...filters, cursor: pageParam } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });

export const approvalCountQuery = (filters: ApprovalFilters) =>
  queryOptions({
    queryKey: ["approval-count", filters],
    queryFn: async () => (await unwrap(api.GET("/approvals", { params: { query: { ...filters, limit: 1 } } }))).total,
  });

export const approvalQuery = (id: string) =>
  queryOptions({
    queryKey: ["approval", id],
    queryFn: () => unwrap(api.GET("/approvals/{approval_id}", { params: { path: { approval_id: id } } })),
  });

/** The first decision wins. A later one is refused with 409 `already_decided`. */
export const decideApproval = (id: string, decision: "approve" | "deny", note: string): Promise<Approval> =>
  unwrap(api.POST("/approvals/{approval_id}/decision", { params: { path: { approval_id: id } }, body: { decision, ...(note && { note }) } }));

/** The most requests one bulk deny may name. */
export const MAX_BULK_DENY = 100;
export const bulkDeny = (approval_ids: string[]) => unwrap(api.POST("/approvals/bulk-deny", { body: { approval_ids } }));

/** Shows the decision at once, then refreshes every list and count that may depend on it. */
export async function applyDecision(cache: QueryClient, approval: Approval): Promise<void> {
  const { queryKey } = approvalQuery(approval.id);
  await cache.cancelQueries({ queryKey }); // An older answer must not land on top of this one.
  cache.setQueryData(queryKey, (old) => old && { ...old, approval });
  refreshAll(cache);
}

const REFUSED_KEY = ["decisions-refused"];

/** Remembers a 403 for this session, so the buttons go away on every approval screen. Signing in again clears it. */
export function refuseDecisions(cache: QueryClient): void {
  cache.setQueryData(REFUSED_KEY, true);
  refreshAll(cache, { session: true });
}
export const useDecisionsRefused = (): boolean => useQuery({ queryKey: REFUSED_KEY, queryFn: () => false, enabled: false }).data ?? false;
