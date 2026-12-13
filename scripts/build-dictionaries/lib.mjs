// Pure helpers for the dictionary build. No file system or network here, so
// tests/build-dictionaries.test.ts can exercise every rule directly.

// Harper checks spelling one word at a time, so every source is reduced to
// single words. Splitting on anything that isn't a letter, combining mark or
// apostrophe turns "data-ogsc" into "data" and "ogsc", and "AES128" into "AES".
const SPLIT = /[^\p{L}\p{M}'’]+/u;
const STARTS_WITH_LETTER = /^\p{L}/u;

export function tokenize(text) {
  const words = [];
  for (const raw of text.split(SPLIT)) {
    // Quotes around a word are punctuation, not part of it; O'Brien keeps its apostrophe.
    const word = raw.replace(/^['’]+|['’]+$/g, '');
    if (word.length < 2 || !STARTS_WITH_LETTER.test(word)) continue;
    // Possessives come from Harper's own handling of 's; storing them only bloats the packs.
    if (/['’]s$/i.test(word)) continue;
    words.push(word);
  }
  return words;
}

// cspell's plain word lists: '#' comments, '!' marks a forbidden word, and
// '~', '+', '*' are case and compound markers around an otherwise normal word.
// Word saves custom dictionaries (the Chemistry Dictionary's chemistry.dic)
// as UTF-16 with a byte-order mark; everything else here is UTF-8.
export function decodeText(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  // TextDecoder drops the byte-order mark itself.
  return new TextDecoder(encoding).decode(bytes);
}

export function parseCspellWords(text) {
  const words = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.replace(/#.*$/, '').trim();
    if (!trimmed || trimmed.startsWith('!')) continue;
    words.push(...tokenize(trimmed.replace(/^[~+*]+|[+*]+$/g, '')));
  }
  return words;
}

// Minimal RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const body = text.replace(/^﻿/, '');
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && body[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header = [], ...data] = rows.filter((r) => r.some((cell) => cell !== ''));
  return data.map((r) => Object.fromEntries(header.map((name, i) => [name.trim(), r[i] ?? ''])));
}

// Hunspell affix files: just the PFX/SFX tables, which is all that's needed to
// list a dictionary's word forms. Compounding rules are deliberately ignored:
// they describe infinitely many words, not a list.
export function parseAff(text) {
  const rules = new Map();
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+#.*$/, '').trim());
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/\s+/);
    if ((parts[0] !== 'PFX' && parts[0] !== 'SFX') || parts.length !== 4) continue;
    const [type, flag, cross, count] = parts;
    const entries = [];
    for (let j = 1; j <= Number(count); j++) {
      const [, , strip, add, condition = '.'] = lines[i + j].split(/\s+/);
      const affix = add === '0' ? '' : add.split('/')[0];
      const anchored = type === 'SFX' ? `${condition}$` : `^${condition}`;
      entries.push({ strip: strip === '0' ? '' : strip, affix, condition: new RegExp(anchored, 'u') });
    }
    rules.set(flag, { type, cross: cross === 'Y', entries });
    i += Number(count);
  }
  return rules;
}

function applyRule(word, rule) {
  const out = [];
  for (const { strip, affix, condition } of rule.entries) {
    if (!condition.test(word)) continue;
    if (rule.type === 'SFX') {
      if (strip && !word.endsWith(strip)) continue;
      out.push(word.slice(0, word.length - strip.length) + affix);
    } else {
      if (strip && !word.startsWith(strip)) continue;
      out.push(affix + word.slice(strip.length));
    }
  }
  return out;
}

