# Proofpanel — Claude Code Implementation Doc

Oct 11, 2026 · @Richy Koshy

## Overview

Proofpanel is a local, single-page grammar checker that runs Harper's Rust engine in the browser through WebAssembly. Phase one ships one thing: a web app you start with `npm run dev`, type or paste into, and get corrected text back from, with nothing leaving the browser.

The user sees two panels side by side. The left is a live editor with red underlines on every issue Harper flags. The right is the corrected text, rebuilt in real time as they type, with a Copy button.

Harper is a deterministic, rule-based engine, not an AI rewriter. It fixes spelling, grammar (subject-verb agreement, articles, homophones) and style (redundancy, wordiness, punctuation) while preserving the writer's voice. That is a feature, and the UI should never imply otherwise.

**Non-goals for phase one**

- Deployment (Cloudflare Pages comes later; no domain, no CI)
- Docker or any server process
- File upload and download
- Per-lint accept/reject UI
- The Chrome extension (phase two)
- Accounts, analytics, telemetry, or any network call after the page loads

## Locked decisions

These are settled. Claude Code should not reopen them; anything not listed here is fair game to propose in the grill-me step.

| Area | Decision | Why |
| --- | --- | --- |
| Repo name | `proofpanel` | Says what it is: two panels, proofreading |
| Runtime | Local Vite dev server, started with `npm run dev` | Pure static app; Node is the only dependency |
| Docker | None | No system libraries, database or server process to reproduce; a container would only slow hot reload |
| Stack | Vite + Svelte 5 + TypeScript | Small bundle, reactive without a virtual DOM |
| Engine | `harper.js` from npm, using its built-in `WorkerLinter` | Runs the WASM in a Web Worker so typing never blocks; harper.js ships this, so no hand-rolled worker |
| WASM delivery | Bundled and served from the app's own origin | No CDN fetch; the app works offline after first load |
| Layout | Two panels side by side: live editor left, corrected text right | Simpler than per-lint accept/reject |
| Input | Type or paste only | File upload deferred to a later phase |
| Left panel | Underline every lint, with or without a suggestion | The writer should see everything Harper noticed |
| Right panel | Auto-apply the first suggestion of each lint that has one; leave the rest untouched | Harper flags spans, it does not emit a rewrite, so the app builds it |
| Loading | "Setting up your grammar engine" screen gates the editor, then "Your words, polished. Start typing." | WASM is several MB; never show a dead editor |
| Dialect | Harper's default, American English | Not discussed; a picker is a later-phase option |
| Attribution | Footer credits the local engine and links to `github.com/richie-rk/proofpanel`; README credits Harper (Apache-2.0, Automattic) | Harper is a dependency, not a fork |
| Deployment | Out of scope | Cloudflare Pages later; `npm run build` output must stay plain static files so that stays trivial |

## Architecture

The main thread owns only UI and pure text logic; Harper runs entirely inside the Web Worker that `WorkerLinter` creates. One module, `engine.ts`, is the only file that imports `harper.js`. It hands the rest of the app plain `Issue` records, so no component ever touches a Harper `Lint` object or WASM memory.

&#91;embedded content: request flow · main thread and Web Worker\]

Only `engine.ts` crosses the thread boundary; every component downstream sees plain `Issue[]` and `Segment[]` values.

**The three deep modules**

- `lib/engine.ts` holds the single `WorkerLinter` instance. It exposes `ready(): Promise<void>` and `check(text): Promise<CheckResult>`, and converts every lint to an `Issue` before returning.
- `lib/spans.ts` converts Harper's code-point indices to JavaScript string indices (see Harper integration). Pure, no imports.
- `lib/correct.ts` exports `applyFixes(text, issues): Segment[]`. Pure, no imports beyond types, and the most heavily tested file in the repo.

**Request flow**

1. The editor updates `text` on every keystroke.
2. A 150 ms debounce calls `engine.check(text)` with an incrementing request id.
3. The worker lints and returns; `engine.ts` normalises lints to `Issue[]`.
4. If the id is still the latest, `issues` is replaced; stale responses are dropped.
5. The underline overlay and the corrected text are both derived from `text` + `issues`, never stored separately.

**File tree**

```
proofpanel/
├── CLAUDE.md
├── CONTEXT.md
├── README.md
├── docs/adr/
├── index.html
├── package.json
├── vite.config.ts
└── src/
    ├── main.ts
    ├── App.svelte          # loading gate + two-panel layout
    ├── app.css
    ├── components/
    │   ├── LoadingScreen.svelte
    │   ├── Editor.svelte          # textarea + underline backdrop
    │   ├── CorrectedPanel.svelte  # read-only output + Copy
    │   └── Footer.svelte
    └── lib/
        ├── types.ts       # Issue, CheckResult
        ├── engine.ts      # only importer of harper.js
        ├── spans.ts
        ├── correct.ts
        └── *.test.ts      # Vitest, colocated
```

