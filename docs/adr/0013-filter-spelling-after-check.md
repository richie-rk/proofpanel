# 0013: Filter spelling issues after check(), outside Harper

Date: 2026-12-13

## Context

harper.js can import extra words into its dictionary (`importWords`), but
that rebuilds Harper's dictionary in the worker, so switching a pack would
mean a slow rebuild, and it can't express "a name only counts capitalised".
`engine.ts` and `types.ts` also only change with Richy's agreement.

## Decision

- The packs stay outside Harper. `src/lib/dictionaries.ts` is pure (types
  only, no side effects) and drops an issue when its category is `Spelling`
  (Harper 2.10.0's `lint_kind_pretty()`, pinned by a test in `tests/`) and the
  word `text.slice(start, end)` is accepted. Nothing else is ever dropped: a
  pack says a word exists, not that it was used correctly.
- Matching:
  - Domain packs: an exact match, or a lowercase entry in any casing. Sources
    such as cspell's AWS list store "cloudformation" while people write
    "CloudFormation", and a word that differs from a real term only in case is
    not a misspelling. A mixed-case entry only matches itself.
  - Names and places: the word must start with a capital letter, so a
    lowercase typo equal to a name ("pune", "smith") stays flagged. ALL CAPS
    of a name is accepted.
  - Personal words: exactly as added.
- Pack files are binary-searched as raw sorted text (`sortedWordList`) rather
  than parsed into Sets. The Science pack is about 800,000 words; a Set of
  that many strings costs tens of MB, while one string plus a `Uint32Array` of
  offsets costs a fraction of that.
- The app filters in its derived state, so a pack landing, a switch flipped or
  a word added re-filters instantly with no new check. Word mode's
  `Proofreader` filters when it publishes highlights and republishes on the
  same change notification.
- `engine.ts` and `types.ts` are unchanged.

## Consequences

- Harper's suggestions for a misspelled technical word still come from
  Harper's own dictionary, not the packs. Accepted for v1.
- The underline count and "No issues found" status reflect the filtered list.
