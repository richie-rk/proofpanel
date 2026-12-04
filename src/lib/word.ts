// Pure helpers for Word documents. The editor reads a document as paragraphs of
// "accepted text" (tracked changes accepted, objects as U+FFFC); everything here
// works in UTF-16 offsets of that text, the same unit Harper reports (ADR 0005).
import type { Fix, Issue } from './types';

export const MAX_BYTES = 20 * 1024 * 1024;

export type FileCheck =
  | { ok: true }
  | { ok: false; reason: 'doc' | 'type' | 'size' | 'empty'; message: string };

export function checkFile(name: string, size: number): FileCheck {
  const lower = name.toLowerCase();
  if (lower.endsWith('.doc')) {
    return {
      ok: false,
      reason: 'doc',
      message: 'This is an older .doc file. Open it in Word, save it as .docx, then try again.',
    };
  }
  if (!lower.endsWith('.docx') || lower === '.docx') {
    return { ok: false, reason: 'type', message: 'Proofpanel opens Word documents saved as .docx.' };
  }
  if (size === 0) return { ok: false, reason: 'empty', message: 'That file is empty.' };
  if (size > MAX_BYTES) {
    return { ok: false, reason: 'size', message: 'That file is over 20 MB, too big to open here.' };
  }
  return { ok: true };
}

export function correctedName(name: string): string {
  const base = name.replace(/\.docx$/i, '') || 'document';
  return `${base}-corrected.docx`;
}

// A blank line, so Harper treats each paragraph as its own: no sentence or
// repeated-word rule reaches across from one paragraph into the next.
export const SEPARATOR = '\n\n';

export function joinParagraphs(texts: readonly string[]): { text: string; starts: number[] } {
  const starts: number[] = [];
  let at = 0;
  for (const text of texts) {
    starts.push(at);
    at += text.length + SEPARATOR.length;
  }
  return { text: texts.join(SEPARATOR), starts };
}

// The editor writes an object (picture, field, note mark) as U+FFFC, and refuses
// any fix that would rewrite one, so an issue that covers one is left out.
const OBJECT = '￼';

// Turns issues on the joined text back into issues per paragraph, in that
// paragraph's offsets. An issue that spans a break belongs to no paragraph.
export function splitIssues(issues: readonly Issue[], texts: readonly string[], starts: readonly number[]): Issue[][] {
  const out: Issue[][] = texts.map(() => []);
  let index = 0;
  for (const issue of issues) {
    while (index + 1 < starts.length && starts[index + 1] <= issue.start) index++;
    const from = starts[index];
    const text = texts[index];
    const start = issue.start - from;
    const end = issue.end - from;
    if (start < 0 || end > text.length) continue;
    if (text.slice(start, end).includes(OBJECT)) continue;
    out[index].push({ ...issue, start, end });
  }
  return out;
}

export interface Replacement {
  start: number; // accepted-text offset
  length: number;
  expectedText: string; // the editor refuses the fix if this is no longer there
  text: string;
}

export function replacement(paragraph: string, issue: { start: number; end: number }, fix: Fix): Replacement {
  const expectedText = paragraph.slice(issue.start, issue.end);
  const span = { start: issue.start, length: issue.end - issue.start, expectedText };
  switch (fix.type) {
    case 'replace':
      return { ...span, text: fix.text };
    case 'remove':
      return { ...span, text: '' };
    case 'insertAfter':
      // Rewrite the word with the addition rather than insert at a bare point,
      // so a stale fix still fails the expectedText check. The editor only
      // writes the letters that differ, so the word keeps its formatting.
      return { ...span, text: expectedText + fix.text };
  }
}
