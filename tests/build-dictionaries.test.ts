// The dictionary build's pure helpers (scripts/build-dictionaries/lib.mjs).
import { describe, expect, it } from 'vitest';
import {
  decodeText,
  dedupeAcrossFiles,
  expandHunspell,
  fileName,
  hoistSharedVariants,
  licenceRoute,
  parseAff,
  parseCspellWords,
  parseCsv,
  parseVarcon,
  sortUnique,
  tokenize,
} from '../scripts/build-dictionaries/lib.mjs';

describe('tokenize', () => {
  it('splits multi-word and punctuated terms into single words', () => {
    expect(tokenize('Statement of Cash Flows')).toEqual(['Statement', 'of', 'Cash', 'Flows']);
    expect(tokenize('data-ogsc')).toEqual(['data', 'ogsc']);
    expect(tokenize('AES128')).toEqual(['AES']);
  });

  it("drops short words, numbers and possessives but keeps O'Brien", () => {
    expect(tokenize("a 42 x9 AWS's O'Brien 'quoted'")).toEqual(["O'Brien", 'quoted']);
  });

  it('keeps accented and non-Latin letters', () => {
    expect(tokenize('Düsseldorf São Москва')).toEqual(['Düsseldorf', 'São', 'Москва']);
  });
});

describe('parseCspellWords', () => {
  it('skips comments and forbidden words and strips case and compound markers', () => {
    const text = '# heading\nkubectl\n!teh\n~Kubernetes\n+suffix\nprefix+\nCloudFormation # inline\n\n';
    expect(parseCspellWords(text)).toEqual(['kubectl', 'Kubernetes', 'suffix', 'prefix', 'CloudFormation']);
  });
});

describe('decodeText', () => {
  const bytes = (...values: number[]) => Uint8Array.from(values);

  it('reads UTF-16 little-endian with a byte-order mark, as Word custom dictionaries are saved', () => {
    // BOM, then "ab\r\nBü"
    expect(decodeText(bytes(0xff, 0xfe, 0x61, 0, 0x62, 0, 0x0d, 0, 0x0a, 0, 0x42, 0, 0xfc, 0))).toBe('ab\r\nBü');
  });

  it('reads UTF-16 big-endian with a byte-order mark', () => {
    expect(decodeText(bytes(0xfe, 0xff, 0, 0x61, 0, 0x62))).toBe('ab');
  });

  it('reads UTF-8, dropping a byte-order mark if there is one', () => {
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, 0x42, 0xc3, 0xbc))).toBe('Bü');
    expect(decodeText(bytes(0x42, 0xc3, 0xbc))).toBe('Bü');
  });
});

describe('parseCsv', () => {
  it('handles a BOM, quotes, doubled quotes and commas inside quotes', () => {
    const rows = parseCsv('﻿Term,Alias\r\n"Cash, equivalents","say ""hi"""\nGAAP,\n');
    expect(rows).toEqual([
      { Term: 'Cash, equivalents', Alias: 'say "hi"' },
      { Term: 'GAAP', Alias: '' },
    ]);
  });
});

describe('expandHunspell', () => {
  const aff = `SET UTF-8
PFX U Y 1
PFX U   0     un         .
SFX S Y 2
SFX S   y     ies        [^aeiou]y
SFX S   0     s          [^y]
SFX M Y 1
SFX M   0     's         .
SFX D N 1
SFX D   0     ed         .
`;
  const rules = parseAff(aff);

  it('expands suffixes, prefixes and their cross product', () => {
    expect(sortUnique(expandHunspell('2\ntaxonomy/S\nlock/USD\n', rules))).toEqual(
      sortUnique(['taxonomy', 'taxonomies', 'lock', 'locks', 'locked', 'unlock', 'unlocks']),
    );
  });

  it('skips the flags it is told to, and indented comment lines', () => {
    expect(expandHunspell('drug/M\n    a header line\n', rules, { skipFlags: 'M' })).toEqual(['drug']);
  });
});

describe('licence routing', () => {
  it('merges permissive sources and isolates copyleft, share-alike and non-commercial ones', () => {
    expect(licenceRoute({ spdx: 'MIT', class: 'permissive' })).toEqual({ file: 'main' });
    expect(licenceRoute({ spdx: 'GPL-3.0', class: 'copyleft' })).toEqual({ file: 'gpl-3.0' });
    expect(licenceRoute({ spdx: 'CC-BY-SA-4.0', class: 'share-alike' })).toEqual({ file: 'cc-by-sa-4.0' });
    expect(licenceRoute({ spdx: 'CC-BY-NC-4.0', class: 'non-commercial' })).toEqual({ file: 'cc-by-nc-4.0' });
  });

  it('leaves no-derivatives sources out', () => {
    expect(licenceRoute({ spdx: 'CC-BY-ND-4.0', class: 'no-derivatives' }).excluded).toBeTruthy();
  });

  it('refuses an unknown licence class rather than guessing', () => {
    expect(() => licenceRoute({ spdx: 'Mystery', class: 'unknown' })).toThrow();
  });

  it('names variant files', () => {
    expect(fileName({ file: 'main' }, 'us')).toBe('main-us.txt');
    expect(fileName({ file: 'gpl-3.0' }, undefined)).toBe('gpl-3.0.txt');
  });
});

describe('files within a pack', () => {
  it('moves words both variants share into the plain file', () => {
    const out = hoistSharedVariants(
      new Map([
        ['main-us.txt', ['color', 'genus', 'Ohm']],
        ['main-gb.txt', ['colour', 'genus', 'Ohm']],
      ]),
    );
    expect(out.get('main.txt')?.sort()).toEqual(['Ohm', 'genus']);
    expect(out.get('main-us.txt')).toEqual(['color']);
    expect(out.get('main-gb.txt')).toEqual(['colour']);
  });

  it('drops from restrictive and variant files what the permissive plain file has', () => {
    const out = dedupeAcrossFiles(
      new Map([
        ['main.txt', ['b', 'a']],
        ['main-us.txt', ['a', 'c']],
        ['gpl-3.0.txt', ['a', 'd']],
      ]),
    );
    expect(out.get('main.txt')).toEqual(['a', 'b']);
    expect(out.get('main-us.txt')).toEqual(['c']);
    expect(out.get('gpl-3.0.txt')).toEqual(['d']);
  });

  it('sorts by UTF-16 code unit, the order the app binary-searches in', () => {
    expect(sortUnique(['b', 'B', 'a', 'é', 'Z', 'a'])).toEqual(['B', 'Z', 'a', 'b', 'é']);
  });
});

describe('parseVarcon', () => {
  it('collects every spelling of every variant entry, lowercased, ignoring tags and notes', () => {
    const words = parseVarcon('A: color / B: colour\nA Cv: Analyze / B: analyse # note | more\n# comment\n');
    expect([...words].sort()).toEqual(['analyse', 'analyze', 'color', 'colour']);
  });
});
