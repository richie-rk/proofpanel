import { describe, expect, it } from 'vitest';
import {
  accepts,
  exportWords,
  filesFor,
  filterIssues,
  mergeWords,
  parseWords,
  sortedWordList,
  variantFor,
  type Lexicon,
} from './dictionaries';
import type { Issue } from './types';

const list = (...words: string[]) => sortedWordList(`${[...words].sort().join('\n')}\n`);
const lexicon = (over: Partial<Lexicon> = {}): Lexicon => ({
  domain: [list('CloudFormation', 'kubectl', 'vpc', 'memoization')],
  names: [list('Pune', 'Smith')],
  personal: new Set(['Kavach']),
  ...over,
});

const spelling = (text: string, word: string, category = 'Spelling'): Issue => {
  const start = text.indexOf(word);
  return { start, end: start + word.length, message: 'Did you mean…', category, fixes: [] };
};

describe('sortedWordList', () => {
  it('finds every word in the file and nothing else', () => {
    const words = sortedWordList('Alpha\nBeta\nalpha\ngamma\n');
    for (const w of ['Alpha', 'Beta', 'alpha', 'gamma']) expect(words.has(w)).toBe(true);
    for (const w of ['alph', 'alphas', 'Gamma', '', 'delta', 'A']) expect(words.has(w)).toBe(false);
  });

  it('copes with an empty file and a missing final newline', () => {
    expect(sortedWordList('').has('a')).toBe(false);
    expect(sortedWordList('one\ntwo').has('two')).toBe(true);
  });

  it('copes with Windows line endings', () => {
    expect(sortedWordList('one\r\ntwo\r\n').has('one')).toBe(true);
  });
});

describe('accepts', () => {
  it('accepts an exact domain match', () => {
    expect(accepts('CloudFormation', lexicon())).toBe(true);
  });

  it('accepts a lowercase entry in any casing', () => {
    expect(accepts('kubectl', lexicon())).toBe(true);
    expect(accepts('Kubectl', lexicon())).toBe(true);
    expect(accepts('KUBECTL', lexicon())).toBe(true);
    expect(accepts('VPC', lexicon())).toBe(true);
    expect(accepts('MemoIzation', lexicon())).toBe(true);
    expect(accepts('kubectx', lexicon())).toBe(false);
  });

  it('does not loosen a mixed-case entry', () => {
    expect(accepts('cloudformation', lexicon())).toBe(false);
    expect(accepts('CLOUDFORMATION', lexicon())).toBe(false);
  });

  it('accepts names only when capitalised', () => {
    expect(accepts('Pune', lexicon())).toBe(true);
    expect(accepts('PUNE', lexicon())).toBe(true);
    expect(accepts('pune', lexicon())).toBe(false);
    expect(accepts('smith', lexicon())).toBe(false);
  });

  it('accepts personal words exactly as added', () => {
    expect(accepts('Kavach', lexicon())).toBe(true);
    expect(accepts('kavach', lexicon())).toBe(false);
  });

  it('accepts nothing from an empty lexicon', () => {
    expect(accepts('CloudFormation', { domain: [], names: [], personal: new Set() })).toBe(false);
  });
});

describe('filterIssues', () => {
  const text = 'We run kubectl on CloudFormation in pune with Teh VPC.';

  it('drops accepted spelling issues and keeps the rest', () => {
    const issues = [
      spelling(text, 'kubectl'),
      spelling(text, 'CloudFormation'),
      spelling(text, 'pune'),
      spelling(text, 'Teh', 'Typo'),
      spelling(text, 'VPC'),
    ];
    const kept = filterIssues(text, issues, lexicon()).map((i) => text.slice(i.start, i.end));
    expect(kept).toEqual(['pune', 'Teh']);
  });

  it('never drops an issue that is not about spelling, even on an accepted word', () => {
    const issue = spelling(text, 'kubectl', 'Capitalization');
    expect(filterIssues(text, [issue], lexicon())).toEqual([issue]);
  });

  it('returns the same array when nothing is dropped', () => {
    const issues = [spelling(text, 'pune')];
    expect(filterIssues(text, issues, lexicon())).toBe(issues);
  });
});

describe('dialects', () => {
  it('maps American and Canadian to US spelling, the rest to British', () => {
    expect(variantFor('American')).toBe('us');
    expect(variantFor('Canadian')).toBe('us');
    expect(variantFor('British')).toBe('gb');
    expect(variantFor('Australian')).toBe('gb');
    expect(variantFor('Indian')).toBe('gb');
  });

  it('picks the shared files plus the matching variant', () => {
    const files = [
      { name: 'main.txt', variant: null },
      { name: 'main-us.txt', variant: 'us' as const },
      { name: 'main-gb.txt', variant: 'gb' as const },
      { name: 'gpl-3.0.txt', variant: null },
    ];
    expect(filesFor(files, 'Canadian').map((f) => f.name)).toEqual(['main.txt', 'main-us.txt', 'gpl-3.0.txt']);
    expect(filesFor(files, 'Indian').map((f) => f.name)).toEqual(['main.txt', 'main-gb.txt', 'gpl-3.0.txt']);
  });
});

describe('personal words', () => {
  it('splits a typed or pasted list on newlines, commas and spaces', () => {
    expect(parseWords('Kavach, FireSight\nPlumbSight\r\n  Mahi  ,, \n')).toEqual(['Kavach', 'FireSight', 'PlumbSight', 'Mahi']);
  });

  it('keeps one copy of a repeated word, case-sensitively', () => {
    expect(parseWords('Kavach kavach Kavach')).toEqual(['Kavach', 'kavach']);
  });

  it('merges into an existing list, sorted, without duplicates', () => {
    expect(mergeWords(['Mahi', 'Kavach'], ['Kavach', 'Ammachi'])).toEqual(['Ammachi', 'Kavach', 'Mahi']);
  });

  it('exports one word per line, ending with a newline', () => {
    expect(exportWords(['Ammachi', 'Kavach'])).toBe('Ammachi\nKavach\n');
    expect(exportWords([])).toBe('');
  });

  it('reads an export back unchanged, and merging it into the same list adds nothing', () => {
    const words = mergeWords([], ['Kavach', 'FireSight', "O'Neill", 'kavach', 'Ravindran']);
    expect(parseWords(exportWords(words))).toEqual(words);
    expect(mergeWords(words, parseWords(exportWords(words)))).toEqual(words);
  });

  it('reads a list saved on Windows', () => {
    expect(parseWords('Kavach\r\nMahi\r\n')).toEqual(['Kavach', 'Mahi']);
  });
});
