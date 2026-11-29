import type { Fix, Issue } from './types';

export interface Segment {
  text: string;
  changed: boolean;
}

export type FixedIssue = Issue & { fix: Fix };

// Which fixes the corrected panel applies. Flag-only issues, and any fix
// overlapping one already taken, stay as written: the earlier start wins, and
// on a tie the shorter span. Exported so the status line counts exactly the
// fixes applyFixes makes.
export function selectFixes(issues: Issue[]): FixedIssue[] {
  const taken: FixedIssue[] = [];
  let cursor = 0;
  const ordered = [...issues].sort((a, b) => a.start - b.start || a.end - b.end);
  for (const issue of ordered) {
    if (!hasFix(issue) || issue.start < cursor) continue;
    taken.push(issue);
    cursor = issue.end;
  }
  return taken;
}

// One forward pass. Every span refers to the original text, so copying the
// slices between fixes is equivalent to mutating the string back to front,
// with nothing ever shifting.
export function applyFixes(text: string, issues: Issue[]): Segment[] {
  const out: Segment[] = [];
  let cursor = 0;
  for (const { start, end, fix } of selectFixes(issues)) {
    if (fix.type === 'insertAfter') {
      push(out, text.slice(cursor, end), false);
      push(out, fix.text, true);
    } else {
      push(out, text.slice(cursor, start), false);
      if (fix.type === 'replace') push(out, fix.text, true);
    }
    cursor = end;
  }
  push(out, text.slice(cursor), false);
  return out;
}

export const toText = (segments: Segment[]) => segments.map((s) => s.text).join('');

const hasFix = (issue: Issue): issue is FixedIssue => issue.fix !== null;

// Merging keeps a removal or two adjacent fixes from leaving a seam.
function push(out: Segment[], text: string, changed: boolean) {
  if (!text) return;
  const last = out.at(-1);
  if (last?.changed === changed) last.text += text;
  else out.push({ text, changed });
}
