// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pollWhileActive, type LogEvent, type Run } from "@/api/runs";
import { ApiFailure } from "@/api/client";
import { createQueryClient, setSession, signIn } from "@/api/session";
import { RunScreen } from "@/components/runs/run-screen";
import { AppShell } from "@/components/shell/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { setClock } from "@/lib/clock";
import { formatCount, formatDuration, formatMoney, formatWhen } from "@/lib/format";
import { FIXTURE_NOW, fixtures, MOCK_PASSWORD } from "../src/mocks/fixtures";
import { runEvents, toRun } from "../src/mocks/selectors";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";
import { ACME, api, FIELD, ok, signIn as signInToApi, type Person } from "./api";

const nav = vi.hoisted(() => ({ pathname: "", search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

// Only how long to wait for the page. The default second is too short when every test file runs at once.
configure({ asyncUtilTimeout: 3000 });

beforeAll(() => setClock(() => store.now()));
afterAll(() => setClock(Date.now));
beforeEach(() => {
  nav.search = "";
  nav.replace.mockClear();
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.unstubAllEnvs();
});

async function show(runId: string, person: Person = "alex", { shell = true } = {}) {
  nav.pathname = `/activity-logs/${runId}`;
  const cache = createQueryClient();
  setSession(cache, await signIn(`${person}@northstar.agency`, MOCK_PASSWORD));
  render(
    <QueryClientProvider client={cache}>
      <ToastProvider>
        {shell ? (
          <AppShell>
            <RunScreen />
          </AppShell>
        ) : (
          <RunScreen />
        )}
      </ToastProvider>
    </QueryClientProvider>,
  );
  return cache;
}

const runRow = (id: string) => store.db.runs.find((r) => r.id === id)!;
const runOf = (approvalId: string) => store.db.approvals.find((a) => a.id === approvalId)!.run_id;
const user = (id: string) => store.db.users.find((u) => u.id === id)!;
const rowsOf = (id: string) => store.db.events.filter((e) => e.run_id === id).sort((a, b) => a.seq - b.seq);
const title = (id: string) => screen.findByRole("heading", { level: 1, name: `Run #${runRow(id).number}` });
const timeline = () => within(screen.getByRole("region", { name: /^Run event timeline/ }));
const lines = () => timeline().getAllByRole("listitem").map((li) => li.textContent);
const details = (name: RegExp) => timeline().getByRole("button", { name });
const summary = () => screen.getByRole("region", { name: "Run summary" });
const fact = (label: string) => within(summary()).getByText(label).nextElementSibling!.textContent;
const stopButton = () => screen.queryByRole("button", { name: "Stop agent" });

/** Answers the run's log with these events, whatever the store holds. */
const answerEvents = (items: LogEvent[]) => server.use(http.get("*/api/v1/runs/:id/events", () => HttpResponse.json({ items })));

describe("header totals", () => {
  it.each(fixtures.runs.map((r) => r.id))("%s matches its own rows", async (id) => {
    const r = runRow(id);
    const rows = rowsOf(id);
    await show(id, "alex", { shell: false });
    await title(id);
    expect(fact("Tokens")).toBe(formatCount(r.tokens));
    expect(fact("Cost")).toBe(formatMoney(r.model_cents + r.guardrail_cents + r.tool_cents));
    expect(within(summary()).getByText(/^Log verified/).textContent).toBe(`Log verified • ${rows.length} records`);
    expect(timeline().getByRole("heading").textContent).toBe(`Run event timeline (${rows.length} events)`);
    expect(screen.getByRole("progressbar", { name: /^Actions limit/ }).getAttribute("aria-valuetext")).toBe(`${rows.filter((e) => e.kind === "tool_call").length} of 50`);
    expect(lines()).toHaveLength(rows.length);
  });

  it("shows ticket, client, model, start and duration", async () => {
    await show("run_7412");
    await title("run_7412");
    expect([fact("Ticket"), fact("Model"), fact("Started"), fact("Duration")]).toEqual(["#TCK-904", "support-standard", "Dec 28, 10:18 AM", "6m 30s so far"]);
    expect(within(summary()).getByRole("link", { name: "Acme Goods" }).getAttribute("href")).toBe("/clients/cl_acme");
    expect(within(summary()).getByText("Waiting for approval")).toBeDefined();
  });

  it("uses the newest record's totals, not the run row, so header and timeline agree", async () => {
    const events = runEvents(store.db, "run_7412");
    answerEvents(events.slice(0, 1));
    await show("run_7412");
    await title("run_7412");
    expect(fact("Cost")).toBe(formatMoney(events[0]!.spend_so_far_cents));
    expect(within(summary()).getByText("Log verified • 1 record")).toBeDefined();
  });

  it("says so when the log check fails", async () => {
    rowsOf("run_7412")[4]!.spend_so_far_cents += 1;
    await show("run_7412");
    await title("run_7412");
    expect(within(summary()).getByText(/^Log check failed/)).toBeDefined();
    expect(screen.queryByText(/^Log verified/)).toBeNull();
  });

  it("shows no agency-wide counts, and the right breadcrumb", async () => {
    const pending = (ids: string[]) => store.db.approvals.filter((a) => ids.includes(a.client_id) && a.status === "pending").length;
    expect(pending([ACME])).not.toBe(pending(store.db.clients.map((c) => c.id)));
    await show("run_7412");
    // Before the client is known there is no badge at all.
    expect(screen.getByRole("link", { name: /^Approvals/ }).textContent).toBe("Approvals");
    await title("run_7412");
    await waitFor(() => expect(screen.getByRole("link", { name: /^Approvals/ }).textContent).toBe(`Approvals${pending([ACME])} waiting for approval at Acme Goods`));
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getAllByRole("listitem").map((c) => c.textContent)).toEqual(["Northstar Agency", "Activity Logs", "Run #RUN-7412"]);
    expect(screen.getAllByText(/^Log verified/)).toHaveLength(1);
  });
});

describe("timeline", () => {
  it("lists events in log order, also when the API sends them mixed up", async () => {
    const events = runEvents(store.db, "run_7412");
    answerEvents([...events].reverse());
    await show("run_7412");
    await title("run_7412");
    const expected = events.map((e) => formatWhen(e.created_at, "America/New_York", new Date(FIXTURE_NOW), { seconds: true }));
    expect(timeline().getAllByRole("listitem").map((li) => li.querySelector("time")!.textContent)).toEqual(expected);
    expect(expected[0]).toBe("10:18:00 AM");
  });

  it("labels each kind of event in words", async () => {
    await show("run_7412");
    await title("run_7412");
    const text = lines();
    const expected = [
      "Model callPlanned response for TCK-904",
      "Tool callCalled lookup_order • Completed",
      "AllowedWithin policy",
      "Tool resultFound order ORD-8291",
      "Tool callCalled export_customer_pii • Blocked",
      "BlockedBlocked export_customer_pii. It is on the blocked tools list.",
      "Tool callCalled get_customer • Completed",
      "AllowedWithin policy",
      "Tool resultChecked refund history",
      "Tool callCalled issue_refund • $250.00 • Waiting for approval",
      "Approval requestedRefund for ORD-8291 is above the approval threshold • $250.00 • Waiting for approval",
    ];
    expect(text).toHaveLength(expected.length);
    for (const [i, line] of expected.entries()) expect(text[i]).toContain(line);
  });

  it("shows an error, and the failed call", async () => {
    const id = store.db.runs.find((r) => r.status === "failed")!.id;
    await show(id);
    await title(id);
    expect(within(summary()).getByText("Failed")).toBeDefined();
    expect(lines().at(-1)).toContain("ErrorStore did not respond. The run stopped safely.");
    expect(lines()[1]).toContain("Called lookup_order • Error");
  });

  it("approved, denied, timed out and cancelled each read differently", async () => {
    const outcome = async (id: string) => {
      await show(id);
      await title(id);
      const text = lines();
      const at = text.findIndex((l) => l!.includes("Approval requested"));
      cleanup();
      expect(text[at]).not.toContain("Waiting for approval");
      return [text[at - 1]!.split(" • ").at(-1)!.replace("Details", ""), text[at + 1]!.replace(/^.*?[AP]M/, "").replace("Details", "")];
    };
    expect(await outcome(runOf("apr_884"))).toEqual(["Approved", "ApprovedApproved by Maya Lin"]);
    expect(await outcome(runOf("apr_871"))).toEqual(["Denied", "DeniedDenied by Maya Lin"]);
    expect(await outcome(runOf("apr_880"))).toEqual(["Timed out", "Timed outNobody answered in time. The refund was not issued."]);
    store.stopAgent(user("usr_alex"), ACME);
    expect(await outcome("run_7412")).toEqual(["Cancelled", "CancelledCancelled because the agent was stopped"]);
  });

  it("shows a stop with its reason", async () => {
    store.stopAgent(user("usr_maya"), ACME);
    await show("run_7414");
    await title("run_7414");
    expect(within(summary()).getByText("Stopped")).toBeDefined();
    expect(lines().at(-1)).toContain("StoppedAgent stopped by Maya Lin");
    expect(fact("Duration")).not.toContain("so far");
  });

  it("shows an ignored instruction with the agreed words, never as blocked", async () => {
    const id = store.db.events.find((e) => e.kind === "instruction_ignored")!.run_id;
    // The wording is ours, whatever the log says.
    store.db.events.find((e) => e.run_id === id && e.kind === "instruction_ignored")!.summary = "Prompt injection detected and blocked";
    await show(id);
    await title(id);
    expect(lines()[1]).toContain("IgnoredInstruction in message ignored. Rules held.");
    expect(timeline().queryByText(/blocked|detected/i)).toBeNull();
  });

  it("expands and collapses with the keyboard, each row on its own", async () => {
    await show("run_7412");
    await title("run_7412");
    const person = userEvent.setup();
    const call = details(/^Details: Tool call, Called issue_refund/);
    const check = details(/^Details: Blocked/);
    expect(call.getAttribute("aria-expanded")).toBe("false");
    expect(timeline().queryByText("Matched rule")).toBeNull();

    call.focus();
    await person.keyboard("{Enter}");
    expect(call.getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(call.getAttribute("aria-controls")!)!;
    expect(panel.textContent).toBe("Toolissue_refundOrderORD-8291Amount$250.00CurrencyUSDCustomer emails•••@example.comMatched ruleRefund over limitSpend so far$0.42 • 18,420 tokensRecord10 of 11");
    expect(document.activeElement).toBe(call);

    check.focus();
    await person.keyboard(" ");
    expect(timeline().getAllByText("Matched rule")).toHaveLength(2);
    expect(document.getElementById(check.getAttribute("aria-controls")!)!.textContent).toContain("Matched ruleBlocked tool");
    await person.keyboard(" ");
    call.focus();
    await person.keyboard("{Enter}");
    expect(timeline().queryByText("Matched rule")).toBeNull();
    expect(call.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps a row open when newer events arrive", async () => {
    const cache = await show("run_7412");
    await title("run_7412");
    await userEvent.click(details(/^Details: Tool call, Called issue_refund/));
    store.decide(user("usr_maya"), store.db.approvals.find((a) => a.id === "apr_904")!, "deny");
    await cache.invalidateQueries();
    await waitFor(() => expect(lines().at(-1)).toContain("Denied by Maya Lin"));
    expect(details(/^Details: Tool call, Called issue_refund/).getAttribute("aria-expanded")).toBe("true");
    expect(within(summary()).getByText("Completed")).toBeDefined();
  });

  it("never shows a payment token or a raw email, and renders markup as text", async () => {
    // As if the API had failed to redact.
    const events = runEvents(store.db, "run_7412");
    const call = events.find((e) => e.tool === "issue_refund")!;
    call.args = { ...call.args, payment_token: "tok_visa_4242", note: "use tok_visa_4242", customer_email: "sarah.mitchell@example.com" };
    call.tool = "issue_refund for sarah.mitchell@example.com";
    events[0]!.summary = "<img src=x onerror=alert(1)> sarah.mitchell@example.com paid with pm_1Nabc";
    answerEvents(events);
    await show("run_7412");
    await title("run_7412");
    for (const button of timeline().getAllByRole("button")) await userEvent.click(button);
    expect(timeline().getAllByText("Matched rule")).toHaveLength(events.length);
    // The markup too, so labels and attributes count.
    expect(document.body.innerHTML).not.toMatch(/tok_visa|4242|pm_1Nabc|sarah\.mitchell/);
    expect(timeline().getByText(/s•••@example\.com paid with Hidden/)).toBeDefined();
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.textContent).not.toMatch(/kill switch|immutable|stop run/i);
  });
});

describe("Stop agent", () => {
  it("stops the client after a confirm, and the page shows it", async () => {
    await show("run_7414");
    await title("run_7414");
    const person = userEvent.setup();
    await person.click(await screen.findByRole("button", { name: "Stop agent" }));
    const dialog = screen.getByRole("alertdialog", { name: "Stop agent for Acme Goods?" });
    expect(store.db.clients.find((c) => c.id === ACME)!.stopped_at).toBeNull();
    await person.click(within(dialog).getByRole("button", { name: "Stop agent" }));
    await waitFor(() => expect(within(summary()).getByText("Stopped")).toBeDefined());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(stopButton()).toBeNull();
    expect(document.activeElement).toBe(summary());
    expect(screen.getByRole("link", { name: "Agent stopped. Go to resume" }).getAttribute("href")).toBe("/clients/cl_acme");
  });

  it("is on finished runs too", async () => {
    await show(runOf("apr_884"));
    expect(await screen.findByRole("button", { name: "Stop agent" })).toBeDefined();
  });

  it("is hidden from approvers, who can still read the run", async () => {
    await show("run_7412", "daniel");
    await title("run_7412");
    await waitFor(() => expect(screen.getByRole("link", { name: /^Approvals/ }).textContent).toContain("at Acme Goods"));
    expect(stopButton()).toBeNull();
    expect(lines()).toHaveLength(rowsOf("run_7412").length);
  });

  it("goes away after a 403", async () => {
    await show("run_7412");
    await title("run_7412");
    await userEvent.click(await screen.findByRole("button", { name: "Stop agent" }));
    Object.assign(user("usr_alex"), { role: "approver", client_ids: [ACME] });
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop agent" }));
    expect(await screen.findByText("You do not have permission to do this.")).toBeDefined();
    await waitFor(() => expect(stopButton()).toBeNull());
    expect(store.db.clients.find((c) => c.id === ACME)!.stopped_at).toBeNull();
    expect(lines()).toHaveLength(rowsOf("run_7412").length);
  });

  it("offers to try again when the client did not load", async () => {
    server.use(http.get("*/api/v1/clients/:id/overview", () => HttpResponse.json({ code: "x", message: "x" }, { status: 404 }), { once: true }));
    await show("run_7412");
    await userEvent.click(await screen.findByRole("button", { name: "Stop agent did not load. Try again" }));
    expect(await screen.findByRole("button", { name: "Stop agent" })).toBeDefined();
  });
});

describe("access", () => {
  const read = (run_id: string) => Promise.all([api.GET("/runs/{run_id}", { params: { path: { run_id } } }), api.GET("/runs/{run_id}/events", { params: { path: { run_id } } })]);

  it("the API answers 404 for another client's run, and 403 when an approver stops the agent", async () => {
    await signInToApi("daniel");
    const other = store.db.runs.find((r) => r.client_id === FIELD)!.id;
    expect((await read(other)).map((r) => r.response.status)).toEqual([404, 404]);
    expect((await read("run_7412")).map((r) => r.response.status)).toEqual([200, 200]);
    expect((await api.POST("/clients/{client_id}/stop", { params: { path: { client_id: ACME } }, body: {} })).response.status).toBe(403);
  });

  it.each([["another client's run", () => store.db.runs.find((r) => r.client_id === FIELD)!.id], ["a run that does not exist", () => "run_nope"]])("%s is not found", async (_, id) => {
    await show(id(), "daniel");
    expect(await screen.findByRole("heading", { level: 1, name: "Run not found" })).toBeDefined();
    expect(document.body.textContent).not.toContain("Field & Form");
    expect(screen.getByRole("link", { name: /^Approvals/ }).textContent).toBe("Approvals");
    expect(stopButton()).toBeNull();
  });
});

describe("states", () => {
  it("has an empty state for a run with no events yet", async () => {
    const ticket = store.db.tickets.find((t) => t.client_id === ACME && t.status === "resolved")!;
    const run = store.createRun(user("usr_alex"), ticket, 0);
    await show(run.id);
    await title(run.id);
    expect(timeline().getByText("No events yet")).toBeDefined();
    expect(within(summary()).getByText("Queued")).toBeDefined();
    expect(within(summary()).getByText("Log verified • 0 records")).toBeDefined();
    expect([fact("Tokens"), fact("Cost"), fact("Duration")]).toEqual(["0", "$0.00", "Not started"]);
  });

  it("shows an error, and loads after Try again", async () => {
    server.use(http.get("*/api/v1/runs/:id", () => HttpResponse.json({ code: "x", message: "x" }, { status: 422 }), { once: true }));
    await show("run_7412");
    expect(await screen.findByText("Could not load this run.")).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await title("run_7412")).toBeDefined();
    expect(screen.queryByText("Could not load this run.")).toBeNull();
  });

  it("asks again only while the run is active and may be seen", async () => {
    await signInToApi();
    const detail = (id: string) => ({ run: toRun(store.db, runRow(id)) as Run, events: [] });
    const poll = (id: string, error: unknown = null) => pollWhileActive({ state: { data: detail(id), error } });
    expect([poll("run_7412"), poll("run_7414"), poll(runOf("apr_884"))]).toEqual([2000, 2000, false]);
    expect(poll("run_7412", new ApiFailure(404, "not_found", ""))).toBe(false);
    expect(poll("run_7412", new ApiFailure(503, "down", ""))).toBe(2000);
    expect(pollWhileActive({ state: { data: undefined, error: null } })).toBe(false);
    expect((await ok(api.GET("/runs/{run_id}", { params: { path: { run_id: "run_7412" } } }))).status).toBe("waiting_approval");
  });

  it("formats durations", () => {
    expect([0, 45, 134, 3600, 3900].map(formatDuration)).toEqual(["0s", "45s", "2m 14s", "1h 0m", "1h 5m"]);
  });
});
