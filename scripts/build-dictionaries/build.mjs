// npm run build:dictionaries
//
// Fetches every source in dictionaries/sources.json, reduces it to single
// words, routes it by licence, drops what Harper already knows, and writes the
// packs, manifest, README, LICENSE and CREDITS into dataset/ (ADR 0012).
// Pass --no-prune to skip the Harper pass while iterating on sources.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { importTrie, iteratorTrieWords } from 'cspell-trie-lib';
import { renderCredits, renderLicence, renderReadme } from './docs.mjs';
import { fetchSource, readZipEntry } from './fetch.mjs';
import { decodeText, dedupeAcrossFiles, expandHunspell, hoistSharedVariants, parseVarcon, fileName, licenceRoute, parseAff, parseCspellWords, parseCsv, tokenize } from './lib.mjs';
import { createPruner } from './prune.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cacheDir = join(root, '.cache/dictionaries');
const outDir = join(root, 'dataset');
const config = JSON.parse(readFileSync(join(root, 'dictionaries/sources.json'), 'utf8'));
const prune = !process.argv.includes('--no-prune');

const readText = (path) => {
  const bytes = readFileSync(path);
  return (path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8');
};

function extract(file, dir, dirs) {
  const path = join(dir, file.path);
  switch (file.format) {
    case 'cspell-words':
      return parseCspellWords(readText(path));
    case 'cspell-trie':
      return [...iteratorTrieWords(importTrie(readText(path).split('\n')))].flatMap(tokenize);
    case 'hunspell': {
      const affDir = file.affSource ? dirs.get(file.affSource) : dir;
      if (!affDir) throw new Error(`affSource "${file.affSource}" must be fetched first`);
      return expandHunspell(readText(path), parseAff(readText(join(affDir, file.aff))), { skipFlags: 'M' });
    }
    case 'word-list':
      // One term per line, in whatever encoding the source saved it.
      return decodeText(readFileSync(path)).split(/\r?\n/).flatMap(tokenize);
    case 'csv':
      return parseCsv(readText(path)).flatMap((row) => file.columns.flatMap((c) => tokenize(row[c] ?? '')));
    case 'census-top':
      // "SMITH  1.006 1.006 1" sorted by frequency; SCOWL takes the top 1,000 too.
      return readZipEntry(path, file.entry)
        .split(/\r?\n/)
        .slice(0, file.top)
        .map((line) => line.split(/\s+/)[0])
        .filter(Boolean)
        .map((name) => name[0] + name.slice(1).toLowerCase());
    case 'geonames-countries':
      return readText(path)
        .split(/\r?\n/)
        .filter((line) => line && !line.startsWith('#'))
        .flatMap((line) => {
          const cells = line.split('\t');
          return [...tokenize(cells[4] ?? ''), ...tokenize(cells[5] ?? '')];
        });
    default:
      throw new Error(`Unknown format "${file.format}" in ${file.path}`);
  }
}

const packs = new Map(config.packs.map((p) => [p.id, { ...p, files: new Map(), sources: new Map() }]));
const skipped = [];
const dirs = new Map();

for (const source of config.sources) {
  const pack = packs.get(source.pack);
  if (!pack) throw new Error(`${source.id}: unknown pack "${source.pack}"`);
  if (source.disabled) {
    skipped.push({ source, reason: source.disabled });
    console.log(`- ${source.id}: skipped (${source.disabled.split('.')[0]})`);
    continue;
  }
  const route = licenceRoute(source.licence);
  if (route.excluded) {
    skipped.push({ source, reason: `Left out: ${route.excluded}.` });
    continue;
  }
  let dir;
  try {
    dir = await fetchSource(source, cacheDir);
  } catch (error) {
    // The brief's rule: a source that can't be fetched is left out, never swapped.
    skipped.push({ source, reason: `Could not be fetched: ${error.message.split('\n')[0]}` });
    console.warn(`! ${source.id}: fetch failed, left out (${error.message.split('\n')[0]})`);
    continue;
  }
  dirs.set(source.id, dir);
  const name = fileName(route, source.variant);
  let words = source.files.flatMap((file) => extract(file, dir, dirs));
  // Names only count when capitalised (ADR 0013), so lowercase entries could never match.
  if (pack.match === 'names') words = words.filter((w) => /^\p{Lu}/u.test(w));
  const entry = pack.files.get(name) ?? { words: [], sources: [], licence: source.licence, variant: source.variant ?? null };
  for (const word of words) entry.words.push(word);
  entry.sources.push(source.id);
  pack.files.set(name, entry);
  pack.sources.set(source.id, { source, dir });
  console.log(`+ ${source.id}: ${words.length} words -> ${pack.id}/${name}`);
}

const pruner = prune ? await createPruner(['American', 'British'], join(cacheDir, 'harper-verdicts.json')) : null;
// For packs too big to lint whole: the dialect-dependent spellings to check.
const varcon = prune && dirs.has('scowl') ? parseVarcon(readFileSync(join(dirs.get('scowl'), 'varcon/varcon.txt'), 'utf8')) : null;

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const manifest = { packs: [] };

for (const pack of packs.values()) {
  if (pack.files.size === 0) continue;
  // Hoist before pruning, so Harper checks each shared word once, not twice.
  const hoisted = hoistSharedVariants(new Map([...pack.files].map(([name, e]) => [name, [...new Set(e.words)]])));
  const lists = new Map();
  for (const [name, unique] of hoisted) {
    // Harper's spelling check builds suggestions for every word it flags, which
    // makes it slow on lists that are nearly all unknown words (~50 words a
    // second). The Science and Medical packs are hundreds of thousands of such
    // words, so they only lint the words VarCon lists as dialect spellings
    // (ADR 0012): those are the ones that could override dialect advice.
    let kept = unique;
    if (pruner && pack.prune !== false) kept = await pruner(unique);
    else if (pruner && varcon) {
      const safe = new Set(await pruner(unique.filter((w) => varcon.has(w.toLowerCase()))));
      kept = unique.filter((w) => !varcon.has(w.toLowerCase()) || safe.has(w));
    }
    console.log(`  ${pack.id}/${name}: ${unique.length} unique, ${kept.length} after Harper (${new Date().toISOString().slice(11, 19)})`);
    lists.set(name, kept);
  }
  const deduped = dedupeAcrossFiles(lists);
  mkdirSync(join(outDir, pack.id), { recursive: true });
  const files = [];
  for (const [name, words] of deduped) {
    if (words.length === 0) continue;
    // A plain main.txt may exist only because variant files were hoisted into it.
    const entry = pack.files.get(name) ?? { sources: [], variant: null };
    const variant = name.match(/-(us|gb)\.txt$/)?.[1] ?? null;
    const sources = name.startsWith('main')
      ? [...new Set([...pack.files].filter(([n]) => n === name || (!variant && n.startsWith(name.replace(/\.txt$/, '-')))).flatMap(([, e]) => e.sources))]
      : entry.sources;
    const body = `${words.join('\n')}\n`;
    writeFileSync(join(outDir, pack.id, name), body);
    if (!name.startsWith('main')) {
      // A restrictive file carries its licence text beside it (ADR 0012).
      const texts = entry.sources.map((id) => {
        const { source, dir } = pack.sources.get(id);
        return `${source.name}\n${source.credit}\n\n${readFileSync(join(dir, source.licenceFile), 'utf8')}`;
      });
      writeFileSync(join(outDir, pack.id, name.replace(/\.txt$/, '.LICENSE.txt')), texts.join('\n\n----\n\n'));
    }
    files.push({
      name,
      variant,
      words: words.length,
      bytes: Buffer.byteLength(body),
      hash: createHash('sha256').update(body).digest('hex').slice(0, 16),
      // Every merged main file is published under CC BY 4.0 (dataset/LICENSE).
      licence: name.startsWith('main') ? 'CC-BY-4.0' : entry.licence.spdx,
      licenceClass: name.startsWith('main') ? 'permissive' : entry.licence.class,
      sources,
    });
  }
  if (files.length === 0) continue;
  manifest.packs.push({
    id: pack.id,
    name: pack.name,
    description: pack.description,
    match: pack.match,
    // Files within a pack are deduped against each other, so this counts
    // distinct words. A reader on one dialect gets slightly fewer (the
    // other dialect's variant file); the app shows that figure instead.
    words: files.reduce((sum, file) => sum + file.words, 0),
    files,
  });
}

writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
// Acamedic ships the full CC BY 4.0 legal code; reuse it rather than vendoring a copy.
const ccBy = dirs.has('acamedic') ? readFileSync(join(dirs.get('acamedic'), 'LICENSE'), 'utf8') : null;
writeFileSync(join(outDir, 'LICENSE'), renderLicence(ccBy));
writeFileSync(join(outDir, 'CREDITS.md'), renderCredits(config, manifest, skipped));
writeFileSync(join(outDir, 'README.md'), renderReadme(config, manifest, skipped));
if (!existsSync(join(outDir, 'manifest.json'))) process.exit(1);
console.log(`Wrote ${manifest.packs.length} packs to dataset/`);
