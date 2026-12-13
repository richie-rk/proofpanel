import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accepts } from './dictionaries';

type WordLists = typeof import('./wordlists');

// A small dataset shaped like the real one: Medical has a merged file and a
// separate GPL file, Science has shared, US and British files.
const manifest = {
  packs: [
    { id: 'coding', name: 'Coding', description: '', match: 'domain', files: [file('main.txt')] },
    { id: 'medical', name: 'Medical', description: '', match: 'domain', files: [file('main.txt'), file('gpl-3.0.txt')] },
    {
      id: 'science',
      name: 'Science',
      description: '',
      match: 'domain',
      files: [file('main.txt'), file('main-us.txt', 'us'), file('main-gb.txt', 'gb')],
    },
    { id: 'names-places', name: 'Names and places', description: '', match: 'names', files: [file('main.txt')] },
  ],
};
const bodies: Record<string, string> = {
  'coding/main.txt': 'CloudFormation\nkubectl\n',
  'medical/main.txt': 'ibuprofen\n',
  'medical/gpl-3.0.txt': 'tachyarrhythmia\n',
  'science/main.txt': 'pharmacokinetics\n',
  'science/main-us.txt': 'immunolabeling\n',
  'science/main-gb.txt': 'immunolabelling\n',
  'names-places/main.txt': 'Kozhikode\n',
};

function file(name: string, variant: 'us' | 'gb' | null = null) {
  return { name, variant, words: 1, bytes: 10, hash: `h-${name}`, licence: 'CC-BY-4.0' };
}

let fetched: string[];
let store: Map<string, string>;

function fakeFetch(url: string) {
  fetched.push(url);
  const path = url.replace('/dictionaries/', '').split('?')[0];
  if (path === 'manifest.json') return Promise.resolve(new Response(JSON.stringify(manifest)));
  if (path in bodies) return Promise.resolve(new Response(bodies[path]));
  return Promise.resolve(new Response('', { status: 404 }));
}

const memoryStorage = () => ({
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
});

// A fresh module each time: it reads localStorage when it is imported.
async function fresh(): Promise<WordLists> {
  vi.resetModules();
  return import('./wordlists');
}

async function loaded(lists: WordLists, dialect: Parameters<WordLists['setDictionaryDialect']>[0] = 'American') {
  lists.setDictionaryDialect(dialect);
  await vi.waitFor(() => expect(fetched.filter((u) => !u.endsWith('manifest.json')).length).toBeGreaterThan(0));
  // Files load one after another; wait until the fetch log stops growing.
  let seen = -1;
  while (seen !== fetched.length) {
    seen = fetched.length;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const ok = (lists: WordLists, word: string) => accepts(word, lists.lexicon());

beforeEach(() => {
  fetched = [];
  store = new Map();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('localStorage', memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('wordlists', () => {
  it('flags pack words until their files land, then accepts them', async () => {
    const lists = await fresh();
    expect(ok(lists, 'CloudFormation')).toBe(false);
    await loaded(lists);
    for (const word of ['CloudFormation', 'ibuprofen', 'tachyarrhythmia', 'pharmacokinetics', 'Kozhikode']) {
      expect(ok(lists, word), word).toBe(true);
    }
    expect(ok(lists, 'kozhikode')).toBe(false);
    expect(fetched.every((url) => url.startsWith('/dictionaries/'))).toBe(true);
  });

  it('switches a pack of several files off and on at once, without fetching again', async () => {
    const lists = await fresh();
    await loaded(lists);
    const before = fetched.length;
    const notified = vi.fn();
    lists.subscribe(notified);

    lists.setPackOn('medical', false);
    expect(ok(lists, 'ibuprofen')).toBe(false);
    expect(ok(lists, 'tachyarrhythmia')).toBe(false);
    expect(ok(lists, 'CloudFormation')).toBe(true);
    expect(lists.isOn('medical')).toBe(false);

    lists.setPackOn('medical', true);
    expect(ok(lists, 'ibuprofen')).toBe(true);
    expect(ok(lists, 'tachyarrhythmia')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetched.slice(before).filter((url) => !url.endsWith('manifest.json'))).toEqual([]);
    expect(notified).toHaveBeenCalledTimes(2);
  });

  it('loads US spelling for American and Canadian, British for British, Australian and Indian', async () => {
    const lists = await fresh();
    await loaded(lists, 'Canadian');
    expect(ok(lists, 'immunolabeling')).toBe(true);
    expect(ok(lists, 'immunolabelling')).toBe(false);
    expect(fetched.some((url) => url.includes('main-gb.txt'))).toBe(false);

    for (const dialect of ['British', 'Australian', 'Indian'] as const) {
      await loaded(lists, dialect);
      expect(ok(lists, 'immunolabelling'), dialect).toBe(true);
      expect(ok(lists, 'immunolabeling'), dialect).toBe(false);
    }
    await loaded(lists, 'American');
    expect(ok(lists, 'immunolabeling')).toBe(true);
  });

  it('keeps switched-off packs and personal words for the next visit', async () => {
    let lists = await fresh();
    lists.setPackOn('coding', false);
    lists.addPersonal(['Kavach', 'Ravindran']);
    lists.addPersonal(['Kavach']);
    lists.removePersonal('Ravindran');

    lists = await fresh();
    expect(lists.isOn('coding')).toBe(false);
    expect(lists.isOn('medical')).toBe(true);
    expect(lists.personalWords()).toEqual(['Kavach']);
    expect(ok(lists, 'Kavach')).toBe(true);
    expect(ok(lists, 'kavach')).toBe(false);
  });

  it('adding a word that is already there changes nothing and notifies no one', async () => {
    const lists = await fresh();
    lists.addPersonal(['Kavach']);
    const notified = vi.fn();
    lists.subscribe(notified);
    lists.addPersonal(['Kavach']);
    expect(notified).not.toHaveBeenCalled();
  });

  it('falls back to every pack on and no personal words when storage is blocked', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    const lists = await fresh();
    expect(lists.isOn('coding')).toBe(true);
    expect(lists.personalWords()).toEqual([]);
    // Changes still work for this visit.
    lists.addPersonal(['Kavach']);
    expect(ok(lists, 'Kavach')).toBe(true);
  });

  it('ignores a stored value it cannot read', async () => {
    store.set('proofpanel:personal-words', '{not json');
    store.set('proofpanel:dictionaries-off', JSON.stringify(['coding', 42]));
    const lists = await fresh();
    expect(lists.personalWords()).toEqual([]);
    expect(lists.isOn('coding')).toBe(false);
  });
});
