// Drops words Harper already handles, so the packs only hold what Harper would
// otherwise flag. Node-only build tooling, never shipped: LocalLinter is fine
// here for the same reason it is fine in tests/ (ADR 0001).
import { LocalLinter } from 'harper.js';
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

// Keeps a word only if Harper flags it in every dialect. Accepted everywhere:
// Harper knows it. Accepted in some dialects only: it's a spelling variant
// ("color"), and a pack must never override Harper's dialect advice.
export async function createPruner(dialects) {
  const linters = [];
  for (const dialect of dialects) {
    const linter = new LocalLinter({ binary: binaryInlined, dialect });
    await linter.setup();
    linters.push(linter);
  }
  return async (words) => {
    let keep = words;
    for (const linter of linters) {
      const bad = await flagged(linter, keep);
      keep = keep.filter((w) => bad.has(w));
    }
    return keep;
  };
}
