// @vitest-environment jsdom
import { cleanup, configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PoliciesScreen } from "@/components/policies/policies-screen";
import { setClock } from "@/lib/clock";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";
import { ACME, api, FIELD, signIn, type Person } from "./api";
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

async function show(clientId: string | null = ACME, person: Person = "alex") {
  nav.pathname = "/policies";
  nav.search = clientId ? `client_id=${clientId}` : "";
  return showPage(<PoliciesScreen />, person);
}
const APPROVAL = /^Require human approval/;
const DAILY = /^Block automatic refunds/;
const REPLIES = /^Limit agent replies/;
const BUDGET = /monthly budget/;
const loaded = () => screen.findByLabelText(APPROVAL);
const preview = () => screen.getByRole("region", { name: "Policy preview" });

async function type(name: RegExp, text: string) {
  await userEvent.clear(input(name));
  if (text) await userEvent.type(input(name), text);
}
const save = () => userEvent.click(button("Save policy"));
const refuse = (status: number, body: object = { code: "x", message: "x" }) => server.use(http.put("*/api/v1/clients/:id/policy", () => HttpResponse.json(body, { status }), { once: true }));

describe("Policies & Rules", () => {
  it("shows the client's saved rules, in dollars", async () => {
    await show();
    await loaded();
    expect([APPROVAL, DAILY, REPLIES, BUDGET].map((n) => input(n).value)).toEqual(["100", "500", "150", "300"]);
    expect(input("Require approval before sending").value).toBe("low_confidence");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" }).textContent).toBe("Northstar AgencyAcme GoodsPolicies & Rules");
    expect(screen.getByRole("link", { name: /^Approvals/ }).textContent).toContain("at Acme Goods");
    expect(document.body.textContent).not.toMatch(/pause all|kill switch|daily (spend|budget)|immutable|enforced before/i);
  });

  it("says which settings are not enforced yet", async () => {
    await show();
    await loaded();
    const described = (name: string | RegExp) => input(name).getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)!.textContent).join(" ");
    expect(described(DAILY)).toContain("Saved, but not enforced yet.");
    expect(described(REPLIES)).toContain("Saved, but not enforced yet.");
    expect(described("Require approval before sending")).toContain("Low confidence is not enforced yet. To hold replies for review in Auto, choose every reply.");
    expect(described("Require approval before sending")).toContain("Auto: follows this. Auto with approval: every reply waits. Suggest only: a person sends.");
    expect(described(APPROVAL)).not.toContain("enforced");
    await userEvent.selectOptions(input("Require approval before sending"), "always");
    expect(screen.queryByText(/^Low confidence is not enforced yet/)).toBeNull();
  });

  it("saves dollars as cents, records an audit event, and changes nothing else", async () => {
    const before = structuredClone(settingsOf(ACME));
    const audits = policyAudits().length;
    await show();
    await loaded();
    expect(button("Save policy").getAttribute("aria-disabled")).toBe("true");
    await type(APPROVAL, "1,250.5");
    expect(screen.getByText("Unsaved changes")).toBeDefined();
    await save();
    expect(await screen.findByText("Policy saved for Acme Goods.")).toBeDefined();
    expect(settingsOf(ACME)).toEqual({ ...before, refund_approval_threshold_cents: 125_050 });
    expect(policyAudits()).toHaveLength(audits + 1);
    expect(store.db.auditEvents.filter((a) => a.action === "policy_updated").some((a) => a.changes.some((c) => c.field === "refund_approval_threshold_cents" && c.after === 125_050) && a.actor_id === "usr_alex")).toBe(true);
    await waitFor(() => expect(input(APPROVAL).value).toBe("1,250.50"));
    expect(screen.getByText("No unsaved changes")).toBeDefined();
  });

  it("does not send a value that is only written differently", async () => {
    const audits = policyAudits().length;
    await show();
    await loaded();
    await type(APPROVAL, "100.00");
    await save();
    expect(await screen.findByText("Nothing had changed, so nothing was saved.")).toBeDefined();
    expect(input(APPROVAL).value).toBe("100");
    expect(policyAudits()).toHaveLength(audits);
  });

  it("checks a field on blur, blocks saving, and stops the preview", async () => {
    await show();
    await loaded();
    await type(DAILY, "25000");
    expect(screen.queryByText(/^Value too high/)).toBeNull();
    await userEvent.tab();
    expect(await screen.findByText("Value too high. Maximum allowed is $5,000.")).toBeDefined();
    expect(input(DAILY).getAttribute("aria-invalid")).toBe("true");
    expect(within(preview()).getByText("Fix the highlighted values to see the preview.")).toBeDefined();
    await save();
    expect(settingsOf(ACME).daily_refund_cap_cents).toBe(50_000);
    expect(input(DAILY).value).toBe("25000");
    expect(document.activeElement).toBe(input(DAILY));
    // Corrected while still in the field: the error goes and the preview comes back.
    await type(DAILY, "400");
    await waitFor(() => expect(screen.queryByText(/^Value too high/)).toBeNull());
    expect(within(preview()).queryByText(/^Fix the highlighted/)).toBeNull();
  });

  it("checks on submit too, without a blur first", async () => {
    await show();
    await loaded();
    await userEvent.clear(input(BUDGET));
    // user-event does not press a submit button that sits outside its form. Playwright checks the Enter key.
    fireEvent.submit(document.getElementById("policy-form")!);
    expect(await screen.findByText("Enter an amount.")).toBeDefined();
    expect(settingsOf(ACME).monthly_budget_cents).toBe(30_000);
  });

  it("shows a 422 on its field in the same words, and keeps the values", async () => {
    // The API is stricter than this page knows.
    refuse(422, { code: "invalid", message: "Check the highlighted fields.", fields: [{ field: "daily_refund_cap_cents", message: "Value too high. Maximum allowed is $3,000." }] });
    await show();
    await loaded();
    await type(APPROVAL, "120");
    await type(DAILY, "4000");
    await save();
    expect(await screen.findByText("Value too high. Maximum allowed is $3,000.")).toBeDefined();
    expect(document.activeElement).toBe(input(DAILY));
    await userEvent.tab();
    expect(screen.getByText("Value too high. Maximum allowed is $3,000.")).toBeDefined();
    expect([input(APPROVAL).value, input(DAILY).value]).toEqual(["120", "4000"]);
    await save();
    expect(await screen.findByText("Policy saved for Acme Goods.")).toBeDefined();
  });

  it("names a refused setting that is not on this page", async () => {
    refuse(422, { code: "invalid", message: "Check the highlighted fields.", fields: [{ field: "model_id", message: "Choose another model." }] });
    await show();
    await loaded();
    await type(REPLIES, "90");
    await save();
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save. Your changes are still here. model id: Choose another model.");
    expect(input(REPLIES).value).toBe("90");
  });

  it("keeps the values when saving fails, and saves on the next try", async () => {
    refuse(500);
    await show();
    await loaded();
    await type(REPLIES, "90");
    await save();
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save. Your changes are still here. Try again.");
    expect(input(REPLIES).value).toBe("90");
    await save();
    expect(await screen.findByText("Policy saved for Acme Goods.")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(settingsOf(ACME).max_replies_per_day).toBe(90);
  });

  it("keeps another person's changes made after the page loaded", async () => {
    await show();
    await loaded();
    await type(REPLIES, "90");
    const maya = store.db.users.find((u) => u.id === "usr_maya")!;
    store.savePolicy(maya, ACME, { ...settingsOf(ACME), monthly_budget_cents: 45_000, tone: "Maya's tone", blocked_tools: [...settingsOf(ACME).blocked_tools, "close_ticket"] });
    await save();
    expect(await screen.findByText("Policy saved for Acme Goods.")).toBeDefined();
    expect(settingsOf(ACME)).toMatchObject({ max_replies_per_day: 90, monthly_budget_cents: 45_000, tone: "Maya's tone" });
    expect(settingsOf(ACME).blocked_tools).toContain("close_ticket");
    await waitFor(() => expect(input(BUDGET).value).toBe("450"));
  });

  it("a refresh does not overwrite what is being typed", async () => {
    const cache = await show();
    await loaded();
    await type(REPLIES, "90");
    settingsOf(ACME).monthly_budget_cents = 45_000;
    await cache.invalidateQueries();
    expect(input(REPLIES).value).toBe("90");
  });

  it("a 403 reloads the session, says so, and leaves the page read-only", async () => {
    await show();
    await loaded();
    await type(REPLIES, "90");
    Object.assign(store.db.users.find((u) => u.id === "usr_alex")!, { role: "approver", client_ids: [ACME] });
    await save();
    expect(await screen.findByText("You do not have permission to do this.")).toBeDefined();
    expect(await screen.findByText("Only an admin can change these.")).toBeDefined();
    expect(input(REPLIES).matches(":disabled")).toBe(true);
    expect(input(REPLIES).value).toBe("90");
    expect(screen.queryByRole("button", { name: "Save policy" })).toBeNull();
    expect(settingsOf(ACME).max_replies_per_day).toBe(150);
  });

  it("warns before the tab closes, only with unsaved changes", async () => {
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await show();
    await loaded();
    expect(closing()).toBe(false);
    await type(REPLIES, "90");
    expect(closing()).toBe(true);
  });
});

