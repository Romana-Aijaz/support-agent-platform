import { expect, test } from "@playwright/test";

test("/design shows every component, and the dialog and toasts work", async ({ page }) => {
  await page.goto("/design");
  const region = (name: string) => page.getByRole("region", { name, exact: true });

  await expect(region("Error banner").getByRole("alert")).toContainText("Connection to Shopify failed.");
  for (const name of ["Primary action", "Secondary", "Danger", "Danger outline"]) {
    await expect(region("Buttons").getByRole("button", { name, exact: true })).toBeEnabled();
  }
  await expect(region("Buttons").getByRole("button", { name: "Disabled" })).toBeDisabled();
  for (const label of ["Waiting", "Approved", "Denied", "Blocked", "Healthy", "Stopped", "Cancelled", "Timed out", "Draft", "Escalated", "Review needed"]) {
    await expect(region("Status chips").getByText(label, { exact: true })).toBeVisible();
  }
  await expect(region("Form inputs").getByLabel("Refund limit (USD)")).toHaveValue("100");
  await expect(region("Form inputs").getByLabel("Daily refund cap (USD)")).toHaveAccessibleDescription("Value too high. Maximum allowed is $5,000.");
  await expect(page.getByTestId("confirm-preview")).toContainText("Stop agent for Acme Goods?");
  for (const text of ["approved and logged", "Waiting for approval", "refund exceeds daily limit"]) {
    await expect(region("Toasts").getByText(text)).toBeVisible();
  }
  for (const title of ["No tickets", "No approvals", "No connection"]) {
    await expect(region("Empty states").getByRole("heading", { name: title })).toBeVisible();
  }
  await expect(region("Loading skeleton — Card").getByRole("status")).toBeVisible();
  await expect(region("Loading skeleton — Table").getByRole("status")).toBeVisible();
  await expect(page.getByText("#EF4444")).toBeVisible();
  for (const mode of ["Suggest only", "Auto with approval", "Auto"]) {
    await expect(region("Mode chips").getByText(mode, { exact: true })).toBeVisible();
  }
  for (const name of ["Low example monthly budget, 37% used", "High example monthly budget, 82% used", "Reached example monthly budget, 100% used"]) {
    await expect(region("Budget bars").getByRole("progressbar", { name })).toBeVisible();
  }

  const opener = page.getByRole("button", { name: "Open Stop agent dialog" });
  const dialog = page.getByRole("alertdialog", { name: "Stop agent for Acme Goods?" });
  await opener.click();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await dialog.getByRole("button", { name: "Stop agent" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Dismiss" })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
});
