// @vitest-environment jsdom
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createQueryClient, sessionQuery, setSession, signIn } from "@/api/session";
import { ApprovalScreen } from "@/components/approvals/approval-screen";
import { ApprovalsScreen } from "@/components/approvals/approvals-screen";
import { Sidebar } from "@/components/shell/sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { setClock } from "@/lib/clock";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";
import { ACME, FIELD, NORTHSTAR, type Person } from "./api";

const nav = vi.hoisted(() => ({ pathname: "", search: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: vi.fn(), push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeAll(() => setClock(() => store.now()));
afterAll(() => setClock(Date.now));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

function Shell() {
  const session = useQuery(sessionQuery).data;
  return session ? <Sidebar session={session} onSignOut={async () => undefined} /> : null;
}

async function show(url: string, person: Person = "alex") {
  const [pathname = "", search = ""] = url.split("?");
  Object.assign(nav, { pathname, search });
  const cache = createQueryClient();
  setSession(cache, await signIn(`${person}@northstar.agency`, MOCK_PASSWORD));
  render(
    <QueryClientProvider client={cache}>
      <ToastProvider>
        <Shell />
        {pathname === "/approvals" ? <ApprovalsScreen /> : <ApprovalScreen />}
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { cache };
}

const approval = (id: string) => store.db.approvals.find((a) => a.id === id)!;
const user = (id: string) => store.db.users.find((u) => u.id === id)!;
/** Counted from the raw rows, without the selectors the API uses. */
const pending = (...ids: string[]) => store.db.approvals.filter((a) => ids.includes(a.client_id) && a.status === "pending").length;
const customerOf = (id: string) => {
  const ticket = store.db.tickets.find((t) => t.id === approval(id).ticket_id)!;
  return store.db.customers.find((c) => c.id === ticket.customer_id)!.name;
};
/** The result box, not the line in the run's log that says the same. */
const outcome = (title: string | RegExp) => screen.findByText(title, { selector: "[role=status] p" });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const click = async (name: string | RegExp) => userEvent.click(await button(name));
const noButtons = () => {
  for (const name of ["Approve", "Deny", "Confirm approve"]) expect(screen.queryByRole("button", { name })).toBeNull();
};
const bodyRows = async () => within(await screen.findByRole("table")).getAllByRole("row").slice(1);
const queue = async () => within(await screen.findByRole("list", { name: "Requests" })).getAllByRole("button");
const approve = async () => {
  await click("Approve");
  await click("Confirm approve");
};
const answer = (status: number, code: string) => http.post("*/api/v1/approvals/:id/decision", () => HttpResponse.json({ code, message: "No." }, { status }));

describe("all clients", () => {
  it("lists every waiting request, longest waiting first, and counts them from the rows", async () => {
    await show("/approvals");
    const all = pending(ACME, NORTHSTAR, FIELD);
    const rows = await bodyRows();
    expect(rows).toHaveLength(all);
    const expected = store.db.approvals.filter((a) => a.status === "pending").sort((a, b) => a.requested_at.localeCompare(b.requested_at));
    rows.forEach((row, i) => expect(row.textContent).toContain(customerOf(expected[i]!.id)));
    expect(await screen.findByText(`${all} actions waiting for human review across your client stores.`)).toBeDefined();
    expect(screen.getByRole("tab", { name: `Waiting (${all})` })).toBeDefined();
    expect((await screen.findByRole("link", { name: /^Approvals/ })).textContent).toBe(`Approvals${all} waiting for approval`);
  });

  it("shows decided and timed out requests in their own tabs, with no way to select them", async () => {
    await show("/approvals");
    await bodyRows();
    await userEvent.click(screen.getByRole("tab", { name: "Decided" }));
    await waitFor(async () => expect(await bodyRows()).toHaveLength(store.db.approvals.filter((a) => ["approved", "denied", "cancelled"].includes(a.status)).length));
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Timed out" }));
    await waitFor(async () => expect((await bodyRows()).map((r) => r.textContent)).toEqual([expect.stringContaining("Ivy Walsh")]));
  });

  it("filters by type and by search, and says when nothing matches", async () => {
    await show("/approvals");
    await bodyRows();
    await userEvent.type(screen.getByRole("searchbox"), "ORD-8291");
    await waitFor(async () => expect(await bodyRows()).toHaveLength(1));
    await userEvent.clear(screen.getByRole("searchbox"));
    await userEvent.type(screen.getByRole("searchbox"), "nobody");
    expect(await screen.findByText("No requests match")).toBeDefined();
    await userEvent.clear(screen.getByRole("searchbox"));
    await click("Type: All types");
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Reply" }));
    await waitFor(async () => expect(await bodyRows()).toHaveLength(store.db.approvals.filter((a) => a.status === "pending" && a.type === "reply").length));
  });

  it("loads more than one page", async () => {
    const [row] = store.db.approvals.filter((a) => a.id === "apr_904");
    for (let i = 0; i < 60; i++) store.db.approvals.push({ ...row!, id: `apr_x${i}` });
    await show("/approvals");
    expect(await bodyRows()).toHaveLength(50);
    await click("Load more");
    await waitFor(async () => expect(await bodyRows()).toHaveLength(pending(ACME, NORTHSTAR)));
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("denies the selected requests after a confirm, and reports the ones it skipped", async () => {
    await show("/approvals");
    await bodyRows();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Refund for Sarah Mitchell, ORD-8291" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Refund for James Lee, ORD-4804" }));
    expect(screen.queryByRole("button", { name: /approve/i })).toBeNull();
    await click("Deny selected (2)");
    expect(approval("apr_904").status).toBe("pending");
    store.decide(user("usr_maya"), approval("apr_905"), "approve");
    await userEvent.click(within(screen.getByRole("alertdialog", { name: "Deny 2 requests?" })).getByRole("button", { name: "Deny 2 requests" }));
    expect(await screen.findByText("1 request denied. 1 request no longer waiting, so not changed.")).toBeDefined();
    expect([approval("apr_904").status, approval("apr_905").status]).toEqual(["denied", "approved"]);
    await waitFor(async () => expect(await bodyRows()).toHaveLength(pending(ACME, NORTHSTAR)));
  });

  it("shows an approver only their clients", async () => {
    await show("/approvals", "sana");
    expect(await bodyRows()).toHaveLength(pending(ACME));
    expect(document.body.textContent).not.toContain("Northstar Home");
    expect(await screen.findByRole("tab", { name: `Waiting (${pending(ACME)})` })).toBeDefined();
  });

  it("has loading, error and empty states", async () => {
    server.use(http.get("*/api/v1/approvals", () => HttpResponse.json({ code: "bad", message: "No." }, { status: 400 })));
    await show("/approvals");
    expect(screen.getByText("Loading approvals")).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load approvals.");
    server.resetHandlers();
    await click("Try again");
    await bodyRows();
    cleanup();
    for (const a of store.db.approvals) if (a.status === "pending") a.status = "denied";
    await show("/approvals");
    expect(await screen.findByText("Nothing waiting")).toBeDefined();
    expect(screen.getByText("The agent is working within its rules.")).toBeDefined();
  });
});

describe("one client", () => {
  it.each([ACME, NORTHSTAR])("%s shows only its own requests and counts", async (id) => {
    await show(`/approvals?client_id=${id}`);
    const own = pending(id);
    const all = pending(ACME, NORTHSTAR, FIELD);
    expect(own).not.toBe(all);
    expect(await queue()).toHaveLength(own);
    const card = screen.getByRole("group", { name: "Needs approval" });
    const refunds = store.db.approvals.filter((a) => a.client_id === id && a.status === "pending" && a.type === "refund").length;
    await waitFor(() => expect(card.textContent).toBe(`Needs approval${own}${refunds} over $100 refund limit`));
    const blocked = store.db.events.filter((e) => e.client_id === id && e.outcome === "blocked").length;
    expect(screen.getByRole("group", { name: "Blocked by policy" }).textContent).toContain(`policy${blocked}`);
    const records = store.db.events.filter((e) => e.client_id === id).length;
    await waitFor(() => expect(screen.getByRole("group", { name: "Log integrity" }).textContent).toBe(`Log integrity${records} recordsTamper-evident log verified`));
    expect(screen.getByRole("tab", { name: `Waiting (${own})` })).toBeDefined();
    expect(screen.getByRole("link", { name: /^Approvals/ }).textContent).toContain(`${own} waiting for approval at`);
    expect(document.body.textContent).not.toContain(`${all} waiting`);
  });

  it("opens the request named in the link, and never one of another client", async () => {
    await show(`/approvals?client_id=${ACME}&approval_id=apr_905`);
    expect(await screen.findByRole("heading", { name: "Refund request • Order #ORD-4804" })).toBeDefined();
    cleanup();
    await show(`/approvals?client_id=${ACME}&approval_id=apr_901`);
    expect(await screen.findByText(/This request does not exist/)).toBeDefined();
    expect(document.body.textContent).not.toContain("Marcus Vance");
    noButtons();
  });

  it("keeps the open request when the list changes, so nobody approves the wrong one", async () => {
    const { cache } = await show(`/approvals?client_id=${ACME}`);
    const first = await screen.findByRole("heading", { name: /^Reply request/ });
    const before = first.textContent;
    store.decide(user("usr_maya"), approval("apr_900"), "deny");
    await cache.invalidateQueries();
    expect(await outcome("Denied by Maya Lin")).toBeDefined();
    expect(screen.getByRole("heading", { name: before! })).toBeDefined();
    expect(await queue()).toHaveLength(pending(ACME));
  });

  it("answers the same for an unassigned client as for one that does not exist", async () => {
    await show(`/approvals?client_id=${FIELD}`, "daniel");
    await screen.findByRole("heading", { level: 1, name: "Client not found" });
    const unassigned = document.body.textContent;
    cleanup();
    await show("/approvals?client_id=cl_nobody", "daniel");
    await screen.findByRole("heading", { level: 1, name: "Client not found" });
    expect(document.body.textContent).toBe(unassigned);
  });

  it("is empty for a client with no approvals, and offers Stop agent to admins only", async () => {
    await show(`/approvals?client_id=${FIELD}`);
    expect(await screen.findByRole("heading", { name: "Nothing waiting" })).toBeDefined();
    expect(await button("Stop agent")).toBeDefined();
    cleanup();
    await show(`/approvals?client_id=${ACME}`, "daniel");
    await queue();
    expect(screen.queryByRole("button", { name: "Stop agent" })).toBeNull();
  });

  it("shows the open request as cancelled after Stop agent", async () => {
    await show(`/approvals?client_id=${ACME}&approval_id=apr_904`);
    await click("Stop agent");
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop agent" }));
    expect(await outcome("Cancelled by Stop agent")).toBeDefined();
    noButtons();
    expect(approval("apr_904").status).toBe("cancelled");
  });
});

describe("one request", () => {
  const open = (id: string, person?: Person) => show(`/approvals/${id}`, person);

  it("shows ticket, order, amount, rule, spend and redacted arguments", async () => {
    const call = store.db.events.find((e) => e.run_id === approval("apr_904").run_id && e.kind === "tool_call" && e.tool === "issue_refund")!;
    call.args = { ...call.args, note: "tok_1SECRETvalue", customer_email: "sarah.m@example.com" };
    await open("apr_904");
    const run = store.db.runs.find((r) => r.id === approval("apr_904").run_id)!;
    const spend = `$${((run.model_cents + run.guardrail_cents + run.tool_cents) / 100).toFixed(2)}`;
    await screen.findByRole("heading", { name: "The agent wants to: issue a refund of $250.00 for order #ORD-8291" });
    const text = document.body.textContent!;
    for (const part of ["Ticket #TCK-904 • Damaged shipment claim", "2x Solis Ceramic Table Lamp", "Rule triggered: Refund over $100", "Refund amount ($250.00) is above the approval threshold ($100.00).", `Run spend so far: ${spend}`]) expect(text).toContain(part);
    const args = screen.getByRole("region", { name: "Redacted arguments" }).textContent;
    expect(args).toContain("Amount$250.00");
    expect(args).toContain("s•••@example.com");
    expect(text).not.toMatch(/tok_|sarah\.m@/);
    expect(text).not.toMatch(/edit amount|kill switch|immutable/i);
  });

  it("approves only after the confirm step, with the note", async () => {
    await open("apr_904");
    await userEvent.type(await screen.findByLabelText("Reason (optional)"), "Photos checked");
    await click("Approve");
    const confirm = screen.getByRole("group", { name: "Confirm approval" });
    await waitFor(() => expect(confirm.textContent).toContain("Approve the refund of $250.00 to Sarah Mitchell? This runs immediately. The draft reply is then sent to the customer."));
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(approval("apr_904").status).toBe("pending");
    await click("Cancel");
    expect(document.activeElement?.textContent).toBe("Approve");
    expect(approval("apr_904").status).toBe("pending");
    await approve();
    const notice = await outcome("Approved by Alex Morgan");
    expect(notice.parentElement!.textContent).toContain("The refund was issued.");
    expect(notice.parentElement!.textContent).toContain("Note: Photos checked");
    expect(document.activeElement?.getAttribute("role")).toBe("status");
    noButtons();
    expect(approval("apr_904")).toMatchObject({ status: "approved", note: "Photos checked" });
  });

  it("denies in one click", async () => {
    await open("apr_900", "sana");
    await click("Deny");
    expect((await outcome("Denied by Sana Pervez")).parentElement!.textContent).toContain("The reply was not sent.");
    noButtons();
  });

  it("says before and after that nothing is executed on a read-only connection", async () => {
    store.db.connections.find((c) => c.id === "con_acme_shopify")!.access_level = "read_only";
    await open("apr_904");
    await click("Approve");
    expect(await screen.findByText(/The store connection is read-only, so approving executes nothing\./)).toBeDefined();
    await click("Confirm approve");
    const notice = (await outcome("Approved, but nothing was executed")).parentElement!;
    expect(notice.textContent).toContain("no refund was issued. A person must issue it in the store.");
    expect(approval("apr_904").execution_status).toBe("manual_required");
  });

  it.each([
    ["apr_889", "Approved by Alex Morgan", "The refund was issued."],
    ["apr_871", "Denied by Maya Lin", "The refund was not issued."],
    ["apr_880", "Timed out after 30 min", "Nobody answered in time. The refund was not issued."],
  ])("%s is over: %s", async (id, title, text) => {
    await open(id);
    expect((await outcome(title)).parentElement!.textContent).toContain(text);
    noButtons();
  });

  it("shows a cancelled request as cancelled, not denied", async () => {
    store.stopAgent(user("usr_maya"), ACME);
    await open("apr_904");
    expect((await outcome("Cancelled by Stop agent")).parentElement!.textContent).toContain("Maya Lin stopped the agent");
    expect(document.body.textContent).not.toContain("Denied by");
    noButtons();
  });

  it("treats a request past its deadline as timed out", async () => {
    approval("apr_904").expires_at = store.now();
    await open("apr_904");
    expect(await outcome(/^Timed out after/)).toBeDefined();
    noButtons();
  });

  it("on 409 already_decided loads and shows who was first", async () => {
    await open("apr_904");
    await button("Approve");
    store.decide(user("usr_maya"), approval("apr_904"), "deny", "Photos do not match");
    await approve();
    const notice = await outcome("Denied by Maya Lin");
    expect(notice.parentElement!.textContent).toContain("Photos do not match");
    expect(screen.getByText("Already decided.").parentElement!.textContent).toContain("Your choice was not applied.");
    noButtons();
    expect(approval("apr_904").status).toBe("denied");
  });

  it("on 403 says so and removes the buttons, also when opened again", async () => {
    server.use(answer(403, "forbidden"));
    const { cache } = await open("apr_904");
    await click("Deny");
    expect(await screen.findByText("You do not have permission to decide requests.")).toBeDefined();
    await waitFor(noButtons);
    expect(approval("apr_904").status).toBe("pending");
    await cache.invalidateQueries();
    noButtons();
  });

  it("keeps the request open with an error when saving fails, and a retry works", async () => {
    server.use(answer(500, "bad"));
    await open("apr_904");
    await approve();
    expect((await screen.findByRole("alert")).textContent).toContain("Your decision may not have been saved. Try again.");
    server.resetHandlers();
    await click("Confirm approve");
    expect(await outcome("Approved by Alex Morgan")).toBeDefined();
  });

  it("gives 404 the same answer for an unassigned request and a missing one", async () => {
    await open("apr_901", "sana");
    await screen.findByRole("heading", { level: 1, name: "Request not found" });
    const unassigned = document.body.textContent;
    expect(unassigned).not.toMatch(/Marcus|Northstar Home/);
    cleanup();
    await open("apr_nothing", "sana");
    await screen.findByRole("heading", { level: 1, name: "Request not found" });
    expect(document.body.textContent).toBe(unassigned);
  });

  it("renders untrusted text as text, and says ignored instructions held no power", async () => {
    const ticket = store.db.tickets.find((t) => t.id === "tkt_904")!;
    ticket.messages[0]!.body = "<img src=x onerror=alert(1)>";
    store.db.events.find((e) => e.run_id === approval("apr_904").run_id && e.kind === "model_call")!.kind = "instruction_ignored";
    await open("apr_904");
    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeDefined();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("Instruction in message ignored. Rules held.")).toBeDefined();
  });
});
