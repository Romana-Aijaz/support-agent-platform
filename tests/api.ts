import createClient from "openapi-fetch";
import type { paths } from "../src/api/schema";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";
import { assertMatchesContract } from "./contract";

/** Raw text of every response, for the privacy checks. */
export const seen: { url: string; body: string }[] = [];

/** The generated client, with every response checked against the contract. */
export const api = createClient<paths>({
  baseUrl: "http://mock.test/api/v1",
  fetch: async (request) => {
    const response = await globalThis.fetch(request.clone());
    await assertMatchesContract(request, response);
    seen.push({ url: `${request.method} ${request.url}`, body: await response.clone().text() });
    return response;
  },
});

export type Person = "alex" | "maya" | "daniel" | "sana";

export async function signIn(person: Person = "alex"): Promise<void> {
  const { error } = await api.POST("/auth/login", { body: { email: `${person}@northstar.agency`, password: MOCK_PASSWORD } });
  if (error) throw new Error(error.message);
}

/** Unwraps a call that must succeed. */
export async function ok<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(error)}`);
  return data as T;
}

export const ACME = "cl_acme";
export const NORTHSTAR = "cl_northstar_home";
export const FIELD = "cl_field_form";
export const AGENCY = "ag_northstar";
export const MONTH = "2026-12";
