// The only part of Word support in the main bundle. React and docx-editor
// (several MB) sit in a lazy chunk; everything that wants it goes through this
// one promise, so the chunk is fetched once however many triggers fire.
type WordModule = typeof import('./mount');

let loading: Promise<WordModule> | null = null;

export function loadWord(): Promise<WordModule> {
  loading ??= import('./mount').catch((error: unknown) => {
    loading = null; // a failed fetch (offline, new deploy) can be retried
    throw error;
  });
  return loading;
}

// Warm the chunk once the browser is idle, after Harper has started. Skipped
// on a data-saver connection: there it waits for the user to reach for it.
export function prefetchWordWhenIdle(): void {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  const run = () => void loadWord().catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 10_000 });
  else setTimeout(run, 2_000); // Safari has no requestIdleCallback
}

// Hover, touch and focus mean the user is about to ask for it; on phones there
// is no hover, so touchstart covers the gap before the tap lands.
export function prefetchWord(): void {
  void loadWord().catch(() => {});
}
