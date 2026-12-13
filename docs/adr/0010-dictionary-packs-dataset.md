# 0010: Dictionary packs built from open word lists into dataset/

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
- Words Harper already accepts in both American and British English are
  dropped, and so are words it accepts in only one (spelling variants such as
  "color"), so a pack never overrides a dialect's advice. The pass uses
  `LocalLinter` in Node: build tooling, never shipped, like `tests/`.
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

- Two sources are not in this first build: BenchCommons names (data only in
  GitHub release assets, which the build environment couldn't download, and
  no release pinned yet) and the Chemistry Dictionary (Sciencebase refused the
  download, so its exact CC licence couldn't be read). The Chemistry pack is
  therefore absent until that is resolved. `sources.json` explains how to
  enable each.
- cspell's `html`, `css`, `typescript`, `node`, `npm` and `python` lists were
  left out: they are mostly language keywords, API names and package names,
  which mask typos without helping prose.
- The Science pack is large (most of it species and taxonomy names from
  cspell's scientific-terms). It is the only pack big enough to matter for
  download size; see ADR 0012 for how it is loaded.
- Rebuilding takes several minutes, mostly the Harper pass over the Science
  pack. `--no-prune` skips it while iterating on sources.
