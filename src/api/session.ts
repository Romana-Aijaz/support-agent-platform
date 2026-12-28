import { QueryCache, QueryClient, queryOptions } from "@tanstack/react-query";
import { api, ApiFailure, unwrap } from "./client";
import type { components } from "./schema";

export type Session = components["schemas"]["Session"];
export type Role = components["schemas"]["Role"];

const SESSION_KEY = ["session"];
const isUnauthorized = (e: unknown): boolean => e instanceof ApiFailure && e.status === 401;

/** The signed-in user, or null when signed out. */
export const sessionQuery = queryOptions({
  queryKey: SESSION_KEY,
  queryFn: async (): Promise<Session | null> => {
    try {
      return await unwrap(api.GET("/auth/session"));
    } catch (e) {
      if (isUnauthorized(e)) return null;
      throw e;
    }
  },
});

/** Replaces the session and drops everything loaded for the previous user or agency. */
export function setSession(client: QueryClient, session: Session | null): void {
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
  client.setQueryData(sessionQuery.queryKey, session);
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // An answer from the API will not change on retry. A dropped connection might.
        retry: (count, error) => !(error instanceof ApiFailure && error.status < 500) && count < 1,
      },
    },
    queryCache: new QueryCache({
      // Any 401 means the session ended, so the app shell sends the user to sign in.
      onError: (error) => {
        if (isUnauthorized(error)) client.setQueryData(sessionQuery.queryKey, null);
      },
    }),
  });
  return client;
}

/** The password goes straight to the API. It is not kept in the query cache, state or logs. */
export const signIn = (email: string, password: string): Promise<Session> => unwrap(api.POST("/auth/login", { body: { email, password } }));

export async function signOut(): Promise<void> {
  try {
    await unwrap(api.POST("/auth/logout"));
  } catch (e) {
    if (!isUnauthorized(e)) throw e; // 401: already signed out.
  }
}

export const requestPasswordReset = (email: string): Promise<unknown> => unwrap(api.POST("/auth/password-reset", { body: { email } }));

export const switchAgency = (agency_id: string): Promise<Session> => unwrap(api.PUT("/auth/agency", { body: { agency_id } }));
