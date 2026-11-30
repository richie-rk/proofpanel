import type { Change } from './correct';
import type { Issue } from './types';

export interface Span {
  start: number;
  end: number;
}

// Issues (and accepted changes, which work the same way) refer to the text Harper checked, but by the time they arrive the
// editor may have moved on. This maps the last issues onto the current text so
// the underlines stay put while the next check runs: issues before the edit
// keep their place, issues after it shift by the change in length, and issues
// touching it are dropped until the next result.
//
// Harper's spans are already UTF-16 code units (ADR 0005), the same unit as
// these string offsets, so no conversion happens here.
//
// The edit is found as the region between the common prefix and the common
// suffix. Next to a run of identical characters that region is ambiguous; an
// issue it might touch is dropped rather than risked on the wrong word.
export function rebase<T extends Span>(issues: T[], checked: string, current: string): T[] {
  if (checked === current) return issues;

  const shortest = Math.min(checked.length, current.length);
  let prefix = 0;
  while (prefix < shortest && checked.charCodeAt(prefix) === current.charCodeAt(prefix)) prefix++;

  // The suffix may not reach into the prefix of either string.
  let suffix = 0;
  while (
    suffix < shortest - prefix &&
    checked.charCodeAt(checked.length - 1 - suffix) === current.charCodeAt(current.length - 1 - suffix)
  ) {
    suffix++;
  }

  const editEnd = checked.length - suffix; // in checked-text offsets
  const shift = current.length - checked.length;
  const rebased: T[] = [];
  for (const issue of issues) {
    if (issue.end <= prefix) rebased.push(issue);
    else if (issue.start >= editEnd) rebased.push({ ...issue, start: issue.start + shift, end: issue.end + shift });
  }
  return rebased;
}

export interface Piece {
  text: string;
  issue?: Issue;
  change?: Change;
}

// Splits the text into the runs the editor's backdrop renders, each issue or
// accepted change wrapped in its own mark. Marks can't nest, so a later span
// that overlaps an earlier one is clipped to start where the earlier one ends,
// and a change inside an issue is dropped: the issue is the newer news. An
// empty change (a removal) becomes an empty piece, so it can still be shown.
// The pieces always join back to exactly the text: the backdrop's alignment
// with the textarea depends on it.
export function layout(text: string, issues: Issue[], changes: Change[]): Piece[] {
  type Mark = { start: number; end: number; issue?: Issue; change?: Change };
  const marks: Mark[] = [
    ...issues.map((issue): Mark => ({ start: issue.start, end: issue.end, issue })),
    ...changes.map((change): Mark => ({ start: change.start, end: change.end, change })),
  ].sort((a, b) => a.start - b.start || (a.issue ? -1 : 1));

  const out: Piece[] = [];
  let cursor = 0;
  let coveredByIssue = 0;
  for (const mark of marks) {
    if (mark.change && mark.start < coveredByIssue) continue;
    const empty = mark.start === mark.end;
    const start = Math.max(mark.start, cursor);
    if (empty ? mark.start < cursor : start >= mark.end) continue;
    if (start > cursor) out.push({ text: text.slice(cursor, start) });
    out.push({ text: text.slice(start, mark.end), issue: mark.issue, change: mark.change });
    cursor = mark.end;
    if (mark.issue) coveredByIssue = Math.max(coveredByIssue, mark.end);
  }
  out.push({ text: text.slice(cursor) });
  return out;
}
