# 0014: Loading packs, the Dictionaries dialog and personal words

Date: 2026-12-13

## Context

All packs are on by default, but none of them should slow the first paint or
the first check, and the app's rule is no request to any origin but its own.

## Decision

- `src/lib/wordlists.ts` owns loading and settings, with a plain
  `subscribe()` so both Svelte and Word mode's React proofreader listen.
- Packs load once Harper is ready and the browser is idle, like the Word
  chunk, from the app's own origin: first `manifest.json` (revalidated every
  visit), then each enabled pack file for the current dialect, smallest
  first, so the small packs land before the large Science pack. Until a file
  arrives its words are simply flagged.
- Pack files are fetched as `<file>?v=<content hash>` and served with a
  one-year immutable cache (`public/_headers`), so a rebuilt file is a new URL.
- Dialects map to spelling variants: American and Canadian load US files;
  British, Australian and Indian load British ones.
- A "Dictionaries" button in the masthead opens a native `<dialog>`: one
  switch per pack (a native checkbox drawn as a switch), and the personal
  dictionary. No component library: it uses the same tokens as the rest of
  the app.
- Personal words can be added ahead of time (typed or pasted, split on
  newlines, commas and spaces) or with "Add to dictionary" on a flagged
  spelling issue, in both Inline mode and Word mode. They match exactly as
  typed, and can be removed, exported and imported as a .txt file.
- Settings live in localStorage (`proofpanel:dictionaries-off` stores the
  packs switched off, so a pack added later starts on;
  `proofpanel:personal-words`), wrapped in try/catch: with storage blocked the
  choices last the visit.
- The footer links to `dataset/CREDITS.md` on GitHub, and the dialog links to
  it too.

## Consequences

- With every pack on, a first visit downloads about the size of the Science
  pack on top of the engine; later visits come from the HTTP cache.
- Clearing site data clears personal words, which is why Export exists.
