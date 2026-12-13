# Bynk packages

The web UI for the first-party Bynk registry, at
[packages.bynk-lang.dev](https://packages.bynk-lang.dev): find a package, read
what it does and needs, and manage your organisations. The registry itself is
[`bynk-lang/registry`](https://github.com/bynk-lang/registry); what it needed
for this UI is tracked in
[bynk-lang/registry#36](https://github.com/bynk-lang/registry/issues/36).

**The registry never depends on this site.** It holds no data of its own and
no secrets: public pages are rendered on the server from the registry's public
reads, and signed-in pages call the registry from the browser with the
registry's own session cookie.

## Developing

Node 22 or later.

```bash
npm install
npm run fake-registry          # a fake registry on http://localhost:8788
npm run dev                    # the UI on http://localhost:4321, reading it
```

`REGISTRY_URL` points the UI at another registry, such as staging
(`https://registry-staging.bynk-lang.dev`, which grants `localhost:5173` and
`localhost:8787` credentialed access).

| Command | What |
|---|---|
| `npm run check` | Type checks (`astro check`) |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End-to-end and accessibility tests (Playwright and axe), against a build and the fake registry |
| `npm run build` | The Worker, into `.cloudflare/` and `dist/` |

## Layout

| Path | What |
|---|---|
| `src/pages/` | Routes |
| `src/layouts/Base.astro` | The page frame: header, skip link, footer |
| `src/components/` | Components; `BynkMark` is the design system's mark |
| `src/styles/tokens.css` | The Bynk Playground design system's tokens (an interim copy, see below) |
| `src/middleware.ts`, `src/lib/csp.ts` | The security headers every response carries |
| `public/theme.js` | Sets the theme before first paint (no inline script, for the CSP) |
| `public/fonts/` | JetBrainsMono Nerd Font (OFL), from the design system |
| `cloudflare.config.ts` | The Worker per mode: `staging`, `production`, or local |
| `tests/fake-registry/` | A fake registry with the real one's CORS rules |
| `tests/unit/`, `tests/e2e/` | Vitest and Playwright tests |

## Design

Branding and styling follow the **Bynk Playground** design system, shared with
the docs site. Dark is the default theme; light is first-class. One amber fill
per screen; `mono` for everything the compiler touches; no inline scripts or
styles (the CSP forbids them).

`src/styles/tokens.css` is a copy of the design system's tokens until
`@bynk-lang/site-theme` (a Starlight plugin on GitHub Packages, used by the
docs site) exposes them for a plain Astro site. Change a value in the design
system first.

## Security

Every response carries a strict Content-Security-Policy (`script-src 'self'`,
`style-src 'self'`, `connect-src` only this site and the registry), HSTS,
`nosniff`, a referrer policy and a permissions policy. The site sets no cookies
and runs no analytics. See [SECURITY.md](SECURITY.md) to report a problem.

## Deploying

By hand only, with the **Deploy** workflow: staging from any ref, production
from a release tag. See the workflow's header for the environments and secrets
it needs.

## Licence

MIT or Apache-2.0, at your option.
