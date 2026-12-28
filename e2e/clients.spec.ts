import { expect, test, type Page } from "@playwright/test";
import { formatAgo, formatSpend } from "../src/lib/format";
import { FIXTURE_NOW, fixtures } from "../src/mocks/fixtures";
import { agencyOverview } from "../src/mocks/selectors";
import { signInAs } from "./helpers";

const { clients, totals } = agencyOverview(fixtures, fixtures.clients.map((c) => c.id), FIXTURE_NOW);
const acme = clients.find((c) => c.name === "Acme Goods")!;

const nav = (page: Page, name: RegExp) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
const summary = (page: Page, name: string) => page.getByRole("group", { name });
const card = (page: Page, name: string) => page.getByRole("article", { name });

test("an admin sees every client with totals from the fixtures", async ({ page }) => {
  await signInAs(page, "alex");
  await nav(page, /^Client Workspaces/).click();
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(summary(page, "Active clients")).toContainText("3 stores");
  await expect(summary(page, "Total agency spend")).toContainText(formatSpend(totals.cost_cents, totals.budget_cents));
  await expect(summary(page, "Total agency spend")).toContainText("December budget");
  await expect(summary(page, "Pending approvals")).toContainText(`${totals.pending_approvals} waiting`);
  await expect(summary(page, "Pending approvals")).toContainText(`Across ${clients.filter((c) => c.totals.pending_approvals).length} stores`);

  const modes = { suggest_only: "Suggest only", auto_with_approval: "Auto with approval", auto: "Auto" };
  const health = { healthy: "Healthy", review_needed: "Review needed", stopped: "Stopped" };
  for (const c of clients) {
    const el = card(page, c.name);
    for (const text of [health[c.health], modes[c.mode], "Shopify", `${c.totals.pending_approvals} waiting`, formatSpend(c.totals.cost_cents, c.totals.budget_cents), String(c.totals.tickets_handled), formatAgo(c.last_run_at!, new Date(FIXTURE_NOW))]) {
      await expect(el.getByText(text, { exact: true })).toBeVisible();
    }
    await expect(el.getByRole("progressbar", { name: `${c.name} monthly budget` })).toBeVisible();
    // At 1280px the name is not cut off and the link stays inside the card's padding.
    expect(await el.getByRole("heading").evaluate((h) => h.scrollWidth <= h.clientWidth), c.name).toBe(true);
    const footer = el.getByRole("link").locator("..");
    expect(await footer.evaluate((f) => f.scrollWidth <= f.clientWidth), c.name).toBe(true);
  }
});

test("Open workspace goes to that client's overview", async ({ page }) => {
  await signInAs(page, "alex");
  await nav(page, /^Client Workspaces/).click();
  await card(page, acme.name).getByRole("link", { name: "Open workspace" }).click();
  await expect(page).toHaveURL(`/clients/${acme.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Client overview" })).toBeVisible();
});

test("Add client says it is coming later and returns focus", async ({ page }) => {
  await signInAs(page, "alex");
  await nav(page, /^Client Workspaces/).click();
  const add = page.getByRole("button", { name: "Add client" });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Add client is coming later" });
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("an approver cannot open the client list or a client", async ({ page }) => {
  await signInAs(page, "daniel");
  await expect(nav(page, /^Client Workspaces/)).toHaveCount(0);
  for (const path of ["/clients", `/clients/${acme.id}`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "No access" })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
  }
});

test("stopping a client updates its card and the summary", async ({ page }) => {
  await signInAs(page, "alex");
  await nav(page, /^Client Workspaces/).click();
  await expect(card(page, acme.name).getByText("Healthy")).toBeVisible();
  await expect(summary(page, "Active clients")).toContainText("3 stores");

  // This screen has no Stop button, so ask the mock directly. Then move with links only: a reload resets the mock.
  const status = await page.evaluate(async (id) => {
    const init = { method: "POST", headers: { "content-type": "application/json" }, body: "{}" };
    return (await window.fetch(`/api/v1/clients/${id}/stop`, init)).status;
  }, acme.id);
  expect(status).toBe(200);
  await nav(page, /^Team Members/).click();
  await expect(page.getByRole("heading", { level: 1, name: "Team Members" })).toBeVisible();
  await nav(page, /^Client Workspaces/).click();

  const stopped = card(page, acme.name);
  await expect(stopped.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(stopped.getByText("Healthy")).toHaveCount(0);
  await expect(stopped.getByText("Agent stopped. No new actions until it is resumed.")).toBeVisible();
  await expect(stopped.getByText("0 waiting")).toBeVisible();
  await expect(summary(page, "Active clients").getByText("2 stores")).toBeVisible();
  await expect(summary(page, "Active clients").getByText("1 stopped")).toBeVisible();
  const left = totals.pending_approvals - acme.totals.pending_approvals;
  expect(left).toBeLessThan(totals.pending_approvals);
  await expect(summary(page, "Pending approvals").getByText(`${left} waiting`)).toBeVisible();
  await expect(summary(page, "Pending approvals").getByText("Across 1 store", { exact: true })).toBeVisible();
  await expect(nav(page, /^Approvals/)).toContainText(`${left} waiting for approval`);
});
