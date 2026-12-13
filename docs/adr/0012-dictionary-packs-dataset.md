# 0012: Dictionary packs built from open word lists into dataset/

Date: 2026-12-13

## Context

Harper's curated dictionary is general English, so technical and domain words
(CloudFormation, kubectl, VPC, GAAP) are flagged as misspellings. Richy asked
for domain word packs, all on by default, that users can switch off, and for
the compiled lists to be reusable by other projects.

Users think in domains, not sources, so a pack is a domain (Coding, Names and
places, Science, Medical, Chemistry, Legal and finance, Gaming) built from
several open sources.

## Decision

- `npm run build:dictionaries` (`scripts/build-dictionaries/`) fetches every
  source in `dictionaries/sources.json`, pinned to an exact npm version, git
  commit or (for GeoNames, which has no versioned URL) a URL plus sha256. It
  needs only Node, npm and git, so it runs on Windows.
- Every source is reduced to single words (Harper checks spelling one word at
  a time). Hunspell sources have their affixes expanded; cspell tries are
  decoded with `cspell-trie-lib`.
- Words Harper accepts in only one of American and British English (spelling
  variants such as "color") are dropped, so a pack never overrides a
  dialect's advice. Words Harper accepts in both are kept: Harper accepts
  "cloudformation" as a compound yet flags "CloudFormation", and lowercase
  entries match in any casing (ADR 0013). The pass uses `LocalLinter` in
  Node: build tooling, never shipped, like `tests/`. `LocalLinter` takes the
  `Dialect` enum; a name string is silently ignored.
- Licences route the words:
  - Permissive (MIT, BSD, public domain, CC0, CC BY) merge into the pack's
    `main.txt`, published as CC BY 4.0 (`dataset/LICENSE`).
  - Copyleft, share-alike and non-commercial sources each get their own file
    (`gpl-3.0.txt`, `cc-by-sa-4.0.txt`) with the licence text beside it, so
    their terms never spread to the merged file. Proofpanel is free, so
    non-commercial is acceptable; the file is labelled for anyone forking.
  - No-derivatives sources are left out: normalising and merging is a
    derivative.
- Where a source has US and British versions, words both share go into
  `main.txt` and only the differences into `main-us.txt` / `main-gb.txt`.
- The output is committed in a top-level `dataset/` with a manifest, a
  generated README, LICENSE and CREDITS. A Vite plugin serves it at
  `/dictionaries/` in dev and copies it into `dist/dictionaries/` on build, so
  there is never a second committed copy.
- A source that can't be fetched is left out and reported, never substituted.

## Consequences

- Two sources are not in this first build, and nothing was substituted:
  - BenchCommons names: it publishes its data only as GitHub release
    assets, and no release existed yet on 2026-12-13. Its `legacy/` lists
    are outside its data licence, so they were not used instead.
  - The Chemistry Dictionary: Sciencebase answers automated downloads with
    HTTP 403, so neither the words nor the exact Creative Commons licence
    inside the zip could be read. The Chemistry pack is therefore absent.
  `sources.json` says how to enable each.
- cspell's `html`, `css`, `typescript`, `node`, `npm` and `python` lists were
  left out: they are mostly language keywords, API names and package names,
  which mask typos without helping prose.
- The Science pack is large (most of it species and taxonomy names from
  cspell's scientific-terms). It is the only pack big enough to matter for
  download size; see ADR 0014 for how it is loaded.
- Harper builds suggestions for every word it flags, so the pruning pass runs
  at roughly 50 words a second on lists of mostly unknown words. The Science
  (~820,000 words) and Medical (~95,000) packs would take hours, so they set
  `"prune": false`: only their words that SCOWL's VarCon lists as dialect
  spellings (about 30,000 known pairs) are checked. Both packs held "colour",
  "analyse" and "anaemia" before this check. A dialect spelling VarCon doesn't
  know could still slip through in those two packs.
- Verdicts are cached in `.cache/dictionaries/harper-verdicts.json`, keyed by
  the harper.js version, so a rebuild only lints new words. A first build
  takes about ten minutes; `--no-prune` skips the pass entirely.
