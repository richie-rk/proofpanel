# 0008: Portfolio theme and Cloudflare Pages deployment

Date: 2026-11-30

## Theme

Proofpanel takes its colour tokens, type (IBM Plex Sans) and pill-shaped controls
from richykoshy.dev, so it reads as part of the same site. Tokens use CSS
`light-dark()`: with no saved choice the page follows the system theme, and the
header toggle pins `data-theme` on `<html>`, stored under `proofpanel:theme`.
A small inline script in `index.html` applies the saved theme before first paint.

The font is bundled from `@fontsource-variable/ibm-plex-sans` (OFL-1.1), not
loaded from a font CDN, to keep the rule that no request goes to any origin but
the app's own. The editor's textarea and backdrop both use `var(--font)`, so the
font swap cannot misalign the underlines.

## Deployment

The site is static `dist/` on Cloudflare Pages (project `proofpanel`), served at
`proofpanel.richykoshy.dev`. The richykoshy.dev zone is already on Cloudflare.

GitHub Actions (`.github/workflows/deploy.yml`) runs check, tests and build on
every push and pull request, and deploys with `wrangler pages deploy` only from
`main`. It needs the repository secrets `CLOUDFLARE_API_TOKEN` (Pages: Edit) and
`CLOUDFLARE_ACCOUNT_ID`. We deploy from Actions rather than Cloudflare's Git
integration so a failing test blocks the deploy.

Pages caps a single file at 25 MiB; Harper's WASM is about 16 MB. Watch that
limit when upgrading `harper.js`.
