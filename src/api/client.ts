import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

/** The only way the app talks to the API. */
export const createApi = (baseUrl: string) =>
  createClient<paths>({
    baseUrl,
    credentials: "same-origin",
    // Looked up per call, so the mock server can be installed after this module loads.
    fetch: (request) => globalThis.fetch(request),
  });

export const api = createApi(typeof window === "undefined" ? "/api/v1" : `${window.location.origin}/api/v1`);

/** An error answer from the API. Anything else that is thrown means the API could not be reached. */
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** For 422: what is wrong with each field. */
    readonly fields: { field: string; message: string }[] = [],
  ) {
    super(message);
  }
}

/** Resolves to the response body, or throws ApiFailure. */
export async function unwrap<T>(call: Promise<{ data?: T; error?: components["schemas"]["Error"]; response: Response }>): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) throw new ApiFailure(response.status, error?.code ?? "unknown", error?.message ?? "Something went wrong.", error?.fields);
  return data as T;
}
