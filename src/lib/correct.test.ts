import { describe, expect, it } from 'vitest';
import { applyFixes, selectFixes, toText } from './correct';
import type { Fix, Issue } from './types';

const issue = (start: number, end: number, fix: Fix | null): Issue => ({
  start,
  end,
  fix,
  message: 'test',
  category: 'Test',
});
const replace = (text: string): Fix => ({ type: 'replace', text });
const remove: Fix = { type: 'remove' };
const insertAfter = (text: string): Fix => ({ type: 'insertAfter', text });

describe('applyFixes', () => {
  it('returns the text as one unchanged segment when there are no issues', () => {
    expect(applyFixes('All good here.', [])).toEqual([{ text: 'All good here.', changed: false }]);
  });

  it('returns no segments for empty text', () => {
    expect(applyFixes('', [])).toEqual([]);
  });

  it('replaces a span', () => {
    expect(applyFixes('This is an test.', [issue(8, 10, replace('a'))])).toEqual([
      { text: 'This is ', changed: false },
      { text: 'a', changed: true },
      { text: ' test.', changed: false },
    ]);
  });

  it('removes a span, leaving one merged unchanged segment', () => {
    expect(applyFixes('This is is a test.', [issue(8, 11, remove)])).toEqual([
      { text: 'This is a test.', changed: false },
    ]);
  });

  it('inserts after a span, keeping the span itself', () => {
    expect(applyFixes('However I disagree.', [issue(0, 7, insertAfter(','))])).toEqual([
      { text: 'However', changed: false },
      { text: ',', changed: true },
      { text: ' I disagree.', changed: false },
    ]);
  });

  it('leaves flag-only issues as written', () => {
    expect(applyFixes('Some text.', [issue(0, 4, null)])).toEqual([
      { text: 'Some text.', changed: false },
    ]);
  });

  it('keeps the first of two overlapping fixes', () => {
    const issues = [issue(1, 4, replace('X')), issue(2, 5, replace('Y'))];
    expect(applyFixes('abcdef', issues)).toEqual([
      { text: 'a', changed: false },
      { text: 'X', changed: true },
      { text: 'ef', changed: false },
    ]);
  });

  it('prefers the shorter span when overlapping fixes start together', () => {
    const issues = [issue(1, 5, replace('L')), issue(1, 3, replace('S'))];
    expect(toText(applyFixes('abcdef', issues))).toBe('aSdef');
  });

  it('applies a fix that overlaps a flag-only issue', () => {
    const issues = [issue(0, 4, null), issue(2, 3, replace('Z'))];
    expect(toText(applyFixes('abcdef', issues))).toBe('abZdef');
  });

  it('applies adjacent fixes and merges them into one changed segment', () => {
    const issues = [issue(1, 3, replace('X')), issue(3, 5, replace('Y'))];
    expect(applyFixes('abcdef', issues)).toEqual([
      { text: 'a', changed: false },
      { text: 'XY', changed: true },
      { text: 'f', changed: false },
    ]);
  });

  it('applies fixes at the very start and the very end', () => {
    const issues = [issue(0, 3, replace('the')), issue(4, 7, replace('dog'))];
    expect(applyFixes('teh cat', issues)).toEqual([
      { text: 'the', changed: true },
      { text: ' ', changed: false },
      { text: 'dog', changed: true },
    ]);
  });

  it('sorts unsorted input by position', () => {
    const issues = [issue(8, 13, replace('3')), issue(0, 3, replace('1'))];
    expect(toText(applyFixes('one two three', issues))).toBe('1 two 3');
  });

  it('applies an insertAfter next to a following fix', () => {
    const issues = [issue(0, 5, insertAfter(',')), issue(6, 11, replace('World'))];
    expect(applyFixes('Hello world', issues)).toEqual([
      { text: 'Hello', changed: false },
      { text: ',', changed: true },
      { text: ' ', changed: false },
      { text: 'World', changed: true },
    ]);
  });

  it("matches Harper's two fixable lints in the doc's fixture sentence", () => {
    const issues = [issue(9, 11, replace('a')), issue(17, 25, replace('sentence'))];
    expect(toText(applyFixes('This are an test sentance.', issues))).toBe('This are a test sentence.');
  });

  it('does not reorder the caller’s array', () => {
    const issues = [issue(8, 13, replace('3')), issue(0, 3, replace('1'))];
    const before = [...issues];
    applyFixes('one two three', issues);
    expect(issues).toEqual(before);
  });
});

describe('selectFixes', () => {
  it('returns the fixes applyFixes takes, in text order', () => {
    const flagOnly = issue(0, 2, null);
    const first = issue(1, 4, replace('X'));
    const overlapped = issue(3, 5, replace('Y'));
    const later = issue(6, 8, remove);
    expect(selectFixes([later, overlapped, flagOnly, first])).toEqual([first, later]);
  });

  it('returns nothing when no issue has a fix', () => {
    expect(selectFixes([issue(0, 1, null), issue(2, 3, null)])).toEqual([]);
  });
});

describe('toText', () => {
  it('joins segment text, dropping the changed flags', () => {
    expect(
      toText([
        { text: 'This is ', changed: false },
        { text: 'a', changed: true },
        { text: ' test.', changed: false },
      ]),
    ).toBe('This is a test.');
  });

  it('round-trips text when there is nothing to fix', () => {
    for (const text of ['', 'plain', 'I 😀 love it.\nNew line.\n']) {
      expect(toText(applyFixes(text, [issue(0, 1, null)]))).toBe(text);
    }
  });
});
