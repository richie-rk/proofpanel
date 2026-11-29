import type { Issue } from './types';

// Issues refer to the text Harper checked, but by the time they arrive the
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
export function rebase(issues: Issue[], checked: string, current: string): Issue[] {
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
  const rebased: Issue[] = [];
  for (const issue of issues) {
    if (issue.end <= prefix) rebased.push(issue);
    else if (issue.start >= editEnd) rebased.push({ ...issue, start: issue.start + shift, end: issue.end + shift });
  }
  return rebased;
}
