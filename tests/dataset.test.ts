// dataset/ as committed must agree with its manifest: the app fetches files by
// the manifest's hash and shows its counts, and other projects read it as is.
import { describe, expect, it } from 'vitest';
import sources from '../dictionaries/sources.json';

interface ManifestFile {
  name: string;
  variant: 'us' | 'gb' | null;
  words: number;
  bytes: number;
  hash: string;
  licence: string;
  licenceClass: string;
  sources: string[];
}

interface ManifestPack {
  id: string;
  name: string;
  description: string;
  match: 'domain' | 'names';
  words: number;
  files: ManifestFile[];
}

// Read through Vite: the app tsconfig, which covers tests/, has no Node types.
const texts = import.meta.glob<string>('../dataset/**/*.txt', { query: '?raw', import: 'default', eager: true });
const manifest = import.meta.glob<{ packs: ManifestPack[] }>('../dataset/manifest.json', { import: 'default', eager: true })[
  '../dataset/manifest.json'
];
const sourceIds = new Set(sources.sources.map((source) => source.id));

const linesOf = (text: string) => text.split('\n').filter(Boolean);

async function hashOf(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

describe('dataset/manifest.json', () => {
  it('lists every pack with a total that is the sum of its files', () => {
    expect(manifest.packs.length).toBeGreaterThan(0);
    for (const pack of manifest.packs) {
      expect(pack.words, pack.id).toBe(pack.files.reduce((sum, file) => sum + file.words, 0));
    }
  });

  for (const pack of manifest.packs) {
    for (const file of pack.files) {
      it(`matches ${pack.id}/${file.name}`, async () => {
        const text = texts[`../dataset/${pack.id}/${file.name}`];
        expect(text, 'file exists').toBeTypeOf('string');
        const words = linesOf(text);
        expect(words.length).toBe(file.words);
        expect(new TextEncoder().encode(text).length).toBe(file.bytes);
        expect(await hashOf(text)).toBe(file.hash);
        // Sorted by UTF-16 code unit with no repeats: the app binary-searches it.
        for (let i = 1; i < words.length; i++) expect(words[i - 1] < words[i]).toBe(true);
        for (const id of file.sources) expect(sourceIds).toContain(id);
      });
    }
  }

  it('keeps copyleft, share-alike and non-commercial words out of the merged files, with their licence beside them', () => {
    for (const pack of manifest.packs) {
      const permissive = pack.files.filter((file) => file.licenceClass === 'permissive');
      const restrictive = pack.files.filter((file) => file.licenceClass !== 'permissive');
      for (const file of permissive) expect(file.licence).toBe('CC-BY-4.0');
      for (const file of restrictive) {
        expect(texts[`../dataset/${pack.id}/${file.name.replace(/\.txt$/, '.LICENSE.txt')}`], `${pack.id}/${file.name} licence`).toBeTruthy();
        // Deduped against the pack's permissive files, never the other way round.
        const words = linesOf(texts[`../dataset/${pack.id}/${file.name}`]);
        const merged = new Set(permissive.flatMap((f) => linesOf(texts[`../dataset/${pack.id}/${f.name}`])));
        expect(words.filter((word) => merged.has(word))).toEqual([]);
      }
    }
  });
});
