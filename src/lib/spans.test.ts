import { describe, expect, it } from 'vitest';
import { rebase } from './spans';
import type { Issue } from './types';

const issue = (start: number, end: number): Issue => ({
  start,
  end,
  fix: null,
  message: 'test',
  category: 'Test',
});

const checked = 'This are an test sentance.';
const are = issue(5, 8);
const an = issue(9, 11);
const sentance = issue(17, 25);
const issues = [are, an, sentance];

const words = (text: string, list: Issue[]) => list.map((i) => text.slice(i.start, i.end));

describe('rebase', () => {
  it('returns the same array when the text is unchanged', () => {
    expect(rebase(issues, checked, checked)).toBe(issues);
  });

  it('keeps every issue when typing at the end', () => {
    expect(rebase(issues, checked, checked + ' More')).toEqual(issues);
  });

  it('keeps issues before an insertion and shifts issues after it', () => {
    const current = 'This are an test very sentance.';
    const rebased = rebase(issues, checked, current);
    expect(rebased).toEqual([are, an, issue(22, 30)]);
    expect(words(current, rebased)).toEqual(['are', 'an', 'sentance']);
  });

  it('drops an issue when the edit lands inside it', () => {
    expect(rebase(issues, checked, 'This are an test sentaance.')).toEqual([are, an]);
  });

  it('shifts an issue when typing right before it', () => {
    expect(rebase(issues, checked, 'This are an test xsentance.')).toEqual([are, an, issue(18, 26)]);
  });

  it('keeps an issue in place when typing right after it', () => {
    expect(rebase(issues, checked, 'This are ans test sentance.')).toEqual([are, an, issue(18, 26)]);
  });

  it('shifts issues left after a deletion before them', () => {
    const current = 'are an test sentance.';
    const rebased = rebase(issues, checked, current);
    expect(rebased).toEqual([issue(0, 3), issue(4, 6), issue(12, 20)]);
    expect(words(current, rebased)).toEqual(['are', 'an', 'sentance']);
  });

  it('drops issues inside a deleted range', () => {
    expect(rebase(issues, checked, 'This are sentance.')).toEqual([are, issue(9, 17)]);
  });

  it('drops issues under a paste and shifts the ones after it', () => {
    const current = 'This are a nice sentance.';
    const rebased = rebase(issues, checked, current);
    expect(rebased).toEqual([are, issue(16, 24)]);
    expect(words(current, rebased)).toEqual(['are', 'sentance']);
  });

  it('counts an emoji as two UTF-16 code units when shifting', () => {
    const current = '😀 ' + checked;
    const rebased = rebase(issues, checked, current);
    expect(rebased).toEqual([issue(8, 11), issue(12, 14), issue(20, 28)]);
    expect(words(current, rebased)).toEqual(['are', 'an', 'sentance']);
  });

  it('drops an issue next to an ambiguous edit rather than misplace it', () => {
    // Deleting "are " before "an": the shared leading "a" makes the edit
    // position ambiguous, so "an" waits for the next check.
    expect(rebase(issues, checked, 'This an test sentance.')).toEqual([issue(13, 21)]);
  });

  it('drops everything when the text is cleared or replaced', () => {
    expect(rebase(issues, checked, '')).toEqual([]);
    expect(rebase(issues, checked, 'Completely different.')).toEqual([]);
  });

  it('handles an empty checked text', () => {
    expect(rebase([], '', 'Typing.')).toEqual([]);
  });

  it('always keeps an issue on the same text it covered', () => {
    const edits: Array<[at: number, remove: number, insert: string]> = [
      [0, 0, 'Well, '],
      [4, 1, ''],
      [9, 2, 'a'],
      [11, 0, 'n'],
      [16, 1, ' '],
      [17, 8, 'phrase'],
      [25, 1, '!'],
      [26, 0, ' 😀 Done.'],
      [5, 3, 'is'],
      [10, 0, '😀'],
    ];
    for (const [at, remove, insert] of edits) {
      const current = checked.slice(0, at) + insert + checked.slice(at + remove);
      for (const kept of rebase(issues, checked, current)) {
        const original = issues.find((i) => i.end - i.start === kept.end - kept.start)!;
        expect(current.slice(kept.start, kept.end)).toBe(checked.slice(original.start, original.end));
      }
    }
  });
});
