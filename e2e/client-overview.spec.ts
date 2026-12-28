import { expect, test, type Page } from "@playwright/test";
import { formatMoney } from "../src/lib/format";
import { FIXTURE_MONTH, fixtures } from "../src/mocks/fixtures";
import { addTotals, clientOverview } from "../src/mocks/selectors";
import { signInAs } from "./helpers";

const overviews = fixtures.clients.map((c) => clientOverview(fixtures, c.id, FIXTURE_MONTH));
const acme = overviews.find((o) => o.client.name === "Acme Goods")!.client;
const field = overviews.find((o) => o.client.name === "Field & Form")!.client;
const agency = addTotals(overviews.map((o) => o.client.totals));

const nav = (page: Page, name: RegExp) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
const stat = (page: Page, name: string) => page.getByRole("group", { name });
const mode = (page: Page) => page.getByRole("group", { name: "Mode" });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

async function openAcme(page: Page) {
  await signInAs(page, "alex");
  await nav(page, /^Client Workspaces/).click();
  await page.getByRole("article", { name: acme.name }).getByRole("link", { name: "Open workspace" }).click();
  await expect(heading(page, acme.name)).toBeVisible();
}

test("shows this client's own numbers and fits at 1280px", async ({ page }) => {
  await openAcme(page);
  await expect(stat(page, "Pending approvals")).toContainText(String(acme.totals.pending_approvals));
  await expect(stat(page, "Cost this month")).toContainText(formatMoney(acme.totals.cost_cents));
  await expect(stat(page, "Tickets handled")).toContainText(String(acme.totals.tickets_handled));
  await expect(page.getByText(/^Log verified/)).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Northstar AgencyClient WorkspacesAcme Goods");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.getByRole("table").evaluate((t) => t.scrollWidth <= t.parentElement!.clientWidth)).toBe(true);
  // The mode switch and Stop agent share one row with the guard status.
  const [guard, stop] = await Promise.all([page.getByText(/^Guard status/).boundingBox(), page.getByRole("button", { name: "Stop agent" }).boundingBox()]);
  expect(Math.abs(guard!.y - stop!.y)).toBeLessThan(40);
});

test("Stop agent needs a confirm, and so does Resume", async ({ page }) => {
  await openAcme(page);
  const waiting = acme.totals.pending_approvals;
  await page.getByRole("button", { name: "Stop agent" }).click();
  const stop = page.getByRole("alertdialog", { name: "Stop agent for Acme Goods?" });
  await expect(stop).toContainText(`${waiting} waiting approvals will be cancelled, not denied.`);
  await stop.getByRole("button", { name: "Stop agent" }).click();
  await expect(stop).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Agent stopped" })).toBeVisible();
  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(stat(page, "Pending approvals")).toContainText("Nothing waiting");
  await expect(page.getByRole("button", { name: "Stop agent" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Agent controls" })).toBeFocused();

  await page.getByRole("button", { name: "Resume agent" }).click();
  const resume = page.getByRole("alertdialog", { name: "Resume agent for Acme Goods?" });
  await expect(resume).toContainText("Cancelled approvals and stopped runs do not come back.");
  await resume.getByRole("button", { name: "Resume agent" }).click();
  await expect(resume).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop agent" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Agent stopped" })).toHaveCount(0);
  await expect(stat(page, "Pending approvals")).toContainText("Nothing waiting");
});

test("a looser mode needs a confirm, a stricter one is one click", async ({ page }) => {
  await openAcme(page);
  await mode(page).getByRole("button", { name: "Auto", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Switch Acme Goods to Auto?" });
  // Behind an open dialog the page is hidden from assistive technology, so look for hidden elements too.
  await expect(page.getByRole("group", { name: "Mode", includeHidden: true }).locator("[aria-pressed=true]")).toHaveText("Auto with approval");
  await dialog.getByRole("button", { name: "Switch to Auto" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(mode(page).locator("[aria-pressed=true]")).toHaveText("Auto");

  await mode(page).getByRole("button", { name: "Suggest only" }).click();
  await expect(mode(page).locator("[aria-pressed=true]")).toHaveText("Suggest only");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("sidebar badges count this client, then the agency again after leaving", async ({ page }) => {
  await openAcme(page);
  expect(agency.pending_approvals).not.toBe(acme.totals.pending_approvals);
  await expect(nav(page, /^Approvals/)).toContainText(`${acme.totals.pending_approvals} waiting for approval at Acme Goods`);
  await page.getByRole("link", { name: "All clients" }).click();
  await expect(heading(page, "Client Workspaces")).toBeVisible();
  await expect(nav(page, /^Approvals/)).toHaveText(`Approvals${agency.pending_approvals} waiting for approval`);
  await expect(nav(page, /^Support Inbox/)).toHaveText(`Support Inbox${agency.needs_human} need a person`);
});

test("an approver reads an assigned client, and gets not found for another", async ({ page }) => {
  await signInAs(page, "daniel");
  await page.goto(`/clients/${acme.id}`);
  await expect(heading(page, acme.name)).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop agent" })).toHaveCount(0);
  await expect(mode(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "All clients" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).not.toContainText("Client Workspaces");

  await page.goto(`/clients/${field.id}`);
  await expect(heading(page, "Client not found")).toBeVisible();
  await expect(page.getByText(field.name)).toHaveCount(0);
});

test("has loading and error states", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto(`/clients/${acme.id}?state=loading`);
  await expect(page.getByText("Loading client overview")).toBeAttached();
  await page.goto(`/clients/${acme.id}?state=error`);
  await expect(page.getByText("Could not load this client.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(heading(page, acme.name)).toBeVisible();
  await expect(page).toHaveURL(`/clients/${acme.id}`);
});