## Harper integration

Pin `harper.js` to an exact version: 2.10.0 is current, and Harper labels the package early access with an unstable API. Before writing `engine.ts`, Claude Code reads `node_modules/harper.js/dist/*.d.ts` and treats them as the source of truth over this doc.

**Setup**

```ts
import { WorkerLinter } from 'harper.js';
import { binary } from 'harper.js/binary';

const linter = new WorkerLinter({ binary });
await linter.setup(); // resolves when the WASM is compiled; drives the loading screen
```

- The package exports `binary`, `binaryInlined`, `slimBinary` and `slimBinaryInlined` as subpaths. Start with `binary`, which keeps the WASM as a separate cached file.
- If Vite cannot resolve the WASM asset in dev or build, try `optimizeDeps: { exclude: ['harper.js'] }` first, then fall back to `binaryInlined`. Record whichever wins in an ADR.
- Do not use the `slim` variants in phase one without first confirming what they leave out.
- Never use `LocalLinter` in the app. Harper's docs say it blocks the event loop and is not for the web. It is allowed in Node-side tests only.

**Lint call**

```ts
const lints = await linter.lint(text, { language: 'plaintext' });
```

The default language is `markdown`, which would skip code spans and treat `#` lines as headings. A textarea holds prose, so pass `plaintext`. Leave `dedup` at its default of true, which removes overlapping lints.

**What we read from each lint**

| Call | Returns | Used for |
| --- | --- | --- |
| `lint.span()` | `{ start, end }` in Unicode scalar values | Underline position, fix position |
| `lint.message()` | Plain-text description | Hover tooltip |
| `lint.lint_kind_pretty()` | Category name, e.g. Spelling | Tooltip label, underline colour |
| `lint.suggestions()` | `Suggestion[]`, possibly empty | Index 0 feeds the corrected panel |
| `suggestion.kind()` | `SuggestionKind`: Replace 0, Remove 1, InsertAfter 2 | Which edit to make |
| `suggestion.get_replacement_text()` | Text; empty string for Remove | The edit's content |
| `lint.free()`, `suggestion.free()` | Nothing | Release WASM memory once normalised |

**The span gotcha**

Harper's spans index Unicode scalar values; JavaScript strings index UTF-16 code units. One emoji is one scalar but two code units, so naive `text.slice(start, end)` drifts by one after every emoji. `spans.ts` walks `for (const ch of text)` once per check, building a scalar-to-code-unit offset table, and `engine.ts` converts every span through it before anything else sees it.

**Normalised types (`lib/types.ts`)**

```ts
export type Fix =
  | { type: 'replace'; text: string }
  | { type: 'remove' }
  | { type: 'insertAfter'; text: string };

export interface Issue {
  start: number;   // UTF-16 index into the checked text, inclusive
  end: number;     // UTF-16 index, exclusive
  message: string;
  category: string; // lint_kind_pretty()
  fix: Fix | null;  // first suggestion only; null when Harper offers none
}

export interface CheckResult {
  text: string;     // the exact text that was linted
  issues: Issue[];  // sorted by start ascending
}
```

`linter.applySuggestion(text, lint, suggestion)` exists but applies one fix per worker round-trip, and every edit shifts the spans after it. The app uses its own one-pass `applyFixes` instead. `applySuggestion` stays useful as a test oracle (see Testing).

## Correction engine

`applyFixes` builds the right panel in one forward pass over the original text, returning segments so changed words can be highlighted while Copy still gets a plain string. Every span refers to the original text, so walking forward and copying slices between fixes is equivalent to the back-to-front string mutation discussed earlier, with nothing ever shifting.

```ts
export interface Segment { text: string; changed: boolean }

export function applyFixes(text: string, issues: Issue[]): Segment[] {
  const out: Segment[] = [];
  let cursor = 0;
  const ordered = [...issues].sort((a, b) => a.start - b.start || a.end - b.end);
  for (const issue of ordered) {
    const { fix } = issue;
    // Flag-only lints and anything overlapping a fix already taken stay as written.
    if (!fix || issue.start < cursor) continue;
    if (fix.type === 'insertAfter') {
      push(out, text.slice(cursor, issue.end), false);
      push(out, fix.text, true);
    } else {
      push(out, text.slice(cursor, issue.start), false);
      if (fix.type === 'replace') push(out, fix.text, true);
    }
    cursor = issue.end;
  }
  push(out, text.slice(cursor), false);
  return out;
}

export const toText = (segments: Segment[]) => segments.map((s) => s.text).join('');
```

