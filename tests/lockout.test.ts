import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";
import { api } from "./api";

const attempt = async (email: string, password: string) => {
  const { error, response } = await api.POST("/auth/login", { body: { email, password } });
  return { status: response.status, error };
};
const ALEX = "alex@northstar.agency";

afterEach(() => vi.restoreAllMocks());

describe("lockout", () => {
  it.each([ALEX, "nobody@example.com"])("locks %s on the fifth wrong password", async (email) => {
    for (let i = 0; i < 4; i++) expect((await attempt(email, "wrong")).status).toBe(401);
    expect((await attempt(email, "wrong")).status).toBe(429);
    expect(await attempt(email, MOCK_PASSWORD)).toMatchObject({ status: 429, error: { code: "account_locked" } });
    expect((await attempt("maya@northstar.agency", MOCK_PASSWORD)).status).toBe(200);
  });

  it("starts counting again after a successful sign-in", async () => {
    for (let i = 0; i < 4; i++) await attempt(ALEX, "wrong");
    expect((await attempt(ALEX, MOCK_PASSWORD)).status).toBe(200);
    expect((await attempt(ALEX, "wrong")).status).toBe(401);
  });

  it("ends after 15 minutes", async () => {
    for (let i = 0; i < 5; i++) await attempt(ALEX, "wrong");
    const later = Date.now() + 15 * 60_000;
    vi.spyOn(Date, "now").mockImplementation(() => later);
    expect((await attempt(ALEX, MOCK_PASSWORD)).status).toBe(200);
  });
});
