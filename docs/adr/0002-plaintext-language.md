# 0002. Lint the editor's text as plaintext

- Status: accepted
- Date: 2026-10-11

## Context

`LintOptions.language` defaults to `markdown`. In that mode Harper treats `#` lines as headings and skips code spans. The editor is a textarea holding prose, not a Markdown document.

## Decision

Every lint call passes `{ language: 'plaintext' }`. `dedup` stays at its default of `true`, which removes overlapping lints.

## Consequences

- Everything typed is checked as prose, including text that happens to look like Markdown. For example, `# Title` is an ordinary line and text inside backticks is checked.
- Overlaps are rare, but `applyFixes` still resolves any that remain (implementation doc, Correction engine, rule 3).
- A Markdown mode would be a later-phase option and one more argument to `check`.