`push` drops empty strings and merges a segment into the previous one when `changed` matches.

**Rules**

1. A lint with no suggestion is underlined on the left and left untouched on the right.
2. Only the first suggestion is used; the rest are ignored in phase one.
3. When fixes overlap, the one starting first wins, and on a tie the shorter span. A skipped lint is still underlined on the left.
4. One pass only. The corrected text is never re-linted, so a fix that would unlock another fix waits for the next keystroke.
5. No tidying: whitespace, casing and punctuation change only where a Harper suggestion says so.
6. `correct.ts` imports nothing from Harper and has no side effects: same input, same output.

## UI spec

One screen with three states: loading, ready and empty, and editing. No UI library; plain Svelte components, a system font stack, and light and dark themes from `prefers-color-scheme`.

**Loading**

- Full-viewport, centred: "Setting up your grammar engine" with an indeterminate progress bar.
- Shown from first paint until `linter.setup()` resolves. The editor is not rendered behind it.
- On failure: "The grammar engine couldn't start in this browser." plus a Retry button that re-runs setup.

**Ready**

- The editor appears focused, with the placeholder "Your words, polished. Start typing."
- The right panel shows a muted "Corrections appear here."

**Layout**

- Two equal columns at 900 px and wider; stacked below that, editor first.
- Each panel has a small header: "Your text" on the left; "Corrected" plus a Copy button on the right.
- Under the panels, a status line: "4 fixed · 2 need your judgement". The second number counts flag-only and overlap-skipped lints. It has `aria-live="polite"`.

**Editor (`Editor.svelte`)**

- A native `<textarea>` layered over a backdrop `<div>` that mirrors the text and wraps each issue in a `<mark>`. The textarea has a transparent background; the backdrop's text is transparent, so only the underlines show through.
- Why not `contenteditable`: re-rendering marks inside it moves the caret and breaks undo, IME input and paste. The textarea keeps all native editing behaviour.
- Both layers must share font, size, line height, padding, letter spacing, `white-space: pre-wrap` and `overflow-wrap: break-word`, and the backdrop's `scrollTop` follows the textarea's on every scroll. A one-pixel mismatch misaligns every underline below it.
- `spellcheck="false"` on the textarea, so the browser's own squiggles don't double up with Harper's.
- Underline style: red wavy for issues Harper can fix; red dotted for flag-only ones.
- Explanation: the textarea sits on top, so the marks can't receive hover. Instead, when the caret is inside an issue, a line under the editor shows its category and message, e.g. "Spelling · Did you mean sentence?".

**Corrected panel (`CorrectedPanel.svelte`)**

- Read-only, renders the `Segment[]` from `applyFixes`, with changed segments on a soft green background.
- Copy writes `toText(segments)` with `navigator.clipboard.writeText`, so highlights never leak into the clipboard. The button reads "Copied" for 1.5 seconds.
- Recomputed whenever `text` or `issues` changes; while a check is in flight it shows the last result rather than flickering empty.

**Footer (`Footer.svelte`)**

- "Runs entirely in your browser, powered by [Harper](https://writewithharper.com), a local grammar engine."
- "Source on GitHub" linking to `https://github.com/richie-rk/proofpanel`.

## Build plan

Eight milestones, in order; each ends with a check Richy can run himself before the next one starts. Claude Code stops and reports at the end of every milestone.

1. **Grill-me gate.** Read this doc and the installed `harper.js` type definitions, then list every ambiguity or conflict before writing code, and wait for answers.
   - Done when: questions are answered and `docs/adr/0001` to `0003` record WorkerLinter over a hand-rolled worker, `plaintext` lint language, and textarea-plus-backdrop over `contenteditable`.
2. **Scaffold.** `npm create vite@latest . -- --template svelte-ts` into the current folder, keeping the milestone-1 files, then add Vitest and pin `harper.js@2.10.0` exactly. Scripts: `dev`, `build`, `preview`, `test`, `check` (svelte-check).
   - Done when: `npm run dev` serves an empty page, and `npm test` and `npm run check` both pass.
3. **Pure core, test first.** `types.ts`, `spans.ts`, `correct.ts`, written red-green-refactor against the cases in Testing.
   - Done when: every unit test listed there passes, with no Harper import in these files.
4. **Engine.** `engine.ts` with the single `WorkerLinter`, normalisation to `Issue`, `free()` after normalising, and the request-id guard. A temporary debug view logs the issues for `This are an test sentance.`
   - Done when: spans in the log match the words, the `.wasm` loads from localhost in the Network tab, and typing stays smooth while a 50 KB paste is being linted.
