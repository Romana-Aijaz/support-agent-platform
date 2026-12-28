import { expect, type Page } from "@playwright/test";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";

export { MOCK_PASSWORD };

export async function fillSignIn(page: Page, person: string, password = MOCK_PASSWORD): Promise<void> {
  await page.getByLabel("Work email").fill(`${person}@northstar.agency`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signInAs(page: Page, person: "alex" | "daniel" | "sana"): Promise<void> {
  await page.goto("/login");
  await fillSignIn(page, person);
  await expect(page).toHaveURL("/overview");
}
