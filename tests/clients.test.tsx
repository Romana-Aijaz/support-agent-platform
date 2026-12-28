// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createQueryClient, setSession, signIn } from "@/api/session";
import { ClientsScreen } from "@/components/clients/clients-screen";
import { BudgetBar, budgetLevel } from "@/components/ui/budget-bar";
import { setClock } from "@/lib/clock";
import { formatAgo, formatCount, formatMoney, formatPercent, formatQuantity, formatSpend } from "@/lib/format";
import { FIXTURE_NOW, MOCK_PASSWORD } from "../src/mocks/fixtures";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";

const OVERVIEW = "*/api/v1/agencies/:id/overview";

beforeAll(() => setClock(() => store.now()));
afterAll(() => setClock(Date.now));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

async function showScreen() {
  const client = createQueryClient();
  setSession(client, await signIn("alex@northstar.agency", MOCK_PASSWORD));
  render(
    <QueryClientProvider client={client}>
      <ClientsScreen />
    </QueryClientProvider>,
  );
  return client;
}

describe("formatters", () => {
  it("format money from cents", () => {
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(150_000)).toBe("$1,500.00");
    expect(formatSpend(24_850, 30_000)).toBe("$248.50 of $300");
    expect(formatSpend(5, 30_050)).toBe("$0.05 of $300.50");
  });

  it("format counts and percentages, never rounding up to 100%", () => {
    expect(formatCount(1284)).toBe("1,284");
    expect([formatQuantity(0, "store"), formatQuantity(1, "store"), formatQuantity(2, "store")]).toEqual(["0 stores", "1 store", "2 stores"]);
    expect([0, 0.001, 0.29, 0.999, 1, 1.25].map(formatPercent)).toEqual(["0%", "less than 1%", "29%", "99%", "100%", "125%"]);
  });

  it("format times against the given clock", () => {
    const ago = (minutes: number) => formatAgo(new Date(Date.parse(FIXTURE_NOW) - minutes * 60_000).toISOString(), new Date(FIXTURE_NOW));
    expect([-1, 0, 1, 59, 60, 1439, 1440, 2880].map(ago)).toEqual(["Just now", "Just now", "1 min ago", "59 min ago", "1 hr ago", "23 hr ago", "1 day ago", "2 days ago"]);
  });
});

describe("budget bar", () => {
  it.each([
    [0, 10_000, "ok"],
    [7_999, 10_000, "ok"],
    [8_000, 10_000, "high"],
    [9_999, 10_000, "high"],
    [10_000, 10_000, "reached"],
    [12_500, 10_000, "reached"],
    [0, 0, "reached"],
  ])("%i of %i cents is %s", (cost, budget, level) => {
    expect(budgetLevel(cost, budget)).toBe(level);
  });

  it("shows the numbers, labels the percentage and never overflows", () => {
    render(<BudgetBar name="Acme Goods" costCents={12_500} budgetCents={10_000} />);
    expect(screen.getByText("$125.00 of $100")).toBeDefined();
    const bar = screen.getByRole("progressbar", { name: "Acme Goods monthly budget, 125% used" });
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    const fill = bar.querySelector<HTMLElement>("[data-level=reached]")!;
    expect(fill.style.width).toBe("100%");
    expect(fill.className).toContain("bg-danger");
  });
});

describe("client workspaces", () => {
  /** Reads the numbers off the screen, not out of the data. */
  const numbers = (el: HTMLElement, pattern: RegExp) => pattern.exec(el.textContent!)!.slice(1).map((n) => Math.round(Number(n.replaceAll(",", "")) * 100));
  const SPEND = /\$([\d,.]+) of \$([\d,]+(?:\.\d\d)?)/;
  const WAITING = /(\d+) waiting/;
  const group = (name: string) => screen.getByRole("group", { name });

  function expectSummaryToMatchCards() {
    const cards = screen.getAllByRole("article");
    const add = (pattern: RegExp, i: number) => cards.reduce((sum, card) => sum + numbers(within(card).getByText(pattern), pattern)[i]!, 0);
    expect(numbers(group("Total agency spend"), SPEND)).toEqual([add(SPEND, 0), add(SPEND, 1)]);
    expect(numbers(group("Pending approvals"), WAITING)).toEqual([add(WAITING, 0)]);
    const stopped = cards.filter((c) => within(c).queryByText("Stopped")).length;
    expect(group("Active clients").textContent).toContain(formatQuantity(cards.length - stopped, "store"));
    const waitingAt = cards.filter((c) => !within(c).queryByText("0 waiting")).length;
    expect(group("Pending approvals").textContent).toContain(`Across ${formatQuantity(waitingAt, "store")}`);
  }

  it("summary cards equal the sum of the client cards, also after a stop", async () => {
    const client = await showScreen();
    expect(await screen.findAllByRole("article")).toHaveLength(3);
    expectSummaryToMatchCards();
    expect(group("Active clients").textContent).toContain("All connected via Shopify");

    store.stopAgent(store.db.users.find((u) => u.id === "usr_alex")!, "cl_acme");
    await client.invalidateQueries();
    expect(await screen.findByText("1 stopped")).toBeDefined();
    expectSummaryToMatchCards();
  });

  it("shows skeletons, then an error with a retry that works", async () => {
    server.use(http.get(OVERVIEW, () => HttpResponse.json({ code: "forbidden", message: "No." }, { status: 403 })));
    await showScreen();
    expect(screen.getByText("Loading client workspaces")).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load client workspaces.");
    expect(screen.queryByText("Loading client workspaces")).toBeNull();
    server.resetHandlers();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findAllByRole("article")).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the cards but says so when a refresh fails", async () => {
    const client = await showScreen();
    await screen.findAllByRole("article");
    server.use(http.get(OVERVIEW, () => HttpResponse.json({ code: "forbidden", message: "No." }, { status: 403 })));
    await client.invalidateQueries({ queryKey: ["agency-overview"] });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("may be out of date"));
    expect(screen.getAllByRole("article")).toHaveLength(3);
  });

  it("offers to add the first client when there are none", async () => {
    store.db.clients = [];
    await showScreen();
    const add = await screen.findByRole("button", { name: "Add your first client" });
    expect(screen.queryByRole("group")).toBeNull();
    await userEvent.click(add);
    expect(screen.getByRole("dialog", { name: "Add client is coming later" })).toBeDefined();
  });
});
