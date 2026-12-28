// @vitest-environment jsdom
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, sessionQuery, signIn, type Session } from "@/api/session";
import { LoginForm } from "@/components/login-form";
import { LogChip } from "@/components/shell/log-chip";
import { WorkspaceSwitcher } from "@/components/shell/workspace-switcher";
import { PasswordField } from "@/components/ui/password-field";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";
import { server } from "../src/mocks/server";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  server.resetHandlers();
  push.mockReset();
});

function show(ui: ReactNode): QueryClient {
  const client = createQueryClient();
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return client;
}

describe("password field", () => {
  const input = () => screen.getByLabelText<HTMLInputElement>("Password");

  it("is hidden, shows on request, and hides again when focus leaves", async () => {
    const user = userEvent.setup();
    render(
      <>
        <PasswordField label="Password" />
        <button>Elsewhere</button>
      </>,
    );
    expect(input().type).toBe("password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(input().type).toBe("text");
    await user.type(input(), "abc");
    expect(input().type).toBe("text");
    await user.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(input().type).toBe("password");
  });

  it("can be toggled by mouse and by keyboard", async () => {
    const user = userEvent.setup();
    render(<PasswordField label="Password" />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input().type).toBe("password");
    await user.tab();
    await user.keyboard(" ");
    expect(input().type).toBe("text");
    await user.tab();
    expect(input().type).toBe("password");
  });

  it("hides when the form is submitted with Enter", async () => {
    const user = userEvent.setup();
    render(<PasswordField label="Password" />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    await user.type(input(), "abc{Enter}");
    expect(input().type).toBe("password");
  });
});

describe("login form", () => {
  it("checks the fields before calling the API", async () => {
    const user = userEvent.setup();
    show(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeDefined();
    expect(screen.getByText("Enter your password.")).toBeDefined();
  });

  it("says when the server cannot be reached, and clears the password", async () => {
    server.use(http.post("*/api/v1/auth/login", () => HttpResponse.error()));
    const user = userEvent.setup();
    show(<LoginForm />);
    await user.type(screen.getByLabelText("Work email"), "alex@northstar.agency");
    await user.type(screen.getByLabelText("Password"), MOCK_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not reach the server");
    expect(screen.getByLabelText<HTMLInputElement>("Password").value).toBe("");
  });

  it("keeps the password out of everything it caches", async () => {
    const user = userEvent.setup();
    const client = show(<LoginForm />);
    await user.type(screen.getByLabelText("Work email"), "alex@northstar.agency");
    await user.type(screen.getByLabelText("Password"), MOCK_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(client.getQueryData(sessionQuery.queryKey)?.user.name).toBe("Alex Morgan"));
    expect(client.getMutationCache().getAll()).toHaveLength(0);
    expect(document.body.innerHTML).not.toContain(MOCK_PASSWORD);
    expect(screen.getByLabelText<HTMLInputElement>("Password").value).toBe("");
  });

  it("answers a password reset the same way for any email", async () => {
    const user = userEvent.setup();
    show(<LoginForm />);
    await user.type(screen.getByLabelText("Work email"), "nobody@example.com");
    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(await screen.findByText(/If an account exists/)).toBeDefined();
  });
});

describe("log chip", () => {
  const integrity = (status: "verified" | "broken") => ({ status, record_count: 1, run_count: 1, checked_at: "2026-12-28T15:00:00Z", broken: [] });

  it("reports a broken log", async () => {
    server.use(http.get("*/api/v1/log-integrity", () => HttpResponse.json(integrity("broken"))));
    show(<LogChip />);
    expect(screen.getByText("Checking log…")).toBeDefined();
    expect(await screen.findByText("Log check failed")).toBeDefined();
  });

  it("does not claim the log is verified when the check cannot be read", async () => {
    server.use(http.get("*/api/v1/log-integrity", () => HttpResponse.json({ code: "forbidden", message: "No." }, { status: 403 })));
    show(<LogChip />);
    expect(await screen.findByText("Log status unavailable")).toBeDefined();
  });
});

describe("workspace switcher", () => {
  it("switches agency, drops the old agency's data and goes home", async () => {
    const session = await signIn("alex@northstar.agency", MOCK_PASSWORD);
    const other: Session["agency"] = { ...session.agency, id: "ag_other", name: "Other Agency" };
    server.use(
      http.get("*/api/v1/agencies", () => HttpResponse.json({ items: [session.agency, other] })),
      http.put("*/api/v1/auth/agency", async ({ request }) => {
        expect(await request.json()).toEqual({ agency_id: "ag_other" });
        return HttpResponse.json({ ...session, agency: other });
      }),
    );
    const user = userEvent.setup();
    const client = show(<WorkspaceSwitcher agency={session.agency} />);
    client.setQueryData(["agency-overview", session.agency.id], "old");
    await user.click(screen.getByRole("button", { name: "Workspace: Northstar Agency" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Other Agency" }));
    await waitFor(() => expect(client.getQueryData(sessionQuery.queryKey)?.agency.id).toBe("ag_other"));
    expect(client.getQueryData(["agency-overview", session.agency.id])).toBeUndefined();
    expect(push).toHaveBeenCalledWith("/overview");
  });
});