// A .dic line is word[/FLAGS]. Expands every single-character flag (the only
// flag format these sources use), plus prefix x suffix where both allow it.
// skipFlags drops rules not worth storing, e.g. M for possessives.
export function expandHunspell(dicText, rules, { skipFlags = '' } = {}) {
  const words = [];
  const lines = dicText.split(/\r?\n/);
  // The first line of a .dic is usually its approximate word count.
  if (/^\d+\s*$/.test(lines[0] ?? '')) lines.shift();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || /^\s/.test(line)) continue;
    const [stem, flagText = ''] = trimmed.split(/\s+/)[0].split('/');
    const flags = [...flagText].filter((f) => !skipFlags.includes(f));
    const suffixed = [];
    const forms = [stem];
    for (const flag of flags) {
      const rule = rules.get(flag);
      if (rule?.type === 'SFX') {
        const made = applyRule(stem, rule);
        forms.push(...made);
        if (rule.cross) suffixed.push(...made);
      }
    }
    for (const flag of flags) {
      const rule = rules.get(flag);
      if (rule?.type !== 'PFX') continue;
      forms.push(...applyRule(stem, rule));
      if (rule.cross) for (const s of suffixed) forms.push(...applyRule(s, rule));
    }
    for (const form of forms) words.push(...tokenize(form));
  }
  return words;
}

// Where a source's words may go, by licence (ADR 0012). Permissive sources
// merge into the pack's main file; copyleft, share-alike and non-commercial
// ones each keep a file of their own; no-derivatives sources are left out,
// because normalising and merging the words is itself a derivative.
export function licenceRoute(licence) {
  if (licence.class === 'permissive') return { file: 'main' };
  if (licence.class === 'copyleft' || licence.class === 'share-alike' || licence.class === 'non-commercial') {
    return { file: licence.spdx.toLowerCase().replace(/[^a-z0-9.]+/g, '-') };
  }
  if (licence.class === 'no-derivatives') return { excluded: 'no-derivatives licence' };
  throw new Error(`Unknown licence class "${licence.class}" for ${licence.spdx}`);
}

export function fileName(route, variant) {
  return `${route.file}${variant ? `-${variant}` : ''}.txt`;
}

// Sorted by UTF-16 code unit, the same order JavaScript's < uses, because the
// app binary-searches these files without parsing them into Sets (ADR 0013).
export function sortUnique(words) {
  return [...new Set(words)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

// US and British variant files mostly hold the same words. Moving what they
// share into the plain file means a browser downloads and holds each shared
// word once, and the variant files keep only true spelling differences.
export function hoistSharedVariants(files) {
  const out = new Map(files);
  for (const [name, words] of files) {
    if (!name.endsWith('-us.txt')) continue;
    const gbName = name.replace(/-us\.txt$/, '-gb.txt');
    const gb = files.get(gbName);
    if (!gb) continue;
    const gbSet = new Set(gb);
    const shared = new Set(words.filter((w) => gbSet.has(w)));
    const plain = name.replace(/-us\.txt$/, '.txt');
    out.set(plain, [...(out.get(plain) ?? []), ...shared]);
    out.set(name, words.filter((w) => !shared.has(w)));
    out.set(gbName, gb.filter((w) => !shared.has(w)));
  }
  return out;
}

// Each word lives in exactly one file of its pack. A word that is also in a
// permissive file is dropped from the more restrictive one, never the reverse,
// so the restrictive files hold only what nothing else could provide.
export function dedupeAcrossFiles(files) {
  const permissive = new Set();
  for (const [name, words] of files) if (name.startsWith('main')) for (const w of words) permissive.add(w);
  const out = new Map();
  for (const [name, words] of files) {
    if (!name.startsWith('main')) {
      out.set(name, sortUnique(words.filter((w) => !permissive.has(w))));
      continue;
    }
    // A variant file only needs what its plain file doesn't already have.
    const plain = /-(us|gb)\.txt$/.test(name) ? new Set(files.get(name.replace(/-(us|gb)\.txt$/, '.txt')) ?? []) : null;
    out.set(name, sortUnique(plain ? words.filter((w) => !plain.has(w)) : words));
  }
  return out;
}

// SCOWL's VarCon lists every American/British/Canadian/Australian spelling
// pair, one entry per line: "A: color / B: colour # note". Returns every
// spelling in it, lowercased: the words whose correctness depends on dialect.
export function parseVarcon(text) {
  const words = new Set();
  for (const line of text.split(/\r?\n/)) {
    const body = line.replace(/#.*$/, '').split('|')[0];
    for (const part of body.split('/')) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      for (const word of tokenize(part.slice(colon + 1))) words.add(word.toLowerCase());
    }
  }
  return words;
}
