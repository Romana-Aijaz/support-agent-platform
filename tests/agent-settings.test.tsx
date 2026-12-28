// @vitest-environment jsdom
import { cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AgentSettingsScreen } from "@/components/policies/agent-settings-screen";
import { setClock } from "@/lib/clock";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";
import { ACME, FIELD, type Person } from "./api";
import { button, input, policyAudits, settingsOf, showPage } from "./settings-page";

const nav = vi.hoisted(() => ({ pathname: "", search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

configure({ asyncUtilTimeout: 3000 }); // As in run.test.tsx.
beforeAll(() => setClock(() => store.now()));
afterAll(() => setClock(Date.now));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

async function show(clientId = ACME, person: Person = "alex") {
  nav.pathname = "/agent-settings";
  nav.search = `client_id=${clientId}`;
  const cache = await showPage(<AgentSettingsScreen />, person);
  await screen.findByLabelText("Tone of voice");
  return cache;
}
const client = (id = ACME) => store.db.clients.find((c) => c.id === id)!;
const current = () => screen.getByRole("group", { name: "Mode" }).querySelector("[aria-pressed=true]")!.getAttribute("aria-label");
const tool = (name: string) => screen.getByRole("switch", { name });
const save = () => userEvent.click(button("Save settings"));

describe("mode", () => {
  it("a stricter mode is one click", async () => {
    await show();
    expect(current()).toBe("Auto with approval");
    await userEvent.click(button("Suggest only"));
    await waitFor(() => expect(current()).toBe("Suggest only"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(client().mode).toBe("suggest_only");
    expect(screen.getByText(/^In Suggest only mode the agent only writes drafts/)).toBeDefined();
  });

  it("a looser mode asks first, then sends confirm: true", async () => {
    const sent: unknown[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.url.endsWith("/mode")) void request.clone().json().then((body) => sent.push(body));
    });
    await show();
    await userEvent.type(input("Tone of voice"), " Be brief.");
    await userEvent.click(button("Auto"));
    const dialog = within(screen.getByRole("alertdialog", { name: "Switch Acme Goods to Auto?" }));
    expect(client().mode).toBe("auto_with_approval");
    expect(dialog.getByText(/Replies will wait only when the send rule in Policies & Rules asks for approval\. The agent will issue refunds up to the refund approval limit without waiting for a person\. Refunds over the limit still wait for approval\./)).toBeDefined();
    await userEvent.click(dialog.getByRole("button", { name: "Switch to Auto" }));
    await waitFor(() => expect(current()).toBe("Auto"));
    expect(sent).toEqual([{ mode: "auto", confirm: true }]);
    // The rest of the page was not saved, and not lost.
    expect(input("Tone of voice").value).toMatch(/Be brief\.$/);
    expect(settingsOf(ACME).tone).not.toContain("Be brief.");
    server.events.removeAllListeners();
  });

  it("opens the confirm step on 409, when the mode became stricter elsewhere", async () => {
    client().mode = "auto";
    await show();
    client().mode = "suggest_only";
    await userEvent.click(button("Auto with approval"));
    const dialog = await screen.findByRole("alertdialog", { name: "Switch Acme Goods to Auto with approval?" });
    expect(dialog.textContent).toContain("Someone changed the mode after you opened this page.");
    expect(client().mode).toBe("suggest_only");
    await userEvent.click(within(dialog).getByRole("button", { name: "Switch to Auto with approval" }));
    await waitFor(() => expect(client().mode).toBe("auto_with_approval"));
  });
});

describe("tools, model, tone and guidance", () => {
  it.each([
    ["suggest_only", /only writes drafts, whatever these rules allow/],
    ["auto_with_approval", /every reply and every refund waits for approval, whatever the rules allow/],
    ["auto", null],
  ] as const)("says under the tools where %s is stricter than the rules", async (mode, note) => {
    client().mode = mode;
    await show();
    const text = screen.getByRole("region", { name: "Agent tools" }).textContent;
    if (note) expect(text).toMatch(note);
    else expect(text).not.toMatch(/ mode /);
  });

  it.each([
    ["suggest_only", "Not run in this mode", "Not run in this mode"],
    ["auto_with_approval", "Approval required", "Approval required"],
    ["auto", "Approval if low confidence (not enforced yet)", "Approval required over $100"],
  ] as const)("lists the nine agent tools with the rule for each in %s", async (mode, reply, refund) => {
    client().mode = mode;
    await show();
    const rows = within(screen.getByRole("region", { name: "Agent tools" })).getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows).toHaveLength(9);
    expect(rows).toContain(`Issue refundSpends money${refund}`);
    expect(rows).toContain(`Send replyCustomer-visible${reply}`);
    expect(document.body.textContent).not.toMatch(/hard block|vendor|after customer confirmation/i);
  });

  it("locks a tool that is blocked in Policies & Rules", async () => {
    settingsOf(ACME).blocked_tools.push("close_ticket");
    await show();
    expect(tool("Close ticket").getAttribute("aria-checked")).toBe("false");
    expect(tool("Close ticket").matches(":disabled")).toBe(true);
    expect(tool("Close ticket").closest("tr")!.textContent).toContain("Blocked in Policies & Rules");
  });

  it("saves the changes and records them, and leaves the rules alone", async () => {
    const before = structuredClone(settingsOf(ACME));
    const audits = policyAudits().length;
    await show();
    await userEvent.click(tool("Close ticket"));
    expect(tool("Close ticket").closest("tr")!.textContent).toContain("Turned off");
    await userEvent.selectOptions(input("Model"), "Fast");
    await userEvent.click(button("Remove guidance 1"));
    await userEvent.click(button("Add guidance"));
    expect(document.activeElement).toBe(input("Guidance 2"));
    await userEvent.type(input("Guidance 2"), "Offer an exchange first");
    await save();
    expect(await screen.findByText("Agent settings saved for Acme Goods.")).toBeDefined();
    expect(settingsOf(ACME)).toEqual({ ...before, model_id: "support-fast", enabled_tools: before.enabled_tools.filter((t) => t !== "close_ticket"), guidance: [before.guidance[1], "Offer an exchange first"] });
    expect(policyAudits()).toHaveLength(audits + 1);
  });

  it("turning a tool off and on again is not a change, and Discard puts everything back", async () => {
    await show();
    await userEvent.click(tool("Read ticket"));
    expect(screen.getByText("Unsaved changes for Acme Goods")).toBeDefined();
    await userEvent.click(tool("Read ticket"));
    expect(screen.getByText("No unsaved changes")).toBeDefined();
    await userEvent.click(button("Remove guidance 1"));
    await userEvent.click(button("Discard"));
    expect(input("Guidance 1").value).toBe(settingsOf(ACME).guidance[0]);
    expect(input("Guidance 2")).toBeDefined();
  });

  it("refuses empty guidance", async () => {
    await show();
    await userEvent.click(button("Add guidance"));
    await save();
    expect(await screen.findByText("Write the guidance or remove it.")).toBeDefined();
    expect(settingsOf(ACME).guidance).toHaveLength(2);
  });

  it("keeps the values when the API refuses them or fails", async () => {
    const answer = (status: number, body: object) => server.use(http.put("*/api/v1/clients/:id/policy", () => HttpResponse.json(body, { status }), { once: true }));
    await show();
    await userEvent.type(input("Tone of voice"), " Be brief.");
    answer(422, { code: "invalid", message: "Check the highlighted fields.", fields: [{ field: "tone", message: "Use 500 characters or fewer." }] });
    await save();
    expect(await screen.findByText("Use 500 characters or fewer.")).toBeDefined();
    expect(input("Tone of voice").getAttribute("aria-invalid")).toBe("true");
    answer(500, { code: "x", message: "x" });
    await save();
    expect(await screen.findByText("Could not save. Your changes are still here. Try again.")).toBeDefined();
    expect(input("Tone of voice").value).toMatch(/Be brief\.$/);
  });
});

describe("access", () => {
  it("is read-only for an assigned approver", async () => {
    await show(ACME, "daniel");
    expect(screen.getByText("Only an admin can change these.")).toBeDefined();
    for (const control of [...screen.getAllByRole("switch"), ...screen.getAllByRole("textbox"), input("Model"), button("Auto"), button("Suggest only"), button("Add guidance")]) expect(control.matches(":disabled")).toBe(true);
    for (const name of ["Save settings", "Discard"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("another client is not found", async () => {
    nav.pathname = "/agent-settings";
    nav.search = `client_id=${FIELD}`;
    await showPage(<AgentSettingsScreen />, "daniel");
    expect(await screen.findByRole("heading", { level: 1, name: "Client not found" })).toBeDefined();
  });
});
