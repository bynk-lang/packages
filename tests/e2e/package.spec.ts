import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const REGISTRY = "http://localhost:8788";

/** Every console error, CSP violations included. */
function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

const tab = (page: Page, name: string) => page.getByRole("tab", { name });

test("a package page leads with the version to use, and shows its readme", async ({ page }) => {
  const errors = watchConsole(page);
  const response = await page.goto("/acme/money");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["cache-control"]).toBe("public, max-age=60, stale-while-revalidate=300");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/acme\/money\s+1\.2\.0/);
  await expect(page.locator("[data-install]")).toHaveText('money = { package = "acme/money", version = "^1.2.0" }');
  await expect(page.getByText('bynk add "acme/money@^1.2.0"')).toBeVisible();

  // From the archive, once its checksum matched.
  await expect(page.getByText("Money and currency commons", { exact: true })).toBeVisible();
  await expect(page.getByText("MIT OR Apache-2.0", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "github.com/acme/money" })).toHaveAttribute("href", "https://github.com/acme/money");
  await expect(page.getByRole("heading", { name: "Money", exact: true })).toBeVisible();
  await expect(page.getByText("This is version 1.2.0.")).toBeVisible();
  const logo = page.getByRole("img", { name: "The logo" });
  await expect(logo).toHaveAttribute("src", /^blob:/);
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(8);
  await expect(page.getByRole("link", { name: "guide", exact: true })).toHaveAttribute(
    "href",
    "https://github.com/acme/money/blob/HEAD/docs/guide.md",
  );
  expect(errors).toEqual([]);
});

test("the line for bynk.toml can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/acme/money");
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied to the clipboard");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('money = { package = "acme/money", version = "^1.2.0" }');
});

test("tabs work with the pointer, the keyboard and the address", async ({ page }) => {
  await page.goto("/acme/money");
  await tab(page, "Versions").click();
  await expect(page).toHaveURL(/#versions$/);
  await expect(page.getByRole("tabpanel")).toHaveCount(1);
  const rows = page.getByRole("row");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(3)).toContainText("Yanked");
  await expect(rows.nth(2)).toContainText("GitHub Actions in acme/money");
  await expect(rows.nth(4)).toContainText("about");

  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Dependencies")).toBeFocused();
  await expect(page.getByRole("link", { name: "globex/rounding" })).toBeVisible();

  await page.goto("/acme/money#files");
  await page.reload();
  await expect(tab(page, "Files")).toHaveAttribute("aria-selected", "true");
  await page.locator("summary", { hasText: "bynk.toml" }).click();
  await expect(page.getByText('name = "acme/money"')).toBeVisible();
});

test("a file is coloured, and stays the file it was", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  await page.goto("/acme/tokens#files");
  await page.locator("summary", { hasText: "src/tokens.bynk" }).click();
  const file = page.locator("[data-file-list] pre");
  await expect(file.locator(".syn-keyword").first()).toHaveText("adapter");
  await expect(file.locator(".syn-string").first()).toContainText("./tokens.binding.ts");
  expect(await file.textContent()).toMatch(/^adapter tokens \{\n\tbinding "[^"]+" requires/);
  expect(problems).toEqual([]);
});

test("a file is still shown when its colours can't be", async ({ page }) => {
  await page.route(/highlight/, (route) => route.abort());
  await page.goto("/acme/tokens#files");
  await page.locator("summary", { hasText: "src/tokens.bynk" }).click();
  await expect(page.locator("[data-file-list] pre")).toContainText("adapter tokens {");
});

test("a version's page pins that version and shows its checksum", async ({ page }) => {
  await page.goto("/acme/money/1.0.0");
  await expect(page.locator("[data-install]")).toHaveText('money = { package = "acme/money", version = "=1.0.0" }');
  await expect(page.getByText(/^sha256-/)).toBeVisible();
  await expect(page.getByRole("link", { name: "1.2.0" }).first()).toBeVisible();
  await expect(page.getByText("This is version 1.0.0.")).toBeVisible();
});

test("a package without a readme says so, and lists its npm requirement", async ({ page }) => {
  await page.goto("/acme/tokens");
  await expect(page.getByText("This version has no readme.")).toBeVisible();
  await tab(page, "Dependencies").click();
  await expect(page.getByText("jose", { exact: true })).toBeVisible();
});