describe("blocked tools", () => {
  it("adds only agent tools, and keeps the other names", async () => {
    const others = [...settingsOf(ACME).blocked_tools];
    await show();
    await loaded();
    const locked = within(screen.getByRole("group", { name: "Also blocked, not agent tools" }));
    for (const name of others) expect(locked.getByText(name)).toBeDefined();
    expect(locked.queryByRole("button")).toBeNull();
    await userEvent.click(button("Add tool"));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["list_open_tickets", "get_ticket", "lookup_order", "get_customer", "draft_reply", "send_reply", "issue_refund", "close_ticket", "escalate_to_human"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "issue_refund" }));
    await save();
    await screen.findByText("Policy saved for Acme Goods.");
    expect(settingsOf(ACME).blocked_tools).toEqual([...others, "issue_refund"]);

    await userEvent.click(button("Stop blocking issue_refund"));
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Blocked agent tools" }));
    await save();
    await waitFor(() => expect(settingsOf(ACME).blocked_tools).toEqual(others));
  });
});

describe("preview", () => {
  it("shows the draft's effect without saving, and marks rules that are not enforced yet", async () => {
    const audits = policyAudits().length;
    await show();
    await loaded();
    expect(await within(preview()).findByText("Refund over $100: 2 sent for approval")).toBeDefined();
    expect(preview().textContent).toContain("from Dec 21–27.");
    await type(APPROVAL, "140");
    await type(DAILY, "140");
    await waitFor(() => expect(within(preview()).getByRole("group", { name: "Blocked" }).textContent).toMatch(/^1/));
    const row = within(preview()).getByText(/^Daily refund cap/).closest("li")!;
    expect(row.textContent).toBe("Daily refund cap: 1 blocked (not enforced yet)");
    expect(policyAudits()).toHaveLength(audits);
    expect(settingsOf(ACME)).toMatchObject({ refund_approval_threshold_cents: 10_000, daily_refund_cap_cents: 50_000 });
  });

  it("can fail and be asked again, without losing the form", async () => {
    server.use(http.post("*/policy/preview", () => HttpResponse.json({ code: "x", message: "x" }, { status: 422 }), { once: true }));
    await show();
    await loaded();
    expect(await within(preview()).findByText("Could not load the preview.")).toBeDefined();
    await userEvent.click(within(preview()).getByRole("button", { name: "Try again" }));
    expect(await within(preview()).findByText(/^Replayed against/)).toBeDefined();
  });
});

