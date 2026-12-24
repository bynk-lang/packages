import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, path = "/-/account"): Promise<void> {
  await page.goto(path);
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

const orgs = (page: Page) => page.locator(".orgs li");

test("signing in shows your organisations, and signing out forgets you", async ({ page, context }) => {
  await signIn(page);
  await expect(page.getByText("Signed in as Example--Person")).toBeVisible();
  await expect(orgs(page)).toHaveCount(3);
  await expect(orgs(page).nth(0)).toContainText("Owner");
  await expect(orgs(page).nth(0)).toContainText("3 packages");
  await expect(orgs(page).nth(1)).toContainText("Member");
  await expect(orgs(page).nth(2)).toContainText("Held, not publishing");

  await page.goto("/");
  await expect(page.locator("[data-account]")).toHaveText("Example--Person");
  await page.locator("[data-account]").click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(page.locator("[data-account]")).toHaveText("Sign in");
  expect((await context.cookies()).filter((c) => c.name === "session")).toEqual([]);
});

test("public pages never ask the registry who is reading", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/_/account/")) asked.push(request.url());
  });
  await page.goto("/");
  await page.goto("/acme/money");
  await expect(page.getByText("This is version 1.2.0.")).toBeVisible();
  expect(asked).toEqual([]);
});

test("claiming offers your own login's name, and adds it", async ({ page }) => {
  await signIn(page, "/-/account/claim");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("example--person");
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(page.getByRole("heading", { name: "example--person is yours" })).toBeFocused();
  await page.getByRole("link", { name: "your organisations" }).click();
  await expect(orgs(page)).toHaveCount(4);
  // It isn't offered twice.
  await page.goto("/-/account/claim");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");
});

test("a name can be held without publishing", async ({ page }) => {
  await signIn(page, "/-/account/claim");
  await page.getByLabel("Hold the name without publishing").check();
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(page.getByText("nobody can publish under it")).toBeVisible();
});

test("a refused claim says why, and links to the App when that is what's missing", async ({ page }) => {
  await signIn(page, "/-/account/claim");
  const name = page.getByLabel("Name", { exact: true });
  const alert = page.getByRole("alert");

  await name.fill("Not a name");
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(alert).toContainText("A name starts with a letter");
  await expect(name).toBeFocused();

  await name.fill("mallory");
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(alert).toHaveText("`mallory` is already claimed.");

  await name.fill("BigCo");
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(alert.getByRole("link")).toHaveAttribute(
    "href",
    "https://github.com/apps/bynk-registry-staging/installations/new",
  );
});

test("a session that has ended asks for a new one, on the same page", async ({ page, context }) => {
  await signIn(page, "/-/account/claim");
  await expect(page.getByRole("button", { name: "Claim" })).toBeVisible();
  await context.clearCookies();
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(page.getByText("Your session has ended.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in with GitHub" })).toHaveAttribute("href", /return=%2F-%2Faccount%2Fclaim$/);
  await expect(page.locator("[data-account]")).toHaveCount(1);
});

test("a sign-in that didn't finish says so", async ({ page }) => {
  await page.goto("/?signin=failed");
  await expect(page.getByText("Signing in didn't work.")).toBeVisible();
});

for (const theme of ["dark", "light"] as const) {
  test(`the account pages have no accessibility violations (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("bynk-theme", value), theme);
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations).toEqual([]);
    };
    await page.goto("/-/account");
    await expect(page.getByRole("link", { name: "Sign in with GitHub" })).toBeVisible();
    await check();
    await signIn(page);
    await expect(orgs(page)).toHaveCount(3);
    await check();
    await page.goto("/-/account/claim");
    await page.getByLabel("Name", { exact: true }).fill("bigco");
    await page.getByRole("button", { name: "Claim" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await check();
  });
}
