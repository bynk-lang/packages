// @ts-check
import { defineConfig, envField } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

// The registry web UI (bynk-lang/registry#36): an Astro site on its own
// Cloudflare Worker. Public pages are rendered on the server from the
// registry's public reads; signed-in pages call the registry from the browser.
// The Worker holds no secrets, no session and no state.
export default defineConfig({
  site: "https://packages.bynk-lang.dev",
  output: "server",
  adapter: cloudflare({ imageService: "passthrough" }),
  // No Astro sessions: the only session is the registry's own cookie, which
  // this Worker never sees. Without this the adapter provisions a KV namespace.
  session: false,
  // Pages set their own security headers (src/middleware.ts); Astro's
  // automatic inline scripts would break the CSP, so keep scripts external.
  build: { inlineStylesheets: "never" },
  // Vite would otherwise put scripts under 4 kB into the page.
  vite: { build: { assetsInlineLimit: 0 } },
  env: {
    schema: {
      // The registry this UI reads, per environment (wrangler.jsonc).
      REGISTRY_URL: envField.string({
        context: "server",
        access: "public",
        default: "https://registry.bynk-lang.dev",
        url: true,
      }),
    },
  },
});