5. **Loading gate.** `LoadingScreen.svelte` and the loading, ready and error states in `App.svelte`.
   - Done when: with DevTools throttled to Slow 4G the loading screen shows, then the ready placeholder; a forced setup failure shows the error, and Retry recovers.
6. **Editor and underlines.** `Editor.svelte` with the backdrop layer and the caret explanation line.
   - Done when: underlines stay aligned across 50 wrapped lines, after scrolling, after an emoji, and after resizing the window; fixable and flag-only lints look different.
7. **Corrected panel.** `CorrectedPanel.svelte`, Copy, and the status line.
   - Done when: fixture sentences produce the expected corrected text, changed words are highlighted, and pasting the clipboard elsewhere gives plain text.
8. **Polish.** Responsive stacking, dark mode, `Footer.svelte`, README.
   - Done when: `npm run build && npm run preview` works, the Network tab shows no request to any origin but localhost, and the README carries the Harper attribution.

## Testing, conventions and scaffolding

The pure core is tested exhaustively in Node; the engine is tested against Harper itself; the UI is checked by hand at each milestone.

**Unit tests (Vitest, Node)**

- `spans.ts`: ASCII maps one to one; an emoji before a span shifts it by one; several emoji accumulate; a span ending at the last character; a combining accent (two scalars, two code units, no shift); CJK text (no shift); empty string.
- `correct.ts`: no issues gives one unchanged segment; replace, remove and insertAfter each work; flag-only issues are ignored; overlapping fixes keep the first; adjacent fixes (one ends where the next starts) both apply; fixes at the very start and end; unsorted input; adjacent segments merge; `toText` round-trips.

**Engine tests (Node, `LocalLinter`, tests only)**

- Oracle: for every fixable lint in a fixture paragraph, `toText(applyFixes(text, [issue]))` equals `await linter.applySuggestion(text, lint, lint.suggestions()[0])`. This proves our fix logic matches Harper's own.
- Emoji: in a sentence with a misspelling after an emoji, `text.slice(issue.start, issue.end)` equals `lint.get_problem_text()`.
- Snapshot the issues and corrected text for `This are an test sentance.` so a Harper upgrade that changes behaviour shows up as a diff.

**Working conventions**

- Karpathy principles: think before coding, simplicity first, surgical changes, goal-driven execution.
- Pocock principles: grill me before non-trivial code; red-green-refactor for everything in `lib/`; zoom out before touching unfamiliar code; deep modules over a ball of mud.
- The human owns interfaces: `types.ts` and the public API of `engine.ts` change only after Richy agrees.
- Comments explain why, not what. Flag the non-obvious: span units, backdrop alignment, why `WorkerLinter`. No docstrings on trivial helpers.

**Files Claude Code scaffolds in milestone 1**

- `CLAUDE.md`: one-line purpose, the five scripts, the hard rules (only `engine.ts` imports `harper.js`; no `LocalLinter` under `src/`; `correct.ts` stays pure; installed `.d.ts` files beat this doc), the milestone stop rule, and the comment standard. Short and behavioural.
- `CONTEXT.md`: glossary of Lint, Issue, Fix, Segment, Span (scalar vs code unit), flag-only issue, check, corrected panel.
- `docs/adr/`: 0001 WorkerLinter, 0002 `plaintext` language, 0003 textarea plus backdrop; 0004 WASM variant, written during milestone 4.
- `docs/implementation.md`: this doc, exported to Markdown, so every session can re-read it.

**Attribution (README, "Credits")**

Proofpanel uses [Harper](https://github.com/automattic/harper) by Automattic, licensed Apache-2.0, as an npm dependency. It does not fork or modify Harper's code.

**Open questions**

- Proofpanel's own licence: not yet chosen.
- Dialect: American English by default; switch now if British spelling should be the default.

**Handoff:** save this doc as `docs/implementation.md` in an empty `proofpanel` folder, then tell Claude Code: "Read docs/implementation.md and start milestone 1."

## Sources

- [Introduction to harper.js](https://writewithharper.com/docs/harperjs/introduction)
- [Linting with harper.js](https://writewithharper.com/docs/harperjs/linting)
- [Spans](https://writewithharper.com/docs/harperjs/spans)
- [Using a CDN](https://writewithharper.com/docs/harperjs/CDN)
- [Lint class](https://writewithharper.com/docs/harperjs/ref/harper.js.lint.html), [Suggestion class](https://writewithharper.com/docs/harperjs/ref/harper.js.suggestion.html), [SuggestionKind](https://writewithharper.com/docs/harperjs/ref/harper.js.suggestionkind.html), [LintOptions](https://writewithharper.com/docs/harperjs/ref/harper.js.lintoptions.html)
- [harper.js 2.10.0 on npm](https://www.npmjs.com/package/harper.js)
