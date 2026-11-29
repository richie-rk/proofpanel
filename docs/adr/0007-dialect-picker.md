# 0007. Let the writer choose the English dialect

- Status: accepted (grill-me, milestone 1; reopens a locked decision at Richy's request)
- Date: 2026-10-11

## Context

The implementation doc locked Harper's default, American English, and deferred a picker to a later phase. In the grill-me, Richy asked for the dialect to be a setting the user can change now.

The difference is real. American Harper rewrites British spellings: colour to color, licence to license, normalised to normalized, judgement to judgment. British Harper flags color the other way and still accepts -ize spellings.

## Decision

- A select in the editor header offers Harper's five dialects: American (the default), British, Australian, Canadian and Indian.
- The choice is saved in `localStorage` for this browser only. Read and write failures are ignored, and the app falls back to American.
- `types.ts` gains a `Dialect` union using Harper's names, so components never import Harper.
- `engine.ts` gains `setDialect(dialect): Promise<void>`:
  - Called before setup, it only records the choice, so the worker is built with it and the dictionary is built once.
  - Called afterwards, it calls `WorkerLinter.setDialect`, which rebuilds Harper's dictionary on the next lint. Any check in flight resolves to `null`.
- After a switch, the app re-checks the current text. The status line reads "Switching to British English…" until the switch completes.

## Consequences

- The writer's own spelling isn't "corrected" into another dialect.
- Switching costs a dictionary rebuild inside the worker, about a second, and the editor stays responsive meanwhile.
- `localStorage` holds only the dialect name. No text is ever stored.
