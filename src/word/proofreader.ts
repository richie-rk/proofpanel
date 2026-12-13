// Keeps Harper's issues in step with an open Word document and paints them.
//
// Offsets: Harper checks a paragraph's acceptedText (tracked changes accepted,
// objects as U+FFFC), but highlights and the caret count in the paragraph's
// model text, which still holds deleted and hidden text. acceptedTextRanges()
// converts one way and acceptedOffsetFromText() the other; mixing them up puts
// a fix on the wrong letters.
import { acceptedOffsetFromText, acceptedTextRanges, type Editor, type HighlightRange, type ParagraphText } from '@docx-editor.dev/core';
import { watchHighlights, type HighlightWatch } from '@docx-editor.dev/core/editor';
import { ignoreKey } from '../lib/correct';
import { accepts, SPELLING } from '../lib/dictionaries';
import { check } from '../lib/engine';
import type { Fix, Issue } from '../lib/types';
import { joinParagraphs, replacement, splitIssues } from '../lib/word';
import { addPersonal, lexicon, subscribe } from '../lib/wordlists';

export const SET = 'proofpanel';

export type IssueRange = HighlightRange & { readonly issue: Issue; readonly paragraph: ParagraphText };

// check() drops a waiting call when a newer one arrives, and answers null after
// a dialect switch. Word checks queue behind each other here and retry, so a
// batch is never silently lost.
let queue: Promise<unknown> = Promise.resolve();
function checkQueued(text: string): Promise<Issue[]> {
  const run = queue.then(async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await check(text);
      if (result) return result.issues;
    }
    return [];
  });
  queue = run.catch(() => {});
  return run;
}

export class Proofreader {
  private results = new Map<string, { paragraph: ParagraphText; issues: Issue[] }>();
  private ignored = new Set<string>();
  private ranges: IssueRange[] = [];
  private watch: HighlightWatch;
  private off: () => void;
  private offWords: () => void;
  private loadId: string | null = null;
  private running = false;
  private again = false;
  private stopped = false;

  constructor(
    private editor: Editor,
    private onCount: (count: number) => void,
  ) {
    this.watch = watchHighlights(editor, SET, () => this.ranges, {
      kind: 'grammar',
      className: 'pp-issue',
      // A light tint of Proofpanel's issue red under the wavy underline, not the default yellow.
      color: 'color-mix(in srgb, var(--issue) 12%, transparent)',
    });
    // One path for everything: opening (a big file opens in steps), typing,
    // fixes, undo. getParagraphs() hands back the same object for an unchanged
    // paragraph, so only new or edited paragraphs go to Harper.
    this.off = editor.on('change', () => this.schedule());
    // A pack landing or a word added changes what's shown, not what Harper said.
    this.offWords = subscribe(() => this.publish());
    this.schedule(0);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.off();
    this.offWords();
    this.watch.stop();
  }

  // After a dialect switch every result is out of date.
  recheck(): void {
    this.results.clear();
    this.schedule(0);
  }

