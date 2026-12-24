import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against a built UI (`astro preview`, which runs the Worker
// in workerd; `--ignore-lock` keeps it in the foreground, even where Astro
// detects an agent) and the fake registry. Locally, PLAYWRIGHT_CHROMIUM may point at
// an installed Chromium; CI installs Playwright's own.
const chromium = process.env.PLAYWRIGHT_CHROMIUM;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://localhost:4321",
    trace: "off",
    ...(chromium ? { launchOptions: { executablePath: chromium } } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "node tests/fake-registry/server.mjs 8788",
      url: "http://localhost:8788/config.json",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npx astro build --mode test && npx astro preview --port 4321 --ignore-lock",
      url: "http://localhost:4321/",
      env: { REGISTRY_URL: "http://localhost:8788" },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
