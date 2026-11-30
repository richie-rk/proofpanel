# 0009: Inline mode: accept all, per-word accept, ignore and revert

Date: 2026-11-30

## Context

Richy asked for a second way to work beside the two panels: a normal grammar
checker that edits your own text, with a way to reject or revert a change per
word, and asked whether fixes should apply in real time or through "accept all".

Research (Grammarly, LanguageTool, Word, phone keyboards; studies of grammar
checker false positives) found that no mainstream grammar checker rewrites
text as you type. Grammarly underlines, accepts per suggestion, and offers a
user-pressed "Accept all" only for high-confidence fixes, with undo and
per-correction revert. Only phone keyboards auto-apply, only spelling, only
after a word is finished, and still need Backspace-to-undo. Harper gives no
confidence score, so we cannot limit automatic edits to the safe ones.

## Decision

A mode rail on the left switches between **Side by side** (unchanged) and
**Inline**, remembered under `proofpanel:mode`.

Inline mode never edits text on its own:

- Issues are underlined as you type. With the caret on one, a card offers each
  of Harper's suggestions (best first, look-alike labels shown once, at most
  four) and **Ignore**.
- **Accept all** applies every fix the side-by-side panel would, as one edit.
- Every accepted fix becomes a `Change` (inserted span plus the original text),
  highlighted until the user types over it. Its card offers **Revert** and
  **Keep**.
- Edits go through `document.execCommand('insertText')` so they join the
  textarea's native undo stack; Ctrl+Z undoes a single accept or a whole
  Accept all in one step. `execCommand` is deprecated but has no replacement
  that keeps undo; `setRangeText` is the fallback.
- Ignore is per word and message, for the visit, and applies in both modes.

`Issue.fix` became `Issue.fixes` (all suggestions, best first; empty means
flag-only). Richy agreed to this change to `types.ts`. Side by side and Accept
all still use only the first.

Real-time spelling autocorrect (opt-in, spelling only, after a finished word,
Backspace to undo) was considered and left out for now.

## Consequences

- `rebase` is generic over anything with `start`/`end`, and accepted changes
  are re-anchored after every single edit, because rebasing across several
  edits at once drops anything between them.
- An Accept all is one edit spanning the first to the last fix, so earlier
  accepted changes inside that span lose their Revert marker (Ctrl+Z still
  works).
- A removal leaves an empty change, shown as a thin bar positioned absolutely
  so the backdrop stays aligned with the textarea.
