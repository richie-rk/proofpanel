<div align="center">

# Proofpanel

**A local two-panel grammar checker. Harper's WASM engine runs in a Web Worker, and no text ever leaves your browser.**

![Licence](https://img.shields.io/badge/licence-MIT-yellow)
![Svelte](https://img.shields.io/badge/Svelte-5-orange)
![Vite](https://img.shields.io/badge/Vite-8-646cff)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue)
![Tests](https://img.shields.io/badge/tests-36%20passed-brightgreen)
![Harper](https://img.shields.io/badge/harper.js-2.10.0-lightgrey)

</div>

---

## Why I built this

Most grammar checkers send everything you write to someone else's server and then rewrite it in a voice that is not yours. I wanted something that fixes the mistakes, leaves the voice alone and keeps the text on my own machine.

[Harper](https://github.com/automattic/harper) made that possible. It is a deterministic, rule-based grammar engine that compiles to WebAssembly, so Proofpanel is a small static site with no backend, no account and no network traffic once the page has loaded.

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Installation](#installation)
- [Usage](#usage)
- [Configuration](#configuration)
- [Testing](#testing)
- [Architecture](#architecture)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [Licence](#licence)

## Overview

Proofpanel has two panels. Type or paste on the left and every issue is underlined. The corrected text builds up on the right, ready to copy.

The checking happens in a Web Worker, so typing never blocks while Harper works. The build output is plain static files, so it can be served from any static host or opened locally.

## Features

- **Rule-based checking.** Harper is deterministic, not an AI rewriter. It fixes spelling, grammar and style while keeping your voice.
- **Live underlines.** A wavy line means Harper has a fix. A dotted line means the issue needs your judgement. Put the cursor on an underline to see why it was flagged.
- **One-pass corrected panel.** The right panel applies the first suggestion of every fixable issue in a single pass and highlights what changed. Flag-only issues stay as you wrote them.
- **Plain-text copy.** Copy gives you the corrected text with no markup.
- **Dictionary packs.** Coding, names and places, science, medical, legal and finance, and gaming terms stop being flagged as misspellings. All on by default; switch any off under **Dictionaries**. The lists are built from open word lists and published in [`dataset/`](dataset/) for other projects to reuse.
- **Your own words.** Add names and terms ahead of time, or with **Add to dictionary** on a flagged word. They stay in this browser and can be exported.
- **Dialect picker.** American, British, Australian, Canadian or Indian English. The choice is remembered in this browser.
- **Private by design.** After the page loads there are no network requests, and none go to any server but the one serving the app.
- **Cached engine.** The 16 MB WASM engine (about 8 MB compressed) is a separate file next to the app, so the browser caches it.
- **Non-blocking.** Harper runs in a Web Worker through `WorkerLinter`, so the editor stays responsive.

## Installation

### Prerequisites

- Node.js 22.12 or later
- npm

### Setup

```bash
git clone https://github.com/richie-rk/proofpanel.git
cd proofpanel
```

```bash
npm install
```

Verify the install:

```bash
npm test
```

## Usage

### Development server

```bash
npm run dev
```

Then open http://localhost:5173.

### Production build

```bash
npm run build
npm run preview
```

`npm run build` writes plain static files to `dist/`. `npm run preview` serves them locally.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Build plain static files into `dist/` |
| `npm run preview` | Serve the build locally |
| `npm test` | Run the unit tests and the Harper engine tests (Vitest) |
| `npm run check` | Type-check with svelte-check and TypeScript |

## Configuration

Proofpanel has one setting, the English dialect, chosen in the editor header.

| Dialect | Notes |
| --- | --- |
| American | Default |
| British | e.g. colour, normalise, licence |
| Australian | |
| Canadian | |
| Indian | |

The choice is stored in the browser's local storage and never leaves it. See [ADR 0007](docs/adr/0007-dialect-picker.md).

## Testing

```bash
npm test
npm run check
```

The suite has 36 tests. Pure unit tests for the span and correction logic live in `src/lib/`, and the Harper engine tests run in Node from `tests/`.

## Architecture

| Piece | Role |
| --- | --- |
| `src/lib/engine.ts` | The only file that imports `harper.js`. Turns Harper lints into plain `Issue` values and frees WASM memory |
| `src/lib/spans.ts` | Pure span arithmetic, including rebasing issues onto newer text while a check runs |
| `src/lib/correct.ts` | Pure logic that applies the first suggestion of each fixable issue in one forward pass |
| `src/lib/types.ts` | The shared `Issue`, `CheckResult` and `Segment` types |
| `src/components/` | Svelte components: editor, corrected panel, dialect picker, footer, loading screen |

Spans are UTF-16 code units throughout, which is what JavaScript string indices use. Harper's docs describe Unicode scalar values, but harper.js 2.10.0 returns UTF-16 offsets. See [ADR 0005](docs/adr/0005-spans-are-utf16.md).

The full design is in [`docs/implementation.md`](docs/implementation.md), and the decisions made since are in [`docs/adr/`](docs/adr/). Where an ADR and the implementation doc disagree, the ADR is newer.

## Contributing

Contributions are welcome. To keep things tidy:

1. Fork the repository.
2. Open an issue first to discuss the change.
3. Create a branch off `main`.
4. Add tests and run `npm test` and `npm run check`.
5. Open a pull request linked to the issue.

Three rules to keep in mind: only `src/lib/engine.ts` may import `harper.js`, `LocalLinter` must not be used under `src/` because it blocks the event loop, and the app must make no network request after the page loads. `harper.js` is pinned to exactly 2.10.0, so re-run the tests before any upgrade.

## Acknowledgements

- [Harper](https://github.com/automattic/harper) by Automattic, licensed Apache-2.0, used as an npm dependency. Proofpanel does not fork or modify Harper's code.
- The tooling: [Svelte](https://svelte.dev), [Vite](https://vite.dev), [TypeScript](https://www.typescriptlang.org) and [Vitest](https://vitest.dev).

## Licence

Released under the [MIT Licence](LICENSE). Copyright (c) 2026 richie-rk.
