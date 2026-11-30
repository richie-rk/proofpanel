import { describe, expect, it } from 'vitest';
import { acceptAll, applyEdit, applyFixes, fixEdit, ignoreKey, revertEdit, selectFixes, toText } from './correct';
import type { Fix, Issue } from './types';

const issue = (start: number, end: number, fix: Fix | null): Issue => ({
  start,
  end,
  fixes: fix ? [fix] : [],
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
    expect(selectFixes([later, overlapped, flagOnly, first])).toEqual([
      { ...first, fix: replace('X') },
      { ...later, fix: remove },
    ]);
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

describe('fixEdit and applyEdit', () => {
  const text = 'This is an test.';

  it('replaces the span and records what it replaced', () => {
    const edit = fixEdit(issue(8, 10, null), replace('a'));
    expect(edit).toEqual({ from: 8, to: 10, insert: 'a' });
    expect(applyEdit(text, edit)).toEqual({
      text: 'This is a test.',
      change: { start: 8, end: 9, original: 'an' },
    });
  });

  it('removes the span, leaving an empty change where it was', () => {
    const result = applyEdit('the the cat', fixEdit(issue(3, 7, null), remove));
    expect(result).toEqual({ text: 'the cat', change: { start: 3, end: 3, original: ' the' } });
  });

  it('inserts after the span without touching it', () => {
    const result = applyEdit('Hello world', fixEdit(issue(0, 5, null), insertAfter(',')));
    expect(result).toEqual({ text: 'Hello, world', change: { start: 5, end: 6, original: '' } });
  });
});

describe('revertEdit', () => {
  it('puts the original text back over the change', () => {
    const { text, change } = applyEdit('This is an test.', { from: 8, to: 10, insert: 'a' });
    const edit = revertEdit(change);
    expect(edit).toEqual({ from: 8, to: 9, insert: 'an' });
    expect(applyEdit(text, edit).text).toBe('This is an test.');
  });

  it('restores a removal', () => {
    const { text, change } = applyEdit('the the cat', { from: 3, to: 7, insert: '' });
    expect(applyEdit(text, revertEdit(change)).text).toBe('the the cat');
  });
});

describe('acceptAll', () => {
  it('returns null when nothing can be fixed', () => {
    expect(acceptAll('Fine.', [])).toBeNull();
    expect(acceptAll('Fine.', [issue(0, 4, null)])).toBeNull();
  });

  it('makes one edit covering every fix, with a change for each', () => {
    const text = 'This are an test sentance.';
    const result = acceptAll(text, [issue(5, 8, replace('is')), issue(9, 11, replace('a')), issue(17, 25, replace('sentence'))]);
    expect(result).not.toBeNull();
    const { edit, changes } = result!;
    expect(edit).toEqual({ from: 5, to: 25, insert: 'is a test sentence' });
    const after = applyEdit(text, edit).text;
    expect(after).toBe('This is a test sentence.');
    expect(changes.map((c) => [after.slice(c.start, c.end), c.original])).toEqual([
      ['is', 'are'],
      ['a', 'an'],
      ['sentence', 'sentance'],
    ]);
  });

  it('matches applyFixes, skipping overlaps the same way', () => {
    const text = 'the the cat sat sat.';
    const issues = [issue(3, 7, remove), issue(4, 11, replace('dog')), issue(15, 19, remove)];
    const { edit } = acceptAll(text, issues)!;
    expect(applyEdit(text, edit).text).toBe(toText(applyFixes(text, issues)));
  });

  it('places each change so reverting it restores that word alone', () => {
    const text = 'teh cat and teh dog';
    const { edit, changes } = acceptAll(text, [issue(0, 3, replace('the')), issue(12, 15, replace('the'))])!;
    const after = applyEdit(text, edit).text;
    expect(applyEdit(after, revertEdit(changes[1])).text).toBe('the cat and teh dog');
  });
});

describe('ignoreKey', () => {
  it('is the same for the same word and message anywhere in the text', () => {
    const text = 'teh cat and teh dog';
    expect(ignoreKey(text, issue(0, 3, null))).toBe(ignoreKey(text, issue(12, 15, null)));
  });

  it('differs for a different word', () => {
    const text = 'teh cat and tha dog';
    expect(ignoreKey(text, issue(0, 3, null))).not.toBe(ignoreKey(text, issue(12, 15, null)));
  });
});
