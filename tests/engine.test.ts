// Tests engine.ts's normalisation and correct.ts's fix logic against Harper
// itself. LocalLinter is allowed here because these run in Node, never in the
// app (ADR 0001). binaryInlined because harper.js can't load `binary` in Node
// on Windows: it turns the file URL into C:\C:\... (ADR 0004).
import { LocalLinter, SuggestionKind } from 'harper.js';
import { binaryInlined } from 'harper.js/binaryInlined';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyEdit, applyFixes, fixEdit, toText } from '../src/lib/correct';
import { toIssue } from '../src/lib/engine';
import { joinParagraphs, splitIssues } from '../src/lib/word';

let linter: LocalLinter;

beforeAll(async () => {
  linter = new LocalLinter({ binary: binaryInlined });
  await linter.setup();
}, 60_000);

const lint = (text: string) => linter.lint(text, { language: 'plaintext' });

describe('engine against Harper', () => {
  it("applies every first suggestion exactly as Harper's applySuggestion does", async () => {
    const paragraph =
      'However I think so. This are an test sentance. I like it , really. ' +
      'He said that that is fine. Could of been worse. I 😀 love teh cat. The end .';
    const kinds = new Set<SuggestionKind>();
    let compared = 0;
    for (const found of await lint(paragraph)) {
      const suggestions = found.suggestions();
      if (suggestions.length === 0) {
        found.free();
        continue;
      }
      kinds.add(suggestions[0].kind());
      const expected = await linter.applySuggestion(paragraph, found, suggestions[0]);
      for (const suggestion of suggestions) suggestion.free();
      const issue = toIssue(found);
      expect(toText(applyFixes(paragraph, [issue]))).toBe(expected);
      compared++;
    }
    // Keep the fixture exercising all three kinds of edit.
    expect(kinds).toEqual(new Set([SuggestionKind.Replace, SuggestionKind.Remove, SuggestionKind.InsertAfter]));
    expect(compared).toBeGreaterThanOrEqual(8);
  });

  it("applies every suggestion, not just the first, as Harper's applySuggestion does", async () => {
    // The inline card offers all of an issue's fixes, so each must match Harper.
    const paragraph = 'I recieve teh mail. Their going too the libary. Could of been worse.';
    let compared = 0;
    for (const found of await lint(paragraph)) {
      const suggestions = found.suggestions();
      const expected: string[] = [];
      for (const suggestion of suggestions) {
        expected.push(await linter.applySuggestion(paragraph, found, suggestion));
        suggestion.free();
      }
      const issue = toIssue(found);
      expect(issue.fixes.map((fix) => applyEdit(paragraph, fixEdit(issue, fix)).text)).toEqual(expected);
      compared += expected.length;
    }
    expect(compared).toBeGreaterThan(8);
  });

  it('returns spans that slice out the problem text after emoji', async () => {
    const text = 'I 😀 love teh cat, 😀😀 and teh dog loves 👨‍👩‍👧 teh fish.';
    const found = await lint(text);
    expect(found.length).toBe(3);
    for (const each of found) {
      const problem = each.get_problem_text();
      const issue = toIssue(each);
      expect(text.slice(issue.start, issue.end)).toBe(problem);
    }
  });

  it("snapshots the issues and corrected text for the doc's fixture sentence", async () => {
    const text = 'This are an test sentance.';
    const issues = (await lint(text)).map(toIssue);
    expect({ issues, corrected: toText(applyFixes(text, issues)) }).toMatchInlineSnapshot(`
      {
        "corrected": "This are a test sentence.",
        "issues": [
          {
            "category": "Miscellaneous",
            "end": 11,
            "fixes": [
              {
                "text": "a",
                "type": "replace",
              },
            ],
            "message": "Incorrect indefinite article.",
            "start": 9,
          },
          {
            "category": "Spelling",
            "end": 25,
            "fixes": [
              {
                "text": "sentence",
                "type": "replace",
              },
              {
                "text": "stance",
                "type": "replace",
              },
              {
                "text": "seance",
                "type": "replace",
              },
            ],
            "message": "Did you mean to spell \`sentance\` this way?",
            "start": 17,
          },
        ],
      }
    `);
  });

  // Word documents are checked as one text with a blank line between
  // paragraphs. That only works if each paragraph gets the same issues as it
  // would on its own, so nothing leaks across the joins.
  it('finds the same issues in joined paragraphs as in each one alone', async () => {
    const texts = ['teh report is ready', '', 'This are fine.', 'the the end', 'Could of been worse.', 'I recieve teh mail.'];
    const alone = await Promise.all(texts.map(async (text) => (await lint(text)).map(toIssue)));
    const { text, starts } = joinParagraphs(texts);
    const joined = splitIssues((await lint(text)).map(toIssue), texts, starts);
    expect(joined).toEqual(alone);
    expect(alone.flat().length).toBeGreaterThanOrEqual(4);
  });
});
