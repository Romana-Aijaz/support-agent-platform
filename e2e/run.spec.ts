import { expect, test, type Page } from "@playwright/test";
import { formatMoney } from "../src/lib/format";
import { fixtures } from "../src/mocks/fixtures";
import { runEvents, toRun } from "../src/mocks/selectors";
import { signInAs } from "./helpers";

const run = (number: string) => toRun(fixtures, fixtures.runs.find((r) => r.number === number)!);
const waiting = run("RUN-7412");
const last = run("RUN-7414");
const other = fixtures.runs.find((r) => r.client_id === "cl_field_form")!;

const summary = (page: Page) => page.getByRole("region", { name: "Run summary" });
const timeline = (page: Page) => page.getByRole("region", { name: /^Run event timeline/ });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

test("opens the last run from the client overview, expands an event and stops the agent", async ({ page }) => {
  await signInAs(page, "alex");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Client Workspaces/ }).click();
  await page.getByRole("article", { name: "Acme Goods" }).getByRole("link", { name: "Open workspace" }).click();
  await page.getByRole("group", { name: "Last run" }).getByRole("link", { name: last.number }).click();
  await expect(page).toHaveURL(`/activity-logs/${last.id}`);
  await expect(heading(page, `Run #${last.number}`)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(`Northstar AgencyActivity LogsRun #${last.number}`);
  await expect(summary(page).getByText("Running", { exact: true })).toBeVisible();

  const details = timeline(page).getByRole("button", { name: /^Details: Tool call, Called lookup_order/ });
  await details.focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(timeline(page).getByText("ORD-4915")).toBeVisible();
  await expect(timeline(page).getByText("Spend so far")).toBeVisible();

  await page.getByRole("button", { name: "Stop agent" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Stop agent for Acme Goods?" });
  await expect(dialog).toContainText("will be cancelled, not denied.");
  await dialog.getByRole("button", { name: "Stop agent" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(summary(page).getByText("Stopped", { exact: true })).toBeVisible();
  await expect(timeline(page).getByText("Agent stopped by Alex Morgan")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop agent" })).toHaveCount(0);
  // The row opened before stopping is still open.
  await expect(details).toHaveAttribute("aria-expanded", "true");
});

test("shows a waiting run's own numbers and fits at 1280px", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto(`/activity-logs/${waiting.id}`);
  await expect(heading(page, `Run #${waiting.number}`)).toBeVisible();
  await expect(summary(page)).toContainText(formatMoney(waiting.cost.total_cents));
  await expect(page.getByText(/^Log verified/)).toHaveText(`Log verified • ${waiting.record_count} records`);
  await expect(timeline(page).getByRole("listitem")).toHaveCount(runEvents(fixtures, waiting.id).length);
  await expect(timeline(page).getByText("• Waiting for approval")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // The title and Stop agent share one row, and the limits sit beside the timeline.
  const [title, stop, log, limits] = await Promise.all([
    heading(page, `Run #${waiting.number}`).boundingBox(),
    page.getByRole("button", { name: "Stop agent" }).boundingBox(),
    timeline(page).boundingBox(),
    page.getByRole("region", { name: "Run limits" }).boundingBox(),
  ]);
  expect(Math.abs(title!.y - stop!.y)).toBeLessThan(20);
  expect(Math.abs(log!.y - limits!.y)).toBeLessThan(2);
});

test("is reachable from an approval, on the page and in the queue", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto("/approvals/apr_904");
  await page.getByRole("link", { name: "Open run #RUN-7412" }).click();
  await expect(heading(page, "Run #RUN-7412")).toBeVisible();
  await page.goto("/approvals?client_id=cl_acme&approval_id=apr_904");
  await page.getByRole("link", { name: "Open run #RUN-7412" }).click();
  await expect(heading(page, "Run #RUN-7412")).toBeVisible();
});

test("an approver reads an assigned client's run, and gets not found for another", async ({ page }) => {
  await signInAs(page, "daniel");
  await page.goto(`/activity-logs/${waiting.id}`);
  await expect(heading(page, `Run #${waiting.number}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop agent" })).toHaveCount(0);
  await page.goto(`/activity-logs/${other.id}`);
  await expect(heading(page, "Run not found")).toBeVisible();
  await expect(page.getByText(other.number)).toHaveCount(0);
});

test("has loading, empty and error states", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto(`/activity-logs/${waiting.id}?state=loading`);
  await expect(page.getByText("Loading run")).toBeAttached();
  await page.goto(`/activity-logs/${waiting.id}?state=empty`);
  await expect(page.getByRole("heading", { name: "No events yet" })).toBeVisible();
  await page.goto(`/activity-logs/${waiting.id}?state=error`);
  await expect(page.getByText("Could not load this run.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(heading(page, `Run #${waiting.number}`)).toBeVisible();
  await expect(page).toHaveURL(`/activity-logs/${waiting.id}`);
});
