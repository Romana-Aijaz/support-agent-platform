import { expect, test, type Page } from "@playwright/test";
import { FIXTURE_MONTH, fixtures } from "../src/mocks/fixtures";
import { addTotals, clientTotals } from "../src/mocks/selectors";
import { fillSignIn, signInAs } from "./helpers";

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const links = async (page: Page) => {
  await expect(nav(page)).toBeVisible(); // The text below is read once, without waiting.
  return (await nav(page).getByRole("link").locator("> span:first-of-type").allTextContents()).map((t) => t.trim());
};

const APPROVER = ["Overview", "Support Inbox", "Agent settings", "Policies & Rules", "Approvals", "Activity Logs", "Reports"];
const ADMIN = ["Overview", "Support Inbox", "Agent settings", "Policies & Rules", "Approvals", "Activity Logs", "Reports", "Client Workspaces", "Team Members", "Settings"];
/** Screens that are no longer placeholders. */
const BUILT = ["Agent settings", "Policies & Rules", "Approvals", "Client Workspaces"];

/** Expected badge text, computed from the fixture rows this person may see. */
async function expectBadges(page: Page, clientIds: string[]) {
  const totals = addTotals(clientIds.map((id) => clientTotals(fixtures, id, FIXTURE_MONTH)));
  for (const [name, count, label] of [
    ["Support Inbox", totals.needs_human, "need a person"],
    ["Approvals", totals.pending_approvals, "waiting for approval"],
  ] as const) {
    const link = nav(page).getByRole("link", { name });
    if (count) await expect(link).toContainText(`${count} ${label}`);
    else await expect(link).not.toContainText(label);
  }
}

test("an admin sees every page, and every link opens", async ({ page }) => {
  await signInAs(page, "alex");
  expect(await links(page)).toEqual(ADMIN);
  await expectBadges(page, fixtures.clients.map((c) => c.id));
  for (const title of ADMIN) {
    await nav(page).getByRole("link", { name: new RegExp(`^${title}`) }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(`Northstar Agency${title}`);
    if (!BUILT.includes(title)) await expect(page.getByText("Nothing to show yet")).toBeVisible();
    await expect(page.getByText("Log verified")).toBeVisible();
  }
});

for (const person of ["daniel", "sana"] as const) {
  test(`approver ${person} sees seven pages and counts for assigned clients only`, async ({ page }) => {
    await signInAs(page, person);
    expect(await links(page)).toEqual(APPROVER);
    await expect(nav(page).getByText("Management")).toHaveCount(0);
    await expectBadges(page, fixtures.users.find((u) => u.id === `usr_${person}`)!.client_ids);
  });
}

test("an approver is blocked from admin URLs", async ({ page }) => {
  await signInAs(page, "daniel");
  for (const path of ["/clients", "/team", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "No access" })).toBeVisible();
    await expect(page.getByText("Nothing to show yet")).toHaveCount(0);
  }
  await page.getByRole("link", { name: "Go to Overview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

test("sign out works from the keyboard and does not pass the page to the next user", async ({ page }) => {
  await signInAs(page, "alex");
  await nav(page).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/settings");
  await page.getByRole("button", { name: "Account: Alex Morgan" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/login");
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.goto("/login");
  await fillSignIn(page, "daniel");
  await expect(page).toHaveURL("/overview");
  expect(await links(page)).toEqual(APPROVER);
});

test("placeholders have loading and error states", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto("/reports?state=loading");
  await expect(page.getByText("Loading Reports")).toBeAttached();
  await page.goto("/reports?state=error");
  await expect(page.getByText("Could not load Reports.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Nothing to show yet")).toBeVisible();
});
