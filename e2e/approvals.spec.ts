import { expect, test, type Page } from "@playwright/test";
import { FIXTURE_MONTH, fixtures, MOCK_PASSWORD } from "../src/mocks/fixtures";
import { addTotals, clientTotals } from "../src/mocks/selectors";
import { signInAs } from "./helpers";

const totals = (...ids: string[]) => addTotals(ids.map((id) => clientTotals(fixtures, id, FIXTURE_MONTH)));
const all = totals(...fixtures.clients.map((c) => c.id)).pending_approvals;
const acme = totals("cl_acme").pending_approvals;

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Approvals/ });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const rows = (page: Page) => page.getByRole("table").getByRole("row");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function openList(page: Page, person: "alex" | "daniel" = "alex") {
  await signInAs(page, person);
  await nav(page).click();
  await expect(rows(page)).toHaveCount(1 + all);
}

test("approves through the confirm step, and the counts follow", async ({ page }) => {
  await openList(page);
  await expect(page.getByRole("tab", { name: `Waiting (${all})` })).toBeVisible();
  expect(await fits(page)).toBe(true);
  expect(await page.getByRole("table").evaluate((t) => t.scrollWidth <= t.parentElement!.clientWidth)).toBe(true);

  await page.getByRole("link", { name: "Review Refund for Sarah Mitchell, ORD-8291" }).click();
  await expect(page.getByRole("heading", { name: "The agent wants to: issue a refund of $250.00 for order #ORD-8291" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Northstar AgencyApprovals#ORD-8291");
  expect(await fits(page)).toBe(true);
  await button(page, "Approve").click();
  await expect(page.getByRole("group", { name: "Confirm approval" })).toContainText("This runs immediately.");
  await button(page, "Confirm approve").click();
  await expect(page.getByText("Approved by Alex Morgan").first()).toBeVisible();
  await expect(page.getByText("The refund was issued.")).toBeVisible();
  await expect(button(page, "Approve")).toHaveCount(0);

  await page.getByRole("link", { name: "Back to approvals" }).click();
  await expect(rows(page)).toHaveCount(all);
  await expect(nav(page)).toHaveText(`Approvals${all - 1} waiting for approval`);
});

test("an approver denies in one client's queue, which shows that client's counts only", async ({ page }) => {
  await signInAs(page, "daniel");
  await page.goto("/approvals?client_id=cl_acme&approval_id=apr_905");
  await expect(page.getByRole("heading", { name: "Refund request • Order #ORD-4804" })).toBeVisible();
  await expect(page.getByRole("tab", { name: `Waiting (${acme})` })).toBeVisible();
  await expect(nav(page)).toHaveText(`Approvals${acme} waiting for approval at Acme Goods`);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Northstar AgencyAcme GoodsApprovals");
  await expect(page.getByText(/^Log verified/)).toHaveCount(1);
  await expect(button(page, "Stop agent")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await expect(button(page, "Deny")).toBeInViewport({ ratio: 1 });
  await button(page, "Deny").click();
  await expect(page.getByText("Denied by Daniel Brooks")).toBeVisible();
  await expect(page.getByRole("list", { name: "Requests" }).getByRole("listitem")).toHaveCount(acme - 1);
  await expect(nav(page)).toHaveText(`Approvals${acme - 1} waiting for approval at Acme Goods`);
});

test("a timed-out request shows that nothing ran, and has no buttons", async ({ page }) => {
  await openList(page, "daniel");
  await page.getByRole("tab", { name: "Timed out" }).click();
  await page.getByRole("link", { name: "View Refund for Ivy Walsh, ORD-4771" }).click();
  await expect(page.getByText("Timed out after 30 min")).toBeVisible();
  await expect(page.getByText("Nobody answered in time. The refund was not issued.").first()).toBeVisible();
  await expect(button(page, "Approve")).toHaveCount(0);
  await expect(button(page, "Deny")).toHaveCount(0);
});

test("shows who was first when the request was already decided", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto("/approvals/apr_904");
  await button(page, "Approve").click();
  // Maya denies it while this page is open. The mock lives in the page, so she signs in there and Alex comes back.
  const statuses = await page.evaluate(async (password) => {
    const post = async (path: string, body: object) => (await window.fetch(`/api/v1${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).status;
    return [
      await post("/auth/login", { email: "maya@northstar.agency", password }),
      await post("/approvals/apr_904/decision", { decision: "deny" }),
      await post("/auth/login", { email: "alex@northstar.agency", password }),
    ];
  }, MOCK_PASSWORD);
  expect(statuses).toEqual([200, 200, 200]);
  await button(page, "Confirm approve").click();
  await expect(page.getByText("Already decided. Your choice was not applied.")).toBeVisible();
  await expect(page.getByText("Denied by Maya Lin").first()).toBeVisible();
  await expect(button(page, "Approve")).toHaveCount(0);
});

test("bulk deny needs a confirm, and there is no bulk approve", async ({ page }) => {
  await openList(page);
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await expect(page.getByRole("button", { name: /approve/i })).toHaveCount(0);
  await button(page, `Deny selected (${all})`).click();
  await page.getByRole("alertdialog").getByRole("button", { name: `Deny ${all} requests` }).click();
  await expect(page.getByRole("heading", { name: "Nothing waiting" })).toBeVisible();
});

test("other clients are not found for an approver", async ({ page }) => {
  await signInAs(page, "sana");
  await page.goto("/approvals/apr_901");
  await expect(page.getByRole("heading", { level: 1, name: "Request not found" })).toBeVisible();
  await page.goto("/approvals?client_id=cl_northstar_home");
  await expect(page.getByRole("heading", { level: 1, name: "Client not found" })).toBeVisible();
});

test("has loading, error and empty states, and Try again keeps the client", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto("/approvals?state=loading");
  await expect(page.getByText("Loading approvals")).toBeAttached();
  await page.goto("/approvals?state=empty");
  await expect(page.getByRole("heading", { name: "Nothing waiting" })).toBeVisible();
  await page.goto("/approvals/apr_904?state=error");
  await expect(page.getByText("Could not load this request.")).toBeVisible();
  await page.goto("/approvals?client_id=cl_acme&state=error");
  await expect(page.getByText("Could not load this approval queue.")).toBeVisible();
  await button(page, "Try again").click();
  await expect(page).toHaveURL("/approvals?client_id=cl_acme");
  await expect(page.getByRole("list", { name: "Requests" }).getByRole("listitem")).toHaveCount(acme);
});
