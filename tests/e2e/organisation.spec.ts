import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function manage(page: Page, org: string): Promise<void> {
  await page.goto(`/-/account/orgs/${org}`);
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
  await expect(page.locator("[data-account-view]")).not.toHaveAttribute("aria-busy");
}

const section = (page: Page, title: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const said = (page: Page) => page.getByRole("status");
const answer = (page: Page, button: string) => page.getByRole("dialog").getByRole("button", { name: button }).click();

test("a token is shown once, and the page holds on to it until it's saved", async ({ page }) => {
  await manage(page, "acme");
  const tokens = section(page, "Publish tokens");
  await expect(tokens.locator(".rows li")).toHaveCount(2);
  await expect(tokens.locator(".rows li").nth(1)).toContainText("Minted by Other--Person.");
  await expect(tokens.locator(".rows li").nth(1)).toContainText("Soon");

  await tokens.getByText("Mint a token").click();
  await tokens.getByLabel("Note").fill("new laptop");
  await tokens.getByRole("button", { name: "Mint token" }).click();
  await expect(said(page)).toHaveText("Minted. Copy the token now: it isn't shown again.");
  await expect(page.getByLabel("New token")).toContainText("bynk_made-up-");
  await expect(tokens.locator(".rows li")).toHaveCount(3);

  // Leaving asks first; another change on the page doesn't lose it.
  const asked = page.waitForEvent("dialog");
  void page.goto("/").catch(() => {});
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await tokens.getByRole("button", { name: "Revoke laptop", exact: true }).click();
  await answer(page, "Revoke");
  await expect(tokens.locator(".rows li")).toHaveCount(2);
  await expect(page.getByLabel("New token")).toBeVisible();

  await page.getByRole("button", { name: "I've saved it" }).click();
  await expect(page.getByLabel("New token")).toHaveCount(0);
  await page.goto("/");
  await expect(page).toHaveURL("/");
});

test("a new token survives the page failing to read the organisation again", async ({ page }) => {
  await manage(page, "acme");
  await page.route("**/_/account/orgs/acme", (route) => route.abort());
  const tokens = section(page, "Publish tokens");
  await tokens.getByText("Mint a token").click();
  await tokens.getByLabel("Note").fill("laptop");
  await tokens.getByRole("button", { name: "Mint token" }).click();
  await expect(page.getByRole("alert")).toContainText("isn't answering");
  await expect(page.getByLabel("New token")).toBeVisible();
});

test("a second new token doesn't take the first one's place", async ({ page }) => {
  await manage(page, "acme");
  for (const count of [1, 2]) {
    await page.getByText("Mint a token").click();
    await page.getByLabel("Note").fill(`token ${count}`);
    await page.getByRole("button", { name: "Mint token" }).click();
    await expect(page.getByLabel("New token")).toHaveCount(count);
  }
  await page.getByRole("button", { name: "I've saved it" }).first().click();
  await page.getByRole("button", { name: "I've saved it" }).click();
  // Nothing is left to lose, so nothing asks.
  await page.goto("/");
  await expect(page).toHaveURL("/");
});

test("removing asks first, and Cancel changes nothing", async ({ page }) => {
  await manage(page, "acme");
  const members = section(page, "Members");
  await members.getByRole("button", { name: "Remove Other--Person" }).click();
  await expect(page.getByRole("dialog", { name: "Remove Other--Person?" })).toContainText("stop working at once");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Cancel" })).toBeFocused();
  await answer(page, "Cancel");
  await expect(members.locator(".rows li")).toHaveCount(3);
  await members.getByRole("button", { name: "Remove Other--Person" }).click();
  await answer(page, "Remove");
  await expect(said(page)).toHaveText("Removed Other--Person.");
  await expect(said(page)).toBeFocused();
  await expect(members.locator(".rows li")).toHaveCount(2);
  // The owner can't be removed.
  await expect(members.getByRole("button", { name: "Remove Example--Person" })).toHaveCount(0);
});

test("members and teams are added, and a refusal is shown where it happened", async ({ page }) => {
  await manage(page, "acme");
  const members = section(page, "Members");
  await members.getByText("Add a member").click();
  await members.getByLabel("Member").fill("nobody");
  await members.getByRole("button", { name: "Add" }).click();
  await expect(members.getByRole("alert")).toHaveText("GitHub has no user `nobody`.");
  await members.getByLabel("Member").fill("Third--Person");
  await members.getByRole("button", { name: "Add" }).click();
  await expect(said(page)).toHaveText("Added Third--Person.");
  await members.getByText("Add a team").click();
  await members.getByLabel("Team", { exact: true }).fill("docs");
  await members.getByRole("button", { name: "Add" }).click();
  await expect(said(page)).toHaveText("Added the team docs.");
  await expect(members.locator(".rows li")).toHaveCount(5);
});

test("a workflow can be trusted, and comes with the file to use", async ({ page }) => {
  await manage(page, "acme");
  const trusted = section(page, "Trusted publishers");
  await trusted.getByText("Workflow to use").click();
  await expect(trusted.getByLabel("Workflow for acme/money")).toContainText('environment: "release"');
  await trusted.getByText("Trust a workflow").click();
  await trusted.getByLabel("Repository").fill("acme/geo");
  await trusted.getByRole("button", { name: "Trust it" }).click();
  await expect(said(page)).toHaveText("acme/geo can now publish.");
  await expect(trusted.locator(".rows li").nth(1)).toContainText("in any environment");
  await trusted.getByRole("button", { name: "Remove acme/geo" }).click();
  await expect(page.getByRole("dialog")).toContainText("up to 15 minutes");
  await answer(page, "Remove");
  await expect(trusted.locator(".rows li")).toHaveCount(1);
});

test("holding a name asks first; releasing it doesn't", async ({ page }) => {
  await manage(page, "acme");
  await page.getByRole("button", { name: "Hold the name" }).click();
  await answer(page, "Hold");
  await expect(said(page)).toHaveText("acme is held.");
  await page.getByRole("button", { name: "Release the name" }).click();
  await expect(said(page)).toHaveText("acme is released.");
});

test("a member sees the page without what only an owner can do", async ({ page }) => {
  await manage(page, "globex");
  await expect(page.getByText("Other--Person owns this name; you are a member.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Revoke mine" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Revoke shared" })).toHaveCount(0);
  await expect(page.getByText("Mint a token")).toBeVisible();
  for (const text of ["Add a member", "Add a team", "Trust a workflow", "Hold the name"]) {
    await expect(page.getByText(text)).toHaveCount(0);
  }
});

test("trouble with the GitHub account is explained, with a way out", async ({ page }) => {
  await manage(page, "uninstalled");
  await expect(page.getByText("GitHub App is no longer installed")).toBeVisible();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(said(page)).toHaveText("Checked with GitHub.");
  await expect(page.getByText("GitHub App is no longer installed")).toHaveCount(0);

  await page.goto("/-/account/orgs/unbound");
  await page.getByRole("button", { name: "Tie it to GitHub" }).click();
  await expect(said(page)).toHaveText("Tied to its GitHub account.");
});

test("a name that isn't yours can be taken over only when GitHub says so", async ({ page }) => {
  await manage(page, "bigco");
  await expect(page.getByText("You aren't a member")).toBeVisible();
  await page.getByRole("button", { name: "Take it over" }).click();
  await expect(page.getByRole("alert")).toContainText("No such organisation");
  await page.goto("/-/account/orgs/lapsed");
  await page.getByRole("button", { name: "Take it over" }).click();
  await expect(said(page)).toHaveText("You now own lapsed. Look over its members.");
});

test("a name that can't exist is not found", async ({ page }) => {
  expect((await page.goto("/-/account/orgs/Not%20a%20name"))?.status()).toBe(404);
});

for (const theme of ["dark", "light"] as const) {
  test(`the organisation page has no accessibility violations (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("bynk-theme", value), theme);
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations).toEqual([]);
    };
    await manage(page, "acme");
    for (const summary of await page.locator("summary").all()) await summary.click();
    // The workflow scrolls in its own box, and never widens the page.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await check();
    await page.getByLabel("Note").fill("laptop");
    await page.getByRole("button", { name: "Mint token" }).click();
    await expect(page.getByLabel("New token")).toBeVisible();
    await check();
    await page.getByRole("button", { name: "Hold the name" }).click();
    await check();
  });
}
