import { describe, expect, it } from 'vitest';
import type { Issue } from './types';
import { checkFile, correctedName, joinParagraphs, MAX_BYTES, replacement, splitIssues } from './word';

const issue = (start: number, end: number, extra: Partial<Issue> = {}): Issue => ({
  start,
  end,
  message: 'm',
  category: 'Spelling',
  fixes: [],
  ...extra,
});

describe('checkFile', () => {
  it('accepts a .docx of any case under the limit', () => {
    expect(checkFile('Report.DOCX', 1000)).toEqual({ ok: true });
  });

  it('asks for .docx when given an old .doc', () => {
    expect(checkFile('old.doc', 1000)).toMatchObject({ ok: false, reason: 'doc' });
  });

  it('refuses other types', () => {
    expect(checkFile('notes.pdf', 1000)).toMatchObject({ ok: false, reason: 'type' });
    expect(checkFile('docx', 1000)).toMatchObject({ ok: false, reason: 'type' });
  });

  it('refuses files over 20 MB, but not at exactly 20 MB', () => {
    expect(checkFile('big.docx', MAX_BYTES)).toEqual({ ok: true });
    expect(checkFile('big.docx', MAX_BYTES + 1)).toMatchObject({ ok: false, reason: 'size' });
  });

  it('refuses an empty file', () => {
    expect(checkFile('blank.docx', 0)).toMatchObject({ ok: false, reason: 'empty' });
  });
});

describe('correctedName', () => {
  it('adds -corrected before the extension', () => {
    expect(correctedName('Report.docx')).toBe('Report-corrected.docx');
    expect(correctedName('My.Final.Report.DOCX')).toBe('My.Final.Report-corrected.docx');
  });

  it('falls back to a plain name', () => {
    expect(correctedName('')).toBe('document-corrected.docx');
  });
});

describe('joinParagraphs and splitIssues', () => {
  const texts = ['Teh cat.', '', 'A dog'];

  it('joins with a blank line so Harper sees separate paragraphs', () => {
    const { text, starts } = joinParagraphs(texts);
    expect(text).toBe('Teh cat.\n\n\n\nA dog');
    expect(starts).toEqual([0, 10, 12]);
  });

  it('moves each issue into its own paragraph offsets', () => {
    const { starts } = joinParagraphs(texts);
    const split = splitIssues([issue(0, 3), issue(14, 17)], texts, starts);
    expect(split).toEqual([[issue(0, 3)], [], [issue(2, 5)]]);
  });

  it('drops an issue that crosses a paragraph break', () => {
    const { starts } = joinParagraphs(texts);
    expect(splitIssues([issue(4, 13)], texts, starts)).toEqual([[], [], []]);
  });

  it('drops an issue over an object, which a fix could not replace', () => {
    const withObject = ['See￼ teh note'];
    expect(splitIssues([issue(0, 4), issue(5, 8)], withObject, [0])).toEqual([[issue(5, 8)]]);
  });
});

describe('replacement', () => {
  const paragraph = 'I recieve teh mail';

  it('replaces the span and expects the flagged text there', () => {
    expect(replacement(paragraph, issue(2, 9), { type: 'replace', text: 'receive' })).toEqual({
      start: 2,
      length: 7,
      expectedText: 'recieve',
      text: 'receive',
    });
  });

  it('removes the span', () => {
    expect(replacement(paragraph, issue(9, 13), { type: 'remove' })).toEqual({
      start: 9,
      length: 4,
      expectedText: ' teh',
      text: '',
    });
  });

  // An insertion is written as a replacement of the flagged word, so the
  // editor can still refuse it when that word has changed since the check.
  it('turns an insertion into a replacement of the flagged word', () => {
    expect(replacement(paragraph, issue(14, 18), { type: 'insertAfter', text: '.' })).toEqual({
      start: 14,
      length: 4,
      expectedText: 'mail',
      text: 'mail.',
    });
  });
});