test("a package that lists experimental features names them", async ({ page }) => {
  await page.goto("/acme/tokens");
  const gates = page.locator("[data-gates]");
  await expect(gates.getByRole("listitem")).toHaveText(["bynk.crypto", "bynk.actor.ApiKey"]);
  await expect(gates.getByRole("link", { name: "allow these" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto("/acme/money");
  await expect(page.locator("[data-files-tab]")).toBeVisible();
  await expect(gates).toBeHidden();
});

test("a yanked version isn't offered", async ({ page }) => {
  await page.goto("/acme/retired");
  await expect(page.getByText("Every version of this package was yanked.")).toBeVisible();
  await expect(page.locator("[data-install]")).toHaveCount(0);
});

test("a withdrawn version gives the reason as text and nothing to download", async ({ page }) => {
  const errors = watchConsole(page);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/mallory/widget/1.0.1");
  await expect(page.getByText("The registry withdrew this version.")).toBeVisible();
  await expect(page.getByText("<script>alert(1)</script> confirmed malware")).toBeVisible();
  await expect(page.locator("[data-install]")).toHaveCount(0);
  expect(requests.filter((url) => url.startsWith(REGISTRY))).toEqual([]);
  expect(errors).toEqual([]);
});

test("hostile text in a package stays text", async ({ page }) => {
  const errors = watchConsole(page);
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!/^(http:\/\/localhost:|blob:)/.test(request.url())) outside.push(request.url());
  });
  await page.goto("/mallory/widget");
  await expect(page.getByText("<img src=x onerror=alert(1)>", { exact: true })).toBeVisible();
  await expect(page.getByText("<b>free</b>")).toBeVisible();
  await expect(page.getByText("[Image: remote tracker]")).toBeVisible();
  await expect(page.locator("[data-repository]")).toBeHidden();
  await expect(page.locator("[data-gates]")).toBeHidden();
  await expect(page.locator("[data-readme] :is(script, iframe, img)")).toHaveCount(0);
  await page.getByText("click me").click();
  expect(await page.evaluate(() => "pwned" in window)).toBe(false);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test("an entry that can't be read is shown as such", async ({ page }) => {
  await page.goto("/broken/lines#versions");
  await expect(page.getByRole("row", { name: /1\.0\.2/ })).toContainText("Couldn't be read");
  await page.goto("/broken/lines/1.0.2");
  await expect(page.getByText("This version could be read.")).toHaveCount(0);
  await expect(page.getByText("This version couldn't be read.")).toBeVisible();
});

test("nothing is shown from an archive that isn't the one signed", async ({ page }) => {
  await page.goto("/broken/archive");
  await expect(page.getByText("doesn't match its checksum")).toBeVisible();
  await expect(page.getByText("Tampered")).toHaveCount(0);
  await expect(tab(page, "Files")).toHaveCount(0);
});

test("what doesn't exist is a 404, and a registry in trouble is a 503", async ({ page }) => {
  for (const [path, status, text] of [
    ["/acme/nothing", 404, "no package with this name"],
    ["/acme/money/9.9.9", 404, "no version 9.9.9"],
    ["/acme/money/1.2.0/more", 404, "Nothing here"],
    ["/Acme/money", 404, "Nothing here"],
    ["/-/nothing", 404, "Nothing here"],
    ["/unavailable/money", 503, "The registry isn't answering"],
  ] as const) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(status);
    expect(response?.headers()["content-security-policy"], path).toBeTruthy();
    await expect(page.getByText(text)).toBeVisible();
  }
});

test("searching for a full name goes to the package", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Package or organisation").fill("acme/money");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/acme\/money$/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("everything but the archive's contents is there", async ({ page }) => {
    await page.goto("/acme/money");
    await expect(page.locator("[data-install]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy" })).toHaveCount(0);
    // Playwright's text matching passes over a noscript.
    expect(await page.locator("noscript").innerHTML()).toContain("needs JavaScript");
    await expect(page.getByRole("cell", { name: "The registry's operator" })).toBeVisible();
    await expect(page.getByRole("link", { name: "globex/rounding" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Files" })).toHaveCount(0);
  });
});

test("the page loads under 50 kB of script before the readme's own", async ({ page }) => {
  let bytes = 0;
  // A package without a readme never asks for the readme's code.
  page.on("response", async (response) => {
    if (response.request().resourceType() === "script") bytes += (await response.body()).length;
  });
  await page.goto("/acme/tokens");
  await expect(page.getByText("This version has no readme.")).toBeVisible();
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(50_000);
});

for (const theme of ["dark", "light"] as const) {
  for (const path of ["/acme/money", "/acme/money#versions", "/acme/tokens#dependencies", "/acme/money/1.0.0#files", "/mallory/widget/1.0.1", "/unavailable/money"]) {
    test(`${path} has no accessibility violations (${theme})`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("bynk-theme", value), theme);
      await page.goto(path);
      if (path.startsWith("/acme/tokens")) await expect(page.locator("[data-gates]")).toBeVisible();
      if (path.startsWith("/acme/money")) await expect(page.locator("[data-files-tab]")).toBeVisible();
      if (path === "/acme/money") await expect(page.getByRole("img", { name: "The logo" })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations).toEqual([]);
    });
  }
  test(`coloured files have no accessibility violations (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("bynk-theme", value), theme);
    await page.goto("/acme/tokens#files");
    for (const summary of await page.locator("[data-file-list] summary").all()) await summary.click();
    await expect(page.locator("[data-file-list] pre:has(span)")).toHaveCount(await page.locator("[data-file-list] pre").count());
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations).toEqual([]);
  });
}
