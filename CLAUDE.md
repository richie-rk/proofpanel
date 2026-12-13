# Proofpanel

A local two-panel grammar checker: Harper's WASM engine runs in a Web Worker, and no text leaves the browser.

## Scripts

- `npm run dev`: Vite dev server on localhost
- `npm run build`: plain static files in `dist/`
- `npm run preview`: serve `dist/` locally
- `npm test`: Vitest, once (pure unit tests in `src/lib/`, Harper engine tests in `tests/`)
- `npm run check`: svelte-check plus TypeScript
- `npm run build:dictionaries`: rebuild `dataset/` from `dictionaries/sources.json` (several minutes; `--no-prune` skips the Harper pass)
- `npx wrangler deploy`: publish `dist/` to proofpanel.richykoshy.dev (CI does this on every push to `main`)

## Hard rules

- Under `src/`, only `src/lib/engine.ts` imports `harper.js`. Everything else sees plain `Issue`, `CheckResult` and `Segment` values, never a Harper `Lint` or WASM memory.
- No `LocalLinter` under `src/`. It blocks the event loop. It is allowed only in the Node engine tests in `tests/`.
- `src/lib/correct.ts` and `src/lib/spans.ts` stay pure: no imports beyond types, no side effects.
- The installed `node_modules/harper.js/dist/*.d.ts`, and Harper's observed behaviour, beat `docs/implementation.md`. `harper.js` is pinned to exactly 2.10.0; re-read the types and rerun `npm test` before any upgrade.
- `src/lib/types.ts` and the public API of `engine.ts` (`ready`, `check`, `setDialect`) change only after Richy agrees.
- No network request after the page loads, and none to any origin but the app's own.

## Working rhythm

- Read `docs/implementation.md`, `CONTEXT.md` and `docs/adr/` before non-trivial work. Where an ADR and the implementation doc disagree, the ADR is newer.
- Work milestone by milestone. Stop and report at the end of each one with a check Richy can run, unless Richy says to run straight through.
- Red-green-refactor for everything in `src/lib/`.
- Record any decision that changes the design as a new `docs/adr/NNNN-*.md`.

## Comments

Explain why, not what. Flag the non-obvious: span units, backdrop alignment, why `WorkerLinter`, why the main thread also loads the WASM. No docstrings on trivial helpers.
