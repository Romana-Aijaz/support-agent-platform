// @vitest-environment jsdom
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, sessionQuery, setSession, signIn, type Session } from "@/api/session";
import { ClientOverviewScreen } from "@/components/clients/client-overview-screen";
import { Sidebar } from "@/components/shell/sidebar";
import { isLooser } from "@/components/ui/mode-chip";
import { ToastProvider } from "@/components/ui/toast";
import { setClock } from "@/lib/clock";
import { formatMoney, formatWhen } from "@/lib/format";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";
import { ACME, FIELD, MONTH, NORTHSTAR, type Person } from "./api";

const nav = vi.hoisted(() => ({ pathname: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const API = "*/api/v1/clients/:id";
/** Every change the screen asked for, with its body. */
let sent: { url: string; body: unknown }[] = [];

const record = ({ request }: { request: Request }) => {
  if (request.method === "GET" || request.url.includes("/auth/")) return;
  const url = new URL(request.url).pathname.replace("/api/v1/clients/", "");
  void request.clone().text().then((t) => sent.push({ url, body: t ? JSON.parse(t) : null }));
};

beforeAll(() => {
  setClock(() => store.now());
  server.events.on("request:start", record);
});
afterAll(() => {
  setClock(Date.now);
  server.events.removeAllListeners();
});
beforeEach(() => {
  sent = [];
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

function SidebarForSession() {
  const session: Session | null | undefined = useQuery(sessionQuery).data;
  return session ? <Sidebar session={session} onSignOut={async () => undefined} /> : null;
}

async function show(clientId: string, person: Person = "alex") {
  nav.pathname = `/clients/${clientId}`;
  const cache = createQueryClient();
  setSession(cache, await signIn(`${person}@northstar.agency`, MOCK_PASSWORD));
  const tree = (screenShown: boolean) => (
    <QueryClientProvider client={cache}>
      <ToastProvider>
        <SidebarForSession />
        {screenShown && <ClientOverviewScreen />}
      </ToastProvider>
    </QueryClientProvider>
  );
  const view = render(tree(true));
  const leaveTo = (pathname: string) => {
    nav.pathname = pathname;
    view.rerender(tree(false));
  };
  return { cache, leaveTo };
}

const row = (id: string) => store.db.clients.find((c) => c.id === id)!;
const user = (id: string) => store.db.users.find((u) => u.id === id)!;
const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const button = (name: string) => screen.getByRole("button", { name });
const stat = (name: string) => screen.getByRole("group", { name }).textContent;
const inDialog = (name: string) => within(screen.getByRole("alertdialog")).getByRole("button", { name });
const dialogGone = () => waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
const badge = (name: RegExp) => screen.getByRole("link", { name }).textContent;

/** Counted again from the raw rows, without the selectors the API uses. */
function recount(ids: string[]) {
  const { db } = store;
  const mine = <T extends { client_id: string }>(rows: T[], at: (r: T) => string) =>
    rows.filter((r) => ids.includes(r.client_id) && new Date(Date.parse(at(r)) - 5 * 3_600_000).toISOString().startsWith(MONTH));
  const handled = mine(db.tickets, (t) => t.created_at).filter((t) => t.status !== "new");
  return {
    pending: db.approvals.filter((a) => ids.includes(a.client_id) && a.status === "pending").length,
    blocked: mine(db.events, (e) => e.created_at).filter((e) => e.outcome === "blocked").length,
    cost: mine(db.runs, (r) => r.started_at).reduce((n, r) => n + r.model_cents + r.guardrail_cents + r.tool_cents, 0),
    budget: db.policies.filter((p) => ids.includes(p.client_id)).reduce((n, p) => n + p.settings.monthly_budget_cents, 0),
    handled: handled.length,
    human: handled.filter((t) => ["draft_ready", "escalated"].includes(t.status)).length,
    records: db.events.filter((e) => ids.includes(e.client_id)).length,
  };
}

describe("per-client totals", () => {
  it.each([ACME, NORTHSTAR, FIELD])("%s shows only its own rows", async (id) => {
    await show(id);
    await title(row(id).name);
    const own = recount([id]);
    expect(stat("Pending approvals")).toContain(`approvals${own.pending}${own.pending ? "Needs attention" : "Nothing waiting"}`);
    expect(stat("Blocked by policy")).toContain(`policy${own.blocked}${own.blocked ? "Guarded" : "Nothing"}`);
    expect(stat("Cost this month")).toContain(formatMoney(own.cost));
    expect(stat("Cost this month")).toContain(`of ${formatMoney(own.budget, { hideZeroCents: true })} monthly budget`);
    expect(stat("Tickets handled")).toContain(`handled${own.handled}`);
    expect((await screen.findByText(/^Log verified/)).textContent).toBe(`Log verified • ${own.records} records`);
    // Header row plus one row per item that needs a person.
    expect(screen.getAllByRole("row")).toHaveLength(1 + own.pending + own.human);
    expect(screen.queryAllByRole("link", { name: /^Review (Refund|Reply)/ })).toHaveLength(own.pending);
  });

  it("sidebar badges count the client here, and the agency again after leaving", async () => {
    const { leaveTo } = await show(ACME);
    await title("Acme Goods");
    const own = recount([ACME]);
    const all = recount([ACME, NORTHSTAR, FIELD]);
    expect(all.pending).not.toBe(own.pending);
    expect(badge(/^Approvals/)).toBe(`Approvals${own.pending} waiting for approval at Acme Goods`);
    expect(badge(/^Support Inbox/)).toBe(`Support Inbox${own.human} need a person at Acme Goods`);

    leaveTo("/clients");
    await waitFor(() => expect(badge(/^Approvals/)).toBe(`Approvals${all.pending} waiting for approval`));
    expect(badge(/^Support Inbox/)).toBe(`Support Inbox${all.human} need a person`);
  });

  it("shows no badge, rather than the agency's, while the client is unknown", async () => {
    await show("cl_nobody");
    await title("Client not found");
    expect(badge(/^Approvals/)).toBe("Approvals");
  });
});

describe("stop and resume", () => {
  it("stops after a confirm, cancels approvals without denying them, then resumes after a confirm", async () => {
    const { leaveTo } = await show(ACME);
    await title("Acme Goods");
    const { pending } = recount([ACME]);

    await userEvent.click(button("Stop agent"));
    expect(screen.getByRole("alertdialog", { name: "Stop agent for Acme Goods?" }).textContent).toContain(`${pending} waiting approvals will be cancelled, not denied.`);
    expect(sent).toEqual([]);
    await userEvent.click(inDialog("Stop agent"));
    await dialogGone();

    expect((await screen.findByRole("heading", { name: "Agent stopped" })).parentElement!.textContent).toContain("Stopped by Alex Morgan, 10:24 AM.");
    expect(screen.getByText(`Agent stopped for Acme Goods. ${pending} waiting approvals cancelled.`)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Stop agent" })).toBeNull();
    expect(stat("Pending approvals")).toContain("Nothing waiting");
    expect(screen.queryAllByRole("link", { name: /^Review (Refund|Reply)/ })).toHaveLength(0);
    const statuses = store.db.approvals.filter((a) => a.client_id === ACME && a.decided_at === row(ACME).stopped_at).map((a) => a.status);
    expect(statuses).toEqual(Array(pending).fill("cancelled"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("region", { name: "Agent controls" })));

    await userEvent.click(button("Resume agent"));
    expect(screen.getByRole("alertdialog").textContent).toContain("Cancelled approvals and stopped runs do not come back.");
    expect(row(ACME).stopped_at).not.toBeNull();
    await userEvent.click(inDialog("Resume agent"));
    await dialogGone();
    await waitFor(() => expect(button("Stop agent")).toBeDefined());
    expect(screen.queryByRole("heading", { name: "Agent stopped" })).toBeNull();
    expect(stat("Pending approvals")).toContain("Nothing waiting");
    expect(sent.map((s) => s.url)).toEqual([`${ACME}/stop`, `${ACME}/resume`]);

    leaveTo("/clients");
    await waitFor(() => expect(badge(/^Approvals/)).toContain(`${recount([ACME, NORTHSTAR, FIELD]).pending} waiting for approval`));
  });

  it("does nothing when cancelled", async () => {
    await show(ACME);
    await title("Acme Goods");
    await userEvent.click(button("Stop agent"));
    await userEvent.click(inDialog("Cancel"));
    await dialogGone();
    expect(sent).toEqual([]);
    expect(row(ACME).stopped_at).toBeNull();
  });

  it("keeps the dialog open with an error when Stop agent fails, and a retry works", async () => {
    await show(ACME);
    await title("Acme Goods");
    server.use(http.post(`${API}/stop`, () => HttpResponse.json({ code: "unavailable", message: "Down." }, { status: 503 }), { once: true }));
    await userEvent.click(button("Stop agent"));
    await userEvent.click(inDialog("Stop agent"));
    expect((await within(screen.getByRole("alertdialog")).findByRole("alert")).textContent).toBe("Something went wrong. Try again.");
    expect(screen.queryByText("Agent stopped")).toBeNull();
    expect(screen.queryByText(/^Agent stopped for/)).toBeNull();
    expect(row(ACME).stopped_at).toBeNull();

    await userEvent.click(inDialog("Stop agent"));
    await dialogGone();
    expect(await screen.findByRole("heading", { name: "Agent stopped" })).toBeDefined();
  });

  it("refreshes when someone else already resumed the agent", async () => {
    store.stopAgent(user("usr_maya"), ACME);
    await show(ACME);
    await title("Acme Goods");
    store.resumeAgent(user("usr_maya"), ACME);
    await userEvent.click(button("Resume agent"));
    await userEvent.click(inDialog("Resume agent"));
    expect(await screen.findByText("The agent for Acme Goods was already resumed.")).toBeDefined();
    await waitFor(() => expect(button("Stop agent")).toBeDefined());
  });
});

describe("mode switch", () => {
  const pressed = () => within(screen.getByRole("group", { name: "Mode" })).getByRole("button", { pressed: true }).textContent;

  it("knows which modes are looser", () => {
    expect(isLooser("auto", "auto_with_approval")).toBe(true);
    expect(isLooser("auto_with_approval", "suggest_only")).toBe(true);
    expect(isLooser("auto", "auto")).toBe(false);
    expect(isLooser("suggest_only", "auto")).toBe(false);
  });

  it("applies a stricter mode with one click", async () => {
    await show(ACME);
    await title("Acme Goods");
    await userEvent.click(button("Suggest only"));
    await waitFor(() => expect(pressed()).toBe("Suggest only"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(sent).toEqual([{ url: `${ACME}/mode`, body: { mode: "suggest_only" } }]);
    expect(row(ACME).mode).toBe("suggest_only");
  });

  it("asks before a looser mode, then sends confirm: true", async () => {
    await show(ACME);
    await title("Acme Goods");
    await userEvent.click(button("Auto"));
    expect(screen.getByRole("alertdialog", { name: "Switch Acme Goods to Auto?" })).toBeDefined();
    expect(sent).toEqual([]);
    await userEvent.click(inDialog("Switch to Auto"));
    await dialogGone();
    await waitFor(() => expect(pressed()).toBe("Auto"));
    expect(sent).toEqual([{ url: `${ACME}/mode`, body: { mode: "auto", confirm: true } }]);
  });

  it("opens the confirm step on 409 confirmation_required, when the mode was changed elsewhere", async () => {
    row(ACME).mode = "auto";
    await show(ACME);
    await title("Acme Goods");
    store.setMode(user("usr_maya"), ACME, "suggest_only", false);

    await userEvent.click(button("Auto with approval")); // Stricter than what this page shows, looser than the real mode.
    const dialog = await screen.findByRole("alertdialog", { name: "Switch Acme Goods to Auto with approval?" });
    expect(dialog.textContent).toContain("Someone changed the mode after you opened this page.");
    expect(row(ACME).mode).toBe("suggest_only");
    await userEvent.click(inDialog("Switch to Auto with approval"));
    await dialogGone();
    await waitFor(() => expect(pressed()).toBe("Auto with approval"));
    expect(sent.map((s) => s.body)).toEqual([{ mode: "auto_with_approval" }, { mode: "auto_with_approval", confirm: true }]);
  });

  it("says so when a one-click change fails, and keeps the old mode", async () => {
    await show(ACME);
    await title("Acme Goods");
    server.use(http.put(`${API}/mode`, () => HttpResponse.json({ code: "unavailable", message: "Down." }, { status: 503 })));
    await userEvent.click(button("Suggest only"));
    expect(await screen.findByText("Could not change the mode. Try again.")).toBeDefined();
    expect(pressed()).toBe("Auto with approval");
  });
});

describe("roles", () => {
  const noControls = () => {
    for (const name of ["Stop agent", "Resume agent", "Auto"]) expect(screen.queryByRole("button", { name })).toBeNull();
  };

  it("gives an assigned approver a read-only page, also when stopped", async () => {
    const { cache } = await show(ACME, "daniel");
    await title("Acme Goods");
    noControls();
    expect(screen.getByText("Auto with approval")).toBeDefined();
    expect(screen.queryByRole("link", { name: "All clients" })).toBeNull();
    store.stopAgent(user("usr_alex"), ACME);
    await cache.invalidateQueries();
    expect(await screen.findByText(/No new actions until an admin resumes it/)).toBeDefined();
    noControls();
  });

  it("gives an unassigned approver the same answer as for a client that does not exist", async () => {
    await show(FIELD, "daniel");
    await title("Client not found");
    const unassigned = document.body.textContent;
    expect(unassigned).not.toContain("Field & Form");
    cleanup();
    await show("cl_nobody", "daniel");
    await title("Client not found");
    expect(document.body.textContent).toBe(unassigned);
  });

  it("hides the controls after a 403, when the role was changed meanwhile", async () => {
    await show(ACME);
    await title("Acme Goods");
    Object.assign(user("usr_alex"), { role: "approver", client_ids: [ACME] });
    await userEvent.click(button("Stop agent"));
    await userEvent.click(inDialog("Stop agent"));
    expect(await screen.findByText("You do not have permission to do this.")).toBeDefined();
    await dialogGone();
    await waitFor(noControls);
    expect(row(ACME).stopped_at).toBeNull();
  });
});

describe("states and text", () => {
  it("shows a skeleton, then an error with a retry that works", async () => {
    server.use(http.get(`${API}/overview`, () => HttpResponse.json({ code: "bad", message: "No." }, { status: 400 })));
    await show(ACME);
    expect(screen.getByText("Loading client overview")).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load this client.");
    expect(screen.queryByText("Loading client overview")).toBeNull();
    server.resetHandlers();
    await userEvent.click(button("Try again"));
    await title("Acme Goods");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows empty states for a new client", async () => {
    const id = store.createClient(user("usr_alex"), "New Store", 20_000);
    await show(id);
    await title("New Store");
    for (const text of ["Nothing needs your attention", "No activity yet", "No runs yet", "No tickets yet", "No store connected"]) expect(screen.getByText(text)).toBeDefined();
  });

  it("shows the last run and the newest events, with amounts from the arguments", async () => {
    await show(ACME);
    await title("Acme Goods");
    const newest = store.db.runs.filter((r) => r.client_id === ACME).sort((a, b) => b.started_at.localeCompare(a.started_at))[0]!;
    await waitFor(() => expect(stat("Last run")).toContain(newest.number));
    const activity = within(screen.getByRole("region", { name: "Recent agent activity" }));
    expect(activity.getAllByRole("listitem")).toHaveLength(5);
    expect(activity.getByText("Refund for ORD-4804 is above the approval threshold • $124.00")).toBeDefined();
  });

  it("shows a tool call whose approval is waiting as waiting, never as completed", async () => {
    const { cache } = await show(ACME);
    await title("Acme Goods");
    const line = (text: string) => screen.getAllByText(text).at(0)!.closest("li")!.textContent;
    // The log itself says "completed": the call was made. What it asked for has not happened.
    expect(store.db.events.find((e) => e.run_id === "run_7413" && e.tool === "issue_refund" && e.kind === "tool_call")!.outcome).toBe("completed");
    expect(line("Called issue_refund • $124.00")).toContain("RUN-7413 • Waiting for approval");
    expect(line("Called issue_refund • $124.00")).not.toContain("Completed");

    store.decide(user("usr_maya"), store.db.approvals.find((a) => a.id === "apr_905")!, "deny");
    await cache.invalidateQueries();
    await waitFor(() => expect(line("Called issue_refund • $124.00")).toContain("RUN-7413 • Denied"));
    expect(line("Refund for ORD-4804 is above the approval threshold • $124.00")).toContain("Sent for approval");
  });

  it("opens the request that was clicked", async () => {
    await show(ACME);
    await title("Acme Goods");
    expect(screen.getByRole("link", { name: "Review Refund for James Lee, ORD-4804" }).getAttribute("href")).toBe("/approvals?client_id=cl_acme&approval_id=apr_905");
  });

  it("renders untrusted text as text, and shows no email address", async () => {
    const event = store.db.events.filter((e) => e.client_id === ACME).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]!;
    event.summary = "<img src=x onerror=alert(1)>";
    await show(ACME);
    await title("Acme Goods");
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeDefined();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("region", { name: "Recent agent activity" }).textContent).not.toContain("@");
    expect(document.body.textContent).not.toMatch(/kill switch|immutable|daily spend/i);
  });

  it("shows only the time for today, in the agency's time zone", () => {
    const at = new Date("2026-12-28T15:24:30Z");
    expect(formatWhen("2026-12-28T15:22:00Z", "America/New_York", at)).toBe("10:22 AM");
    expect(formatWhen("2026-12-28T04:30:00Z", "America/New_York", at)).toBe("Dec 27, 11:30 PM");
  });
});
