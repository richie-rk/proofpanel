// Decides which of Harper's spelling issues the dictionary packs and the
// personal dictionary cover. Pure: no imports beyond types, no side effects
// (ADR 0013). Loading the packs and storing settings live in wordlists.ts.
import type { Dialect, Issue } from './types';

export interface WordList {
  has(word: string): boolean;
}

export interface Lexicon {
  // Lowercase entries match in any casing; others only exactly.
  domain: readonly WordList[];
  // Entries that only count when capitalised, so "pune" stays flagged.
  names: readonly WordList[];
  // Exactly as the user added them.
  personal: ReadonlySet<string>;
}

export type Variant = 'us' | 'gb';

// Harper 2.10.0's lint_kind_pretty() for misspellings (checked in tests/engine.test.ts).
export const SPELLING = 'Spelling';

// A pack file is sorted by UTF-16 code unit, so it can be binary-searched as
// raw text. The Science pack alone is ~800,000 words: a Set of that many
// strings costs tens of MB, while this keeps one string plus one offset per word.
export function sortedWordList(text: string): WordList {
  const starts: number[] = [];
  for (let i = 0; i < text.length; ) {
    const end = text.indexOf('\n', i);
    const stop = end === -1 ? text.length : end;
    if (stop > i) starts.push(i);
    i = stop + 1;
  }
  const offsets = Uint32Array.from(starts);
  const wordAt = (index: number) => {
    const start = offsets[index];
    let end = text.indexOf('\n', start);
    if (end === -1) end = text.length;
    if (text.charCodeAt(end - 1) === 13) end--; // \r\n files from a Windows checkout
    return text.slice(start, end);
  };
  return {
    has(word: string) {
      let low = 0;
      let high = offsets.length - 1;
      while (low <= high) {
        const mid = (low + high) >>> 1;
        const found = wordAt(mid);
        if (found === word) return true;
        if (found < word) low = mid + 1;
        else high = mid - 1;
      }
      return false;
    },
  };
}

const inAny = (lists: readonly WordList[], word: string) => lists.some((list) => list.has(word));
const capitalised = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function accepts(word: string, lexicon: Lexicon): boolean {
  if (lexicon.personal.has(word)) return true;
  if (inAny(lexicon.domain, word)) return true;
  // A lowercase entry covers any casing: sources like cspell's AWS list store
  // "cloudformation", which people write "CloudFormation". A word that differs
  // from a real term only in case isn't a misspelling. A mixed-case entry
  // (CloudFormation) only ever matches itself.
  const lower = word.toLowerCase();
  if (inAny(lexicon.domain, lower)) return true;
  // Names need an uppercase first letter; a character with no lowercase form isn't one.
  const first = word.charAt(0);
  if (first === first.toLowerCase()) return false;
  if (inAny(lexicon.names, word)) return true;
  // PUNE in a heading is still Pune.
  return word === word.toUpperCase() && inAny(lexicon.names, capitalised(lower));
}

// Only spelling issues are ever dropped: a pack says a word exists, not that
// it was used correctly. Returns the same array when nothing changes, so
// derived state that compares by identity doesn't churn.
export function filterIssues(text: string, issues: Issue[], lexicon: Lexicon): Issue[] {
  const kept = issues.filter((issue) => issue.category !== SPELLING || !accepts(text.slice(issue.start, issue.end), lexicon));
  return kept.length === issues.length ? issues : kept;
}

export function variantFor(dialect: Dialect): Variant {
  return dialect === 'American' || dialect === 'Canadian' ? 'us' : 'gb';
}

export function filesFor<T extends { variant: Variant | null }>(files: readonly T[], dialect: Dialect): T[] {
  const variant = variantFor(dialect);
  return files.filter((file) => file.variant === null || file.variant === variant);
}

// A typed or pasted list: one per line, comma separated, or both. Spelling is
// checked one word at a time, so spaces separate words too.
export function parseWords(input: string): string[] {
  return [...new Set(input.split(/[\s,]+/).filter(Boolean))];
}

export function mergeWords(existing: readonly string[], added: readonly string[]): string[] {
  return [...new Set([...existing, ...added])].sort((a, b) => a.localeCompare(b));
}

// The .txt the Dictionaries dialog exports: one word per line, the same
// format as the packs, so parseWords reads it straight back in.
export function exportWords(words: readonly string[]): string {
  return words.length === 0 ? '' : `${words.join('\n')}\n`;
}
