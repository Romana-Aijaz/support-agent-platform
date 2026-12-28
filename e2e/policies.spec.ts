import { expect, test, type Page } from "@playwright/test";
import { signInAs } from "./helpers";

const POLICIES = "/policies?client_id=cl_acme";
const SETTINGS = "/agent-settings?client_id=cl_acme";
const nav = (page: Page, name: RegExp) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const approvalLimit = (page: Page) => page.getByLabel(/^Require human approval/);

test("edits a limit, previews it and saves it", async ({ page }) => {
  await signInAs(page, "alex");
  await nav(page, /^Policies & Rules/).click();
  await page.getByRole("link", { name: "Acme Goods" }).click();
  await expect(approvalLimit(page)).toHaveValue("100");
  const preview = page.getByRole("region", { name: "Policy preview" });
  await expect(preview).toContainText("Refund over $100: 2 sent for approval");

  await approvalLimit(page).fill("140");
  await expect(preview).toContainText("Refund over $140: 1 sent for approval");
  await approvalLimit(page).press("Enter");
  await expect(page.getByText("Policy saved for Acme Goods.").first()).toBeVisible();
  // The other page reads the same policy.
  await nav(page, /^Agent settings/).click();
  await page.getByRole("link", { name: "Acme Goods" }).click();
  const refund = page.getByRole("row", { name: /Issue refund/ });
  await expect(refund).toContainText(/Approval required$/); // Auto with approval: every refund waits.
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Auto", exact: true }).click();
  await page.getByRole("button", { name: "Switch to Auto" }).click();
  await expect(refund).toContainText("Approval required over $140");
});

test("a too-high limit shows an error and is not saved", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto(POLICIES);
  const daily = page.getByLabel(/^Block automatic refunds/);
  await daily.fill("25,000");
  await daily.blur();
  await expect(page.getByText("Value too high. Maximum allowed is $5,000.")).toBeVisible();
  await page.getByRole("button", { name: "Save policy" }).click();
  await expect(daily).toBeFocused();
  await expect(daily).toHaveValue("25,000");
  await expect(page.getByText(/^Policy saved/)).toHaveCount(0);
});

test("a looser mode needs the confirm step, a stricter one does not", async ({ page }) => {
  await signInAs(page, "alex");
  await page.goto(SETTINGS);
  const mode = page.getByRole("group", { name: "Mode" });
  await mode.getByRole("button", { name: "Auto", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Switch Acme Goods to Auto?" });
  await expect(dialog).toContainText("Refunds over the limit still wait for approval.");
  await dialog.getByRole("button", { name: "Switch to Auto" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(mode.getByRole("button", { name: "Auto", exact: true })).toHaveAttribute("aria-pressed", "true");
  await mode.getByRole("button", { name: "Suggest only" }).click();
  await expect(mode.getByRole("button", { name: "Suggest only" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("an approver reads both pages, and gets not found for another client", async ({ page }) => {
  await signInAs(page, "daniel");
  await page.goto(POLICIES);
  await expect(page.getByText("Only an admin can change these.")).toBeVisible();
  await expect(approvalLimit(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: /^(Save policy|Stop agent)$/ })).toHaveCount(0);
  await page.goto(SETTINGS);
  await expect(page.getByRole("switch", { name: "Send reply" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  for (const path of ["/policies", "/agent-settings"]) {
    await page.goto(`${path}?client_id=cl_field_form`);
    await expect(heading(page, "Client not found")).toBeVisible();
  }
});

test("both pages fit at 1280px and have loading, empty and error states", async ({ page }) => {
  await signInAs(page, "alex");
  for (const [path, title] of [[POLICIES, "Policies & Rules"], [SETTINGS, "Agent settings"]] as const) {
    await page.goto(path);
    await expect(page.getByText("No unsaved changes")).toBeAttached();
    expect(await fits(page)).toBe(true);
    await page.goto(`${path}&state=loading`);
    await expect(page.getByText(`Loading ${title}`)).toBeAttached();
    await page.goto(`${path.split("?")[0]}?state=empty`);
    await expect(page.getByRole("heading", { name: "No clients yet" })).toBeVisible();
    await page.goto(`${path}&state=error`);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByText("No unsaved changes")).toBeAttached();
  }
});
