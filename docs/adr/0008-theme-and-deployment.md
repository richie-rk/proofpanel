# 0008: Portfolio theme and Cloudflare Pages deployment

Date: 2026-11-30

## Theme

Proofpanel takes its colour tokens (but not the background glows: the page
background is flat, so dark stays dark), type (IBM Plex Sans) and pill-shaped controls
from richykoshy.dev, so it reads as part of the same site. Tokens use CSS
`light-dark()`: with no saved choice the page follows the system theme, and the
header toggle pins `data-theme` on `<html>`, stored under `proofpanel:theme`.
A small inline script in `index.html` applies the saved theme before first paint.

The font is bundled from `@fontsource-variable/ibm-plex-sans` (OFL-1.1), not
loaded from a font CDN, to keep the rule that no request goes to any origin but
the app's own. The editor's textarea and backdrop both use `var(--font)`, so the
font swap cannot misalign the underlines.

## Deployment

The site is static `dist/` served by Cloudflare Workers static assets (a Worker
named `proofpanel` with no script) at `proofpanel.richykoshy.dev`. Wrangler 4
now routes new Pages projects to Workers, so we use Workers directly;
`wrangler.jsonc` holds the assets directory and the custom domain, and Cloudflare
creates the DNS record on deploy (the richykoshy.dev zone is already there).
`public/_headers` sets long caching on the content-hashed `/assets/*` and a
Content-Security-Policy that limits every fetch, script, worker and font to the
app's own origin. That enforces the no-third-party-requests rule in the browser:
the zone auto-injects Cloudflare Web Analytics, and the CSP blocks it.

GitHub Actions (`.github/workflows/deploy.yml`) runs check, tests and build on
every push and pull request, and runs `wrangler deploy` only from `main`, so a
failing test blocks the deploy. It needs the repository secrets
`CLOUDFLARE_API_TOKEN` ("Edit Cloudflare Workers" template, scoped to the
richykoshy.dev zone) and `CLOUDFLARE_ACCOUNT_ID`; until the token exists the
deploy step is skipped. A manual `npx wrangler deploy` after `npm run build`
does the same from a laptop.

Workers static assets cap a single file at 25 MiB; Harper's WASM is about 16 MB.
Watch that limit when upgrading `harper.js`.

The FAQ is a separate static page at `/faq/` (`faq/index.html`, a second Vite
input). It never loads the engine, so it renders instantly and crawlers read it
in full; `src/faq.ts` adds only the font, styles and theme toggle.
