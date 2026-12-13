// Tests engine.ts's normalisation and correct.ts's fix logic against Harper
// itself. LocalLinter is allowed here because these run in Node, never in the
// app (ADR 0001). binaryInlined because harper.js can't load `binary` in Node
// on Windows: it turns the file URL into C:\C:\... (ADR 0004).
import { LocalLinter, SuggestionKind } from 'harper.js';
import { binaryInlined } from 'harper.js/binaryInlined';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyEdit, applyFixes, fixEdit, toText } from '../src/lib/correct';
import { filesFor, filterIssues, sortedWordList, SPELLING, type Lexicon } from '../src/lib/dictionaries';
import { toIssue } from '../src/lib/engine';
import type { Issue } from '../src/lib/types';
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

describe('dictionary packs against Harper', () => {
  const issuesOf = async (text: string) => (await lint(text)).map(toIssue);

  it('labels misspellings with the category the filter looks for', async () => {
    const text = 'We deploy with kubectl every day.';
    const issue = (await issuesOf(text)).find((i) => text.slice(i.start, i.end) === 'kubectl');
    expect(issue?.category).toBe(SPELLING);
  });

  it('clears pack words and personal words but still flags a real typo', async () => {
    const text = 'Our CloudFormation stack runs kubectl in a VPC under GAAP rules near pune. Teh cat is Kavach.';
    const flagged = (issues: Issue[]) => issues.filter((i) => i.category === SPELLING).map((i) => text.slice(i.start, i.end));
    const issues = await issuesOf(text);
    const off = { domain: [], names: [], personal: new Set<string>() };
    expect(flagged(filterIssues(text, issues, off))).toEqual(
      expect.arrayContaining(['CloudFormation', 'kubectl', 'VPC', 'GAAP', 'pune', 'Kavach']),
    );

    const on = { domain: packFiles('coding', 'legal-finance'), names: packFiles('names-places'), personal: new Set(['Kavach']) };
    const kept = filterIssues(text, issues, on).map((i) => text.slice(i.start, i.end));
    for (const word of ['CloudFormation', 'kubectl', 'VPC', 'GAAP', 'Kavach']) expect(kept).not.toContain(word);
    // A name only counts capitalised, and the packs never touch a non-spelling issue.
    expect(kept).toContain('pune');
    expect(kept).toContain('Teh');
  });

  // The brief's fixture. Harper 2.10.0's own dictionary already knows
  // Kubernetes, memoization, ibuprofen and Pune, so only CloudFormation and
  // GAAP need a pack; tachyarrhythmia (in Medical's separate GPL file),
  // pharmacokinetics, perfluorononanoic and Kozhikode cover the other packs.
  it('clears domain words and names with the packs on, and still flags a real typo', async () => {
    const text =
      'Our CloudFormation template runs on Kubernetes. Memoization helps, and so does ibuprofen. ' +
      'GAAP rules apply in Pune and Kozhikode. Tachyarrhythmia changes the pharmacokinetics of perfluorononanoic acid. ' +
      'This sentance has a typo.';
    const issues = await issuesOf(text);
    const flagged = (lexicon: Lexicon) =>
      filterIssues(text, issues, lexicon)
        .filter((i) => i.category === SPELLING)
        .map((i) => text.slice(i.start, i.end));

    const none: Lexicon = { domain: [], names: [], personal: new Set() };
    expect(flagged(none)).toEqual(['CloudFormation', 'GAAP', 'Kozhikode', 'Tachyarrhythmia', 'pharmacokinetics', 'perfluorononanoic', 'sentance']);

    const all: Lexicon = {
      domain: packFiles('coding', 'science', 'medical', 'chemistry', 'legal-finance', 'gaming'),
      names: packFiles('names-places'),
      personal: new Set(),
    };
    expect(flagged(all)).toEqual(['sentance']);
  });

  it("never hides Harper's dialect advice, even with every pack on", async () => {
    const text = 'The colour of anaemia, analysed.';
    const flaggedIn = (issues: Issue[]) => issues.filter((i) => i.category === SPELLING).map((i) => text.slice(i.start, i.end));
    const before = flaggedIn(await issuesOf(text));
    expect(before).toEqual(expect.arrayContaining(['colour', 'anaemia']));
    const all = { domain: packFiles('coding', 'science', 'medical', 'chemistry', 'legal-finance', 'gaming'), names: packFiles('names-places'), personal: new Set<string>() };
    expect(flaggedIn(filterIssues(text, await issuesOf(text), all))).toEqual(before);
  });
});

// dataset/ as committed, read through Vite (the app tsconfig has no Node types).
const datasetFiles = import.meta.glob<string>('../dataset/**/*.txt', { query: '?raw', import: 'default', eager: true });
const manifest = import.meta.glob<{ packs: { id: string; files: { name: string; variant: 'us' | 'gb' | null }[] }[] }>(
  '../dataset/manifest.json',
  { import: 'default', eager: true },
)['../dataset/manifest.json'];

// Every file of the given packs, as the app would load them for American English.
function packFiles(...ids: string[]) {
  return manifest.packs
    .filter((pack) => ids.includes(pack.id))
    .flatMap((pack) => filesFor(pack.files, 'American').map((file) => sortedWordList(datasetFiles[`../dataset/${pack.id}/${file.name}`])));
}
