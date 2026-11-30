// The plain values the UI works with. engine.ts converts Harper's WASM
// objects into these, so no component ever holds a Lint or WASM memory.

export type Fix =
  | { type: 'replace'; text: string }
  | { type: 'remove' }
  | { type: 'insertAfter'; text: string };

export interface Issue {
  start: number; // UTF-16 index into the checked text, inclusive
  end: number; // UTF-16 index, exclusive
  message: string;
  category: string; // lint_kind_pretty()
  // Every suggestion Harper offers, best first. Empty means flag-only. The
  // side-by-side panel and Accept all use the first; the inline card offers all.
  fixes: Fix[];
}

export interface CheckResult {
  text: string; // the exact text that was linted
  issues: Issue[]; // sorted by start ascending
}

// Harper's own enum names, so engine.ts maps them without a lookup table.
export const DIALECTS = ['American', 'British', 'Australian', 'Canadian', 'Indian'] as const;
export type Dialect = (typeof DIALECTS)[number];
