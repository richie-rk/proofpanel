import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Stands in for the lazy chunk; counting evaluations counts fetches.
const evaluated = { count: 0 };

type Idle = (run: () => void) => void;

function fakeBrowser({ saveData = false, idle }: { saveData?: boolean; idle?: Idle } = {}) {
  vi.stubGlobal('navigator', { connection: { saveData } });
  vi.stubGlobal('window', idle ? { requestIdleCallback: idle } : {});
  if (idle) vi.stubGlobal('requestIdleCallback', idle);
}

describe('word loader', () => {
  beforeEach(() => {
    vi.resetModules();
    evaluated.count = 0;
    vi.doMock('./mount', () => {
      evaluated.count++;
      return { mount: () => {} };
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('fetches the chunk once however many triggers fire', async () => {
    fakeBrowser();
    const { loadWord, prefetchWord } = await import('./loader');
    prefetchWord();
    prefetchWord();
    const [a, b] = await Promise.all([loadWord(), loadWord()]);
    expect(a).toBe(b);
    expect(evaluated.count).toBe(1);
  });

  it('prefetches when the browser is idle', async () => {
    let queued: (() => void) | undefined;
    fakeBrowser({ idle: (run) => (queued = run) });
    const { loadWord, prefetchWordWhenIdle } = await import('./loader');
    prefetchWordWhenIdle();
    expect(evaluated.count).toBe(0);
    queued?.();
    await loadWord();
    expect(evaluated.count).toBe(1);
  });

  it('skips the idle prefetch on a data-saver connection', async () => {
    const idle = vi.fn();
    fakeBrowser({ saveData: true, idle });
    const { prefetchWordWhenIdle } = await import('./loader');
    prefetchWordWhenIdle();
    expect(idle).not.toHaveBeenCalled();
  });

  it('falls back to a timer where requestIdleCallback is missing (Safari)', async () => {
    vi.useFakeTimers();
    fakeBrowser();
    const { loadWord, prefetchWordWhenIdle } = await import('./loader');
    prefetchWordWhenIdle();
    await vi.runAllTimersAsync();
    await loadWord();
    expect(evaluated.count).toBe(1);
  });
});
