import { bindings, defineConfig } from "cf/config";

// The UI's Worker, per mode: `cf deploy --mode staging` or `--mode production`
// (the deploy workflow), and the defaults for `astro dev` and the tests.
// Custom domains are attached by hand in the Cloudflare dashboard, as for the
// registry (spec, "Delivery"): packages-staging.bynk-lang.dev and
// packages.bynk-lang.dev.
const registries: Record<string, string> = {
  production: "https://registry.bynk-lang.dev",
  staging: "https://registry-staging.bynk-lang.dev",
};

export default defineConfig((ctx) => {
  const deployed = ctx.mode === "production" || ctx.mode === "staging";
  return {
    worker: {
      name: deployed ? `packages-${ctx.mode}` : "packages-dev",
      compatibilityDate: "2026-12-01",
      compatibilityFlags: ["nodejs_compat"],
      // Off workers.dev: each environment answers only on its custom domain,
      // the only origin the registry lets sign in. Preview URLs follow suit.
      workersDev: false,
      env: {
        // Local development and the tests read a fake registry
        // (`npm run fake-registry`), unless REGISTRY_URL says otherwise.
        REGISTRY_URL: bindings.text(
          (ctx.mode && registries[ctx.mode]) ?? process.env.REGISTRY_URL ?? "http://localhost:8788",
        ),
      },
    },
  };
});
