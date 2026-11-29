# 0003. Underline issues with a textarea over a mirrored backdrop

- Status: accepted
- Date: 2026-10-11

## Context

The left panel must underline every issue while the writer types. With `contenteditable`, re-rendering marks inside the editable element moves the caret and breaks undo, IME composition and paste.

## Decision

A native `<textarea>` sits on top of a backdrop `<div>` that mirrors the text and wraps each issue in a `<mark>`.

- The textarea's background is transparent. The backdrop's text is transparent. Only the underlines show through.
- One CSS rule styles both layers with identical font, size, line height, letter spacing, padding, border, tab size, `white-space: pre-wrap`, `overflow-wrap: break-word` and a stable scrollbar gutter.
- The backdrop's `scrollTop` follows the textarea on every scroll.
- When the text ends in a newline, the backdrop adds a trailing character, because a div drops the final empty line that a textarea keeps.
- `spellcheck="false"` on the textarea, so the browser's squiggles don't double up with Harper's.

## Consequences

- Every native editing behaviour works: undo, IME, paste, selection and accessibility.
- The marks can't receive hover because the textarea covers them. The explanation is driven by the caret instead: when the caret is inside an issue, a line under the editor shows its category and message.
- A single mismatched layout property misaligns every underline below it. The shared rule is the one place to change them.
