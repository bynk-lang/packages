import { expect, test } from "@playwright/test";

// Every page here is made on the server.
test.use({ javaScriptEnabled: false });

test("the home page lists what was published last", async ({ page }) => {
  await page.goto("/");
  const items = page.locator("main li");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("acme/money");
  await expect(items.first()).toContainText("1.2.0");
  await expect(items.first()).toContainText("9 Dec 2026");
});

test("search finds by part of a name, and leaves out what is wholly yanked", async ({ page }) => {
  await page.goto("/-/search?q=acme");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Packages matching “acme”");
  await expect(page.locator("main li")).toHaveCount(2);
  await page.getByRole("link", { name: "Include 1 with every version yanked" }).click();
  await expect(page.locator("main li")).toHaveCount(3);
  await expect(page.getByRole("link", { name: "acme/retired" })).toBeVisible();
});

test("a list says what each package is, as text, and leaves out what isn't said", async ({ page }) => {
  await page.goto("/-/search");
  const item = (name: string) => page.locator("main li").filter({ has: page.getByRole("link", { name, exact: true }) });
  await expect(item("acme/money").getByRole("paragraph")).toHaveText("Money and currency commons");
  await expect(item("mallory/widget").getByRole("paragraph")).toHaveText("<img src=x onerror=alert(1)>");
  await expect(page.locator("main img")).toHaveCount(0);
  await expect(item("acme/tokens")).toHaveCount(1);
  await expect(item("acme/tokens").getByRole("paragraph")).toHaveCount(0);
});

test("search finds by a word of a description", async ({ page }) => {
  await page.goto("/-/search?q=currency");
  await expect(page.locator("main li")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "acme/money" })).toBeVisible();
});

test("a query is shown as text", async ({ page }) => {
  await page.goto(`/-/search?q=${encodeURIComponent("<b>x</b>")}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Packages matching “<b>x</b>”");
  await expect(page.getByText("0 packages")).toBeVisible();
});

test("a mistyped full name suggests the right one, in search and on its own page", async ({ page }) => {
  await page.goto("/-/search?q=acme/mony");
  await expect(page.getByRole("link", { name: "look for acme/mony" })).toBeVisible();
  await expect(page.getByRole("link", { name: "acme/money" })).toBeVisible();

  const response = await page.goto("/acme/mony");
  expect(response?.status()).toBe(404);
  await page.getByRole("link", { name: "acme/money" }).click();
  await expect(page).toHaveURL(/\/acme\/money$/);
});

test("an organisation's page lists its packages, and a package links to it", async ({ page }) => {
  await page.goto("/acme/money");
  await page.getByRole("heading", { level: 1 }).getByRole("link", { name: "acme" }).click();
  await expect(page).toHaveURL(/\/acme$/);
  await expect(page.locator("main li")).toHaveCount(3);

  for (const [path, text] of [["/nobody", "lists no packages from nobody"], ["/Acme", "Nothing here"]] as const) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    expect(response?.headers()["content-security-policy"], path).toBeTruthy();
    await expect(page.getByText(text)).toBeVisible();
  }
});
