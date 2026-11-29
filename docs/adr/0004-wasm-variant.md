# 0004. Load Harper's `binary` variant once, and share it with the worker

- Status: accepted (milestone 4)
- Date: 2026-10-11

## Context

harper.js 2.10.0 ships four binary entry points: `binary` and `slimBinary`, which point at a separate `.wasm` file, and `binaryInlined` and `slimBinaryInlined`, which embed it as a base64 data URL in a 21 MB JavaScript module. The full WASM is 16.2 MB (8.2 MB gzipped). The slim one is 15.9 MB, which is no meaningful saving for unknown omissions.

What happened with `binary` as-is:

- **Vite resolves it with no extra config.** In dev, Vite 8.3 pre-bundles harper.js and still points the asset at `/node_modules/harper.js/dist/harper_wasm_bg.wasm`. In a build it is emitted as `assets/harper_wasm_bg-[hash].wasm`. Neither the doc's `optimizeDeps.exclude` fallback nor `binaryInlined` was needed.
- **Each thread fetches the file itself.** `WorkerLinter`'s main-thread serialiser loads the module, and so does the worker. In dev, the full binary also side-loads `harper_wasm_slim_bg.wasm` on both threads, because harper.js derives that URL by string replacement. That is up to 64 MB on a first visit.
- **A failed load inside the worker is swallowed.** The worker never replies, so `WorkerLinter.setup()` never settles and an error screen could never appear.
- **Node can't load `binary` on Windows.** harper.js turns the file URL into `C:\C:\...` and fails with ENOENT. A space in the path would break it on any OS.

## Decision

- The app uses `binary`, and only for its URL.
- `engine.ts` fetches that URL once on the main thread, where a network error or HTTP failure rejects. It wraps the bytes in a Blob typed `application/wasm` and builds the binary module from the Blob's object URL with `createBinaryModuleFromUrl(url, 'full')`.
- Both threads compile from that in-memory copy in parallel. Setup awaits the main thread's compile alongside `WorkerLinter.setup()`, so a broken binary rejects instead of hanging.
- The object URL is revoked once setup finishes. harper.js memoises the loaded module per thread and never fetches the URL again, including on `setDialect`.
- Each attempt, including Retry, builds a fresh binary module and `WorkerLinter`, because harper.js caches a failed load on the module object forever.
- The Node engine tests use `binaryInlined`.

## Consequences

- One network request for the WASM, always to the app's own origin. It is HTTP-cached like any other asset, so later loads come from cache.
- No slim side-load. A blob URL doesn't contain `harper_wasm_bg.wasm`, so harper.js never derives the slim URL. The production build's hashed filename skips it as well.
- The worker never touches the network, so the one remaining way setup can hang is a worker that fails to start at all.
- Measured on localhost with a warm cache: about 2.5 s from start to ready. Fetch and Blob take about 0.3 s, and the rest is the worker compiling and Harper building its dictionary in parallel with the main-thread compile, which takes about 0.4 s. A first visit adds the 16 MB download (8.2 MB if the host compresses it).
- Lint speed, for reference: a short paragraph checks in about 5 ms. A 50 KB document with about 2,800 lints takes about 0.43 s in Node and about 1.8 s in the automated test Chrome. The same 1.8 s shows up with `LocalLinter` on the main thread, so it is Harper's speed in that session, not the worker round trip. The round trip's JSON costs about 15 ms.
