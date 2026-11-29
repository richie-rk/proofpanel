# 0001. Use harper.js's WorkerLinter, not a hand-rolled worker

- Status: accepted
- Date: 2026-10-11

## Context

Harper's lint call is synchronous WASM. Measured in Node against harper.js 2.10.0, a 50 KB document takes about 430 ms and produces about 2,800 lints. On the main thread that would freeze typing.

harper.js ships two linters:

- `LocalLinter` runs in the current JavaScript context. Its docs say it blocks the event loop and is not meant for the web.
- `WorkerLinter` runs Harper in a dedicated Web Worker. The worker script is inlined as a Blob, so Vite has no worker file to resolve.

## Decision

The app uses a single `WorkerLinter`, owned by `src/lib/engine.ts`. There is no hand-rolled worker, and no `LocalLinter` anywhere under `src/`. Node-side engine tests in `tests/` may use `LocalLinter`.

## Consequences

- Linting runs off the main thread, so typing never waits for Harper.
- `WorkerLinter` sends lints back as JSON and rebuilds them on the main thread with `Lint.from_json`. The main thread therefore also downloads and compiles the WASM module, though it never lints. Rebuilding and normalising 2,800 lints took about 18 ms in Node.
- `WorkerLinter` answers requests strictly one at a time and in order, so `engine.ts` coalesces checks (ADR 0006).
- If the WASM fails to load inside the worker, the failure is swallowed and `setup()` never settles. `engine.ts` loads the module on the main thread first, where a failure does reject (ADR 0004).
- If Harper ever panics mid-lint, the worker never replies and later checks wait forever. This is an accepted risk for phase one.
