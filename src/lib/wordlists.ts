// Loads the dictionary packs and keeps the user's pack choices and personal
// words. Plain TypeScript with a subscribe() hook rather than Svelte state,
// because Word mode's React proofreader listens too. The matching rules live
// in the pure dictionaries.ts.
import { filesFor, mergeWords, sortedWordList, type Lexicon, type Variant, type WordList } from './dictionaries';
import type { Dialect } from './types';

export interface PackFile {
  name: string;
  variant: Variant | null;
  words: number;
  bytes: number;
  hash: string;
  licence: string;
}

export interface Pack {
  id: string;
  name: string;
  description: string;
  match: 'domain' | 'names';
  files: PackFile[];
}

// dataset/ is served here by the Vite plugin in vite.config.ts.
const BASE = '/dictionaries/';
// Stores the packs switched OFF, so a pack added in a later release starts on.
const OFF_KEY = 'proofpanel:dictionaries-off';
const PERSONAL_KEY = 'proofpanel:personal-words';

let manifest: Pack[] = [];
let manifestLoad: Promise<void> | null = null;
let dialect: Dialect = 'American';
const off = new Set<string>(readList(OFF_KEY));
let personal: string[] = readList(PERSONAL_KEY);
const files = new Map<string, WordList>(); // by URL, so a rebuilt file is a new entry
const fetching = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let snapshot: Lexicon | null = null;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed() {
  snapshot = null;
  for (const listener of listeners) listener();
}

const urlOf = (pack: Pack, file: PackFile) => `${BASE}${pack.id}/${file.name}?v=${file.hash}`;

// What the filter should accept right now: loaded files of enabled packs for
// the current dialect, plus personal words. A pack still downloading simply
// isn't in it yet, so its words stay flagged until it lands.
export function lexicon(): Lexicon {
  if (snapshot) return snapshot;
  const domain: WordList[] = [];
  const names: WordList[] = [];
  for (const pack of manifest) {
    if (off.has(pack.id)) continue;
    for (const file of filesFor(pack.files, dialect)) {
      const list = files.get(urlOf(pack, file));
      if (list) (pack.match === 'names' ? names : domain).push(list);
    }
  }
  snapshot = { domain, names, personal: new Set(personal) };
  return snapshot;
}

export const packs = (): readonly Pack[] => manifest;
export const isOn = (id: string) => !off.has(id);
export const personalWords = (): readonly string[] => personal;
export const packWords = (pack: Pack) => filesFor(pack.files, dialect).reduce((sum, f) => sum + f.words, 0);

// Starts fetching once the browser is idle, after Harper is up, so the packs
// never compete with first paint or the first check. Same origin only, like
// the WASM and the Word chunk (ADR 0014).
export function loadWhenIdle(next: Dialect): void {
  dialect = next;
  const run = () => void load();
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 5_000 });
  else setTimeout(run, 1_000); // Safari has no requestIdleCallback
}

export function setDictionaryDialect(next: Dialect): void {
  dialect = next;
  changed(); // the variant files swap at once; any not yet fetched follow
  void load();
}

export function setPackOn(id: string, on: boolean): void {
  if (on) off.delete(id);
  else off.add(id);
  writeJson(OFF_KEY, [...off]);
  changed();
  if (on) void load();
}

export function addPersonal(words: readonly string[]): void {
  const next = mergeWords(personal, words);
  if (next.length === personal.length) return;
  personal = next;
  writeJson(PERSONAL_KEY, personal);
  changed();
}

export function removePersonal(word: string): void {
  personal = personal.filter((w) => w !== word);
  writeJson(PERSONAL_KEY, personal);
  changed();
}

async function load(): Promise<void> {
  try {
    manifestLoad ??= fetchManifest().catch((error: unknown) => {
      manifestLoad = null; // offline or mid-deploy: try again next time
      throw error;
    });
    await manifestLoad;
  } catch (error) {
    console.error('Proofpanel: the dictionary packs failed to load', error);
    return;
  }
  // One pack at a time, smallest first, so the common packs land quickly and
  // the large Science pack doesn't hold them up.
  const wanted = manifest
    .filter((pack) => !off.has(pack.id))
    .flatMap((pack) => filesFor(pack.files, dialect).map((file) => ({ pack, file })))
    .sort((a, b) => a.file.bytes - b.file.bytes);
  for (const { pack, file } of wanted) await fetchFile(urlOf(pack, file));
}

async function fetchManifest(): Promise<void> {
  // Revalidated every visit: it names the current hash of every pack file.
  const response = await fetch(`${BASE}manifest.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  manifest = ((await response.json()) as { packs: Pack[] }).packs;
  changed();
}

function fetchFile(url: string): Promise<void> {
  if (files.has(url)) return Promise.resolve();
  const pending =
    fetching.get(url) ??
    (async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        files.set(url, sortedWordList(await response.text()));
        changed();
      } catch (error) {
        console.error(`Proofpanel: could not load ${url}`, error);
      } finally {
        fetching.delete(url);
      }
    })();
  fetching.set(url, pending);
  return pending;
}

function readList(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return []; // storage blocked, or a value we can't read
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable (private mode, blocked site data): the change lasts this visit.
  }
}
