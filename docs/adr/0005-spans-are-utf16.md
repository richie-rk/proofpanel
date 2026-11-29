# 0005. Harper spans are already UTF-16; spans.ts rebases instead of converting

- Status: accepted (grill-me, milestone 1)
- Date: 2026-10-11

## Context

The implementation doc, following Harper's Spans page, says spans index Unicode scalar values. It planned `spans.ts` to convert them to JavaScript's UTF-16 indices.

Probing harper.js 2.10.0 in Node contradicted this. Across 12 texts with emoji, a ZWJ family emoji, an astral maths letter, CJK and combining accents, `text.slice(span.start, span.end)` equalled `lint.get_problem_text()` every time. The scalar reading was wrong whenever an astral character came before the span. The serialised lint shows why: harper-wasm keeps the core scalar span internally and exposes a separate span for JavaScript.

Converting would have shifted every underline after an emoji by one per emoji.

A second gap: issues refer to the text that was checked. While the next check is in flight, the editor's text has already changed, so drawing the last issues on the live text would slide every underline after the edit.

## Decision

- `engine.ts` copies `lint.span()` as-is. There is no converter.
- `spans.ts` exports `rebase(issues, checked, current)`. It finds the edited region from the common prefix and suffix of the two texts. Issues before the edit stay, issues after it shift by the change in length, and issues touching it are dropped until the next result.
- The engine test "after an emoji, `text.slice(issue.start, issue.end)` equals `lint.get_problem_text()`" fails if Harper ever goes back to scalar spans.

## Consequences

- Underlines stay on the right characters while typing, including mid-paragraph.
- Rebasing compares UTF-16 code units. In a run of identical characters the edit position is ambiguous, but any choice gives the same visible result, and the next check replaces it.
- The corrected panel and status line use the last result unchanged, since they describe the text that was actually checked.