  // Every pass starts from a timer, never straight from an event or the end of
  // the last pass. Painting highlights can itself raise `change`; answering
  // that synchronously, or in a loop of promises, never lets the page paint
  // and freezes the tab.
  private timer: ReturnType<typeof setTimeout> | undefined;
  private schedule(delay = 150): void {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), delay);
  }

  private async sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.again = false;
    try {
      await this.checkStale();
    } finally {
      this.running = false;
    }
    if (this.again) this.schedule();
  }

  private async checkStale(): Promise<void> {
    const loadId = this.editor.getDocumentHandle().loadId;
    let changed = false;
    if (loadId !== this.loadId) {
      // A new document can reuse block ids, so nothing carries over.
      this.loadId = loadId;
      this.results.clear();
      this.ignored.clear();
      changed = true;
    }
    const paragraphs = this.editor.getParagraphs();
    const present = new Set(paragraphs.map((p) => p.blockId));
    for (const id of this.results.keys()) {
      if (!present.has(id)) changed = this.results.delete(id) || changed;
    }
    const stale: ParagraphText[] = [];
    for (const paragraph of paragraphs) {
      const known = this.results.get(paragraph.blockId);
      if (known?.paragraph === paragraph) continue;
      if (known && known.paragraph.acceptedText === paragraph.acceptedText) {
        // A new object with the same words (a style or tracked-change edit):
        // Harper's answer stands, but the marks need the new offsets.
        this.results.set(paragraph.blockId, { paragraph, issues: known.issues });
        changed = true;
        continue;
      }
      stale.push(paragraph);
    }
    if (stale.length > 0) {
      changed = true;
      const texts = stale.map((p) => p.acceptedText);
      const { text, starts } = joinParagraphs(texts);
      const split = splitIssues(await checkQueued(text), texts, starts);
      if (this.stopped || this.editor.getDocumentHandle().loadId !== loadId) return;
      stale.forEach((paragraph, i) => {
        const current = this.editor.getParagraphText(paragraph.blockId);
        // Edited again while Harper was busy: the next pass checks the new text.
        if (current?.acceptedText === paragraph.acceptedText) {
          this.results.set(paragraph.blockId, { paragraph: current, issues: split[i] });
        } else if (current) {
          this.again = true;
        }
      });
    }
    if (changed) this.publish();
  }

  private publish(): void {
    if (this.stopped) return;
    const words = lexicon();
    const ranges: IssueRange[] = [];
    for (const { paragraph, issues } of this.results.values()) {
      for (const issue of issues) {
        if (this.ignored.has(ignoreKey(paragraph.acceptedText, issue))) continue;
        if (issue.category === SPELLING && accepts(paragraph.acceptedText.slice(issue.start, issue.end), words)) continue;
        if (skipped(paragraph, issue)) continue;
        // A tracked deletion or hidden text inside the word splits it into
        // parts; one mark from the first part to the last covers the word.
        const parts = acceptedTextRanges(paragraph, issue.start, issue.end);
        const first = parts[0];
        const last = parts.at(-1);
        if (!first || !last) continue;
        const end = last.start + last.length;
        ranges.push({
          blockId: paragraph.blockId,
          start: first.start,
          length: end - first.start,
          expectedText: paragraph.text.slice(first.start, end),
          description: `${issue.category}: ${issue.message}`,
          issue,
          paragraph,
        });
      }
    }
    this.ranges = ranges;
    this.watch.refresh();
    this.onCount(ranges.length);
  }

  ignore(range: IssueRange): void {
    this.ignored.add(ignoreKey(range.paragraph.acceptedText, range.issue));
    this.publish();
  }

  addToDictionary(range: IssueRange): void {
    addPersonal([range.paragraph.acceptedText.slice(range.issue.start, range.issue.end)]);
  }

  // `at` is where the mark is now: edits earlier in the paragraph move it.
  // Returns false when the editor refuses, for example because the word changed.
  apply(range: IssueRange, fix: Fix, at: number): boolean {
    const current = this.editor.getParagraphText(range.blockId);
    if (!current) return false;
    const start = acceptedOffsetFromText(current, at);
    const span = { start, end: start + (range.issue.end - range.issue.start) };
    const edit = replacement(current.acceptedText, span, fix);
    // replaceAcceptedText rewrites only the letters that differ, inside the
    // run that holds them, so bold, italics and links around the fix survive,
    // even when the sentence is split across differently formatted runs.
    const result = this.editor.exec({
      type: 'replaceAcceptedText',
      match: { blockId: range.blockId, start: edit.start, length: edit.length, expectedText: edit.expectedText },
      text: edit.text,
    });
    if (!result.ok) {
      this.results.delete(range.blockId);
      void this.sync();
    }
    return result.ok;
  }
}

// Text the document marks as "do not check" (w:noProof), such as code.
function skipped(paragraph: ParagraphText, issue: Issue): boolean {
  return paragraph.proofing.some(
    (stretch) => stretch.noProof && issue.start < stretch.acceptedStart + stretch.length && issue.end > stretch.acceptedStart,
  );
}
