// Drops words Harper already handles, so the packs only hold what Harper would
// otherwise flag. Node-only build tooling, never shipped: LocalLinter is fine
// here for the same reason it is fine in tests/ (ADR 0001).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Dialect, LocalLinter } from 'harper.js';
import { binaryInlined } from 'harper.js/binaryInlined';

// Measured: ~8 KB chunks lint as fast per word as larger ones, and keep each
// WASM call short.
const CHUNK_CHARS = 8_000;

// Returns the set of words Harper flags as Spelling in this dialect.
async function flagged(linter, words) {
  const out = new Set();
  for (let i = 0; i < words.length; ) {
    // One word per paragraph, so no word's spelling depends on its neighbours.
    const starts = new Map();
    let text = '';
    for (; i < words.length && text.length < CHUNK_CHARS; i++) {
      starts.set(text.length, words[i]);
      text += `${words[i]}\n\n`;
    }
    for (const lint of await linter.lint(text, { language: 'plaintext' })) {
      const span = lint.span();
      const word = starts.get(span.start);
      if (word && lint.lint_kind_pretty() === 'Spelling' && span.end === span.start + word.length) out.add(word);
      span.free();
      lint.free();
    }
  }
  return out;
}

// Harper's verdict on a word across dialects: flagged in all ('F'), accepted
// in all ('A'), or accepted in some only ('V', a spelling variant like "color").
// Variants are dropped, so a pack never overrides Harper's dialect advice.
// Words Harper accepts everywhere are kept: Harper may accept "cloudformation"
// as a compound yet flag "CloudFormation", and the app matches lowercase
// entries in any casing (ADR 0013).
// Verdicts are cached on disk, keyed by harper.js version, so a rebuild only
// lints words it hasn't seen.
export async function createPruner(dialects, cachePath) {
  const version = JSON.parse(readFileSync(new URL('../../node_modules/harper.js/package.json', import.meta.url), 'utf8')).version;
  const key = `${version}:${dialects.join(',')}:v3`;
  // A Map, not an object: words like "constructor" are real entries.
  let cache = new Map();
  try {
    const saved = JSON.parse(readFileSync(cachePath, 'utf8'));
    if (saved.key === key) cache = new Map(saved.verdicts);
  } catch {
    // No cache yet.
  }
  const linters = [];
  for (const dialect of dialects) {
    // harper.js wants the Dialect enum: a name string is silently ignored and
    // every linter falls back to American.
    const linter = new LocalLinter({ binary: binaryInlined, dialect: Dialect[dialect] });
    await linter.setup();
    linters.push(linter);
  }
  return async (words) => {
    const unseen = words.filter((w) => !cache.has(w));
    const counts = new Map(unseen.map((w) => [w, 0]));
    for (const linter of linters) for (const w of await flagged(linter, unseen)) counts.set(w, counts.get(w) + 1);
    for (const [w, n] of counts) cache.set(w, n === linters.length ? 'F' : n === 0 ? 'A' : 'V');
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ key, verdicts: [...cache] }));
    return words.filter((w) => cache.get(w) !== 'V');
  };
}