describe("access and states", () => {
  it("is read-only for an assigned approver, with no preview, save or Stop agent", async () => {
    let previews = 0;
    server.use(http.post("*/policy/preview", () => void previews++));
    await show(ACME, "daniel");
    await loaded();
    expect(screen.getByText("Only an admin can change these.")).toBeDefined();
    const form = screen.getByRole("group", { name: "Rules for Acme Goods" });
    for (const control of [...within(form).getAllByRole("textbox"), ...within(form).getAllByRole("combobox"), ...within(form).getAllByRole("button")]) expect(control.matches(":disabled")).toBe(true);
    for (const name of ["Save policy", "Stop agent"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("region", { name: "Policy preview" })).toBeNull();
    expect(previews).toBe(0);
  });

  it("the API refuses an approver's preview and save, and hides other clients", async () => {
    await signIn("daniel");
    const at = (client_id: string) => ({ params: { path: { client_id } } });
    const body = settingsOf(ACME);
    expect((await api.GET("/clients/{client_id}/policy", at(ACME))).response.status).toBe(200);
    expect((await api.POST("/clients/{client_id}/policy/preview", { ...at(ACME), body })).response.status).toBe(403);
    expect((await api.PUT("/clients/{client_id}/policy", { ...at(ACME), body })).response.status).toBe(403);
    expect((await api.GET("/clients/{client_id}/policy", at(FIELD))).response.status).toBe(404);
  });

  it("another client is not found", async () => {
    await show(FIELD, "daniel");
    expect(await screen.findByRole("heading", { level: 1, name: "Client not found" })).toBeDefined();
    expect(document.body.textContent).not.toContain("Field & Form");
  });

  it("asks for a client first, and lists only assigned ones", async () => {
    await show(null, "daniel");
    expect((await screen.findByRole("link", { name: "Acme Goods" })).getAttribute("href")).toBe("/policies?client_id=cl_acme");
    expect(screen.getByRole("link", { name: "Northstar Home" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Field & Form" })).toBeNull();
  });

  it("shows an error, and loads after Try again", async () => {
    server.use(http.get("*/api/v1/clients/:id/policy", () => HttpResponse.json({ code: "x", message: "x" }, { status: 422 }), { once: true }));
    await show();
    expect(await screen.findByText("Could not load these settings.")).toBeDefined();
    await userEvent.click(button("Try again"));
    expect(await loaded()).toBeDefined();
  });
});
