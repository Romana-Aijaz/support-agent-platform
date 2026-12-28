import { expect, test } from "@playwright/test";
import { fillSignIn, MOCK_PASSWORD, signInAs } from "./helpers";

test("a wrong password shows an error and clears the field", async ({ page }) => {
  await page.goto("/login");
  await fillSignIn(page, "alex", "not-the-password");
  await expect(page.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await expect(page).toHaveURL("/login");
});

test("five wrong passwords lock the account, even for the right password", async ({ page }) => {
  await page.goto("/login");
  const locked = page.getByRole("alert").filter({ hasText: "locked for 15 minutes" });
  for (let i = 0; i < 5; i++) {
    await fillSignIn(page, "alex", `wrong-${i}`);
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  }
  await expect(locked).toBeVisible();
  await fillSignIn(page, "alex");
  await expect(locked).toBeVisible();
  await expect(page).toHaveURL("/login");
});

test("the password never reaches the console, the URL or browser storage", async ({ page }) => {
  const seen: string[] = [];
  page.on("console", (m) => seen.push(m.text()));
  page.on("framenavigated", (f) => seen.push(f.url()));
  await signInAs(page, "alex");
  await expect(page.getByText("Log verified")).toBeVisible();
  seen.push(await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, document.cookie])));
  expect(seen.join("\n")).not.toContain(MOCK_PASSWORD);
});

test("signed-out visitors return to the page they wanted, and stay signed in after a reload", async ({ page }) => {
  await page.goto("/approvals?status=pending");
  await expect(page).toHaveURL(/\/login\?next=/);
  await fillSignIn(page, "daniel");
  await expect(page).toHaveURL("/approvals?status=pending");
  await expect(page.getByRole("heading", { level: 1, name: "Approvals" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Approvals" })).toBeVisible();
});

test("a return link to another site is ignored", async ({ page }) => {
  await page.goto("/login?next=//evil.example/x");
  await fillSignIn(page, "alex");
  await expect(page).toHaveURL("/overview");
});
