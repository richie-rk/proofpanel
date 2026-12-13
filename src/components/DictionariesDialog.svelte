<script lang="ts">
  import { exportWords, parseWords } from '../lib/dictionaries';
  import type { Dialect } from '../lib/types';
  import {
    addPersonal,
    isOn,
    packWords,
    packs as listPacks,
    personalWords,
    removePersonal,
    setPackOn,
  } from '../lib/wordlists';

  // `version` goes up whenever wordlists.ts changes, so the lists below
  // re-read it; `dialect` picks which variant counts are shown.
  let {
    open = $bindable(false),
    dialect,
    version,
  }: { open: boolean; dialect: Dialect; version: number } = $props();

  let dialog: HTMLDialogElement;
  let draft = $state('');
  let importInput: HTMLInputElement;
  let note = $state('');

  const packs = $derived.by(() => {
    void version;
    void dialect;
    return listPacks().map((pack) => ({ ...pack, on: isOn(pack.id), words: packWords(pack) }));
  });
  const personal = $derived.by(() => {
    void version;
    return personalWords();
  });

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });

  const count = (n: number) => n.toLocaleString('en-US');

  function add(event: SubmitEvent) {
    event.preventDefault();
    const words = parseWords(draft);
    if (words.length === 0) return;
    const before = personal.length;
    addPersonal(words);
    const added = personalWords().length - before;
    note = added === words.length ? '' : `${words.length - added} already in your words`;
    draft = '';
  }

  async function importFile(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = ''; // so choosing the same file again still fires
    if (!file) return;
    const words = parseWords(await file.text());
    const before = personalWords().length;
    addPersonal(words);
    note = `Imported ${count(personalWords().length - before)} new ${personalWords().length - before === 1 ? 'word' : 'words'}`;
  }

  function exportFile() {
    const blob = new Blob([exportWords(personal)], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'proofpanel-words.txt';
    link.click();
    URL.revokeObjectURL(url);
  }
</script>

<dialog
  bind:this={dialog}
  class="dictionaries"
  aria-labelledby="dictionaries-title"
  onclose={() => (open = false)}
  onclick={(event) => {
    // A click on the backdrop lands on the dialog element itself.
    if (event.target === dialog) dialog.close();
  }}
>
  <div class="sheet">
    <header class="head">
      <h2 id="dictionaries-title">Dictionaries</h2>
      <button type="button" class="close" aria-label="Close" onclick={() => dialog.close()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </header>

    <section aria-labelledby="packs-title">
      <h3 id="packs-title">Word packs</h3>
      <p class="hint">Words from these packs aren't flagged as misspelled. Switch off any you don't need.</p>
      {#if packs.length === 0}
        <p class="hint">Loading packs…</p>
      {:else}
        <ul class="packs">
          {#each packs as pack (pack.id)}
            <li>
              <label class="pack">
                <span class="pack-text">
                  <span class="pack-name">{pack.name}</span>
                  <span class="pack-description">{pack.description}</span>
                  <span class="pack-count">{count(pack.words)} words</span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  class="switch"
                  checked={pack.on}
                  onchange={(event) => setPackOn(pack.id, event.currentTarget.checked)}
                />
              </label>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section aria-labelledby="personal-title">
      <h3 id="personal-title">Your words</h3>
      <p class="hint">
        Names, products and terms you use. Add them here ahead of time, or choose “Add to dictionary” on a flagged
        word. They match exactly as typed. They stay in this browser, so export them to keep a copy.
      </p>
      <form class="add" onsubmit={add}>
        <label class="visually-hidden" for="personal-input">Words to add</label>
        <textarea
          id="personal-input"
          rows="2"
          bind:value={draft}
          placeholder="One per line, or separated by commas"
          onkeydown={(event) => {
            // Enter adds; Shift+Enter starts a new line for pasting a list by hand.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        ></textarea>
        <button type="submit" class="primary" disabled={!draft.trim()}>Add</button>
      </form>
      {#if note}<p class="hint" aria-live="polite">{note}</p>{/if}

      {#if personal.length > 0}
        <ul class="words" aria-label="Your words">
          {#each personal as word (word)}
            <li class="word">
              <span>{word}</span>
              <button type="button" aria-label="Remove {word}" onclick={() => removePersonal(word)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
              </button>
            </li>
          {/each}
        </ul>
      {/if}

      <div class="files">
        <input bind:this={importInput} type="file" accept=".txt,text/plain" hidden onchange={importFile} />
        <button type="button" class="secondary" onclick={() => importInput.click()}>Import</button>
        <button type="button" class="secondary" onclick={exportFile} disabled={personal.length === 0}>
          Export{personal.length > 0 ? ` (${count(personal.length)})` : ''}
        </button>
      </div>
    </section>

    <p class="credits">
      Packs are built from open word lists.
      <a href="https://github.com/richie-rk/proofpanel/blob/main/dataset/CREDITS.md" target="_blank" rel="noreferrer"
        >See credits</a
      >
    </p>
  </div>
</dialog>

<style>
  .dictionaries {
    width: min(560px, calc(100vw - 32px));
    max-height: min(760px, calc(100dvh - 32px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  .dictionaries::backdrop {
    background: light-dark(rgb(11 14 28 / 0.32), rgb(0 0 0 / 0.6));
  }

  .dictionaries[open] {
    animation: rise 180ms var(--ease-out);
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dictionaries[open] {
      animation: none;
    }
  }

  .sheet {
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 20px 22px 18px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-strong);
  }

  h3 {
    margin: 0 0 4px;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-strong);
  }

  .hint {
    margin: 0 0 10px;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--muted);
  }

  .close,
  .word button {
    display: inline-grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .close {
    width: 32px;
    height: 32px;
    border-radius: 999px;
  }

  .close:hover,
  .word button:hover {
    color: var(--accent);
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
  }

  .packs,
  .words {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .packs {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }

  .packs li + li {
    border-top: 1px solid var(--border);
  }

  .pack {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 10px 12px;
    cursor: pointer;
  }

  .pack-text {
    flex: 1;
    display: grid;
    gap: 2px;
  }

  .pack-name {
    font-size: 0.875rem;
    font-weight: 600;
  }

  .pack-description,
  .pack-count {
    font-size: 0.8125rem;
    color: var(--muted);
  }

  .pack-count {
    font-variant-numeric: tabular-nums;
  }

  /* A native checkbox drawn as a switch: keyboard, focus and screen-reader
     behaviour all stay the browser's own. */
  .switch {
    appearance: none;
    flex: none;
    position: relative;
    width: 36px;
    height: 20px;
    margin: 0;
    border-radius: 999px;
    background: var(--border-strong);
    cursor: pointer;
    transition: background 150ms var(--ease-out);
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 999px;
    background: var(--surface);
    transition: transform 150ms var(--ease-out);
  }

  .switch:checked {
    background: var(--accent);
  }

  .switch:checked::after {
    transform: translateX(16px);
  }

  .switch:focus-visible,
  button:focus-visible,
  textarea:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .add {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }

  textarea {
    flex: 1;
    min-height: 40px;
    resize: vertical;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 0.875rem;
  }

  .primary,
  .secondary {
    border-radius: 999px;
    padding: 7px 16px;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .primary {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--accent-text);
  }

  .primary:hover:not(:disabled) {
    background: var(--accent-hover);
  }

  .secondary {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
  }

  .secondary:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .words {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 160px;
    overflow-y: auto;
    margin-bottom: 10px;
  }

  .word {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px 4px 3px 10px;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.8125rem;
  }

  .word button {
    width: 22px;
    height: 22px;
    border-radius: 999px;
  }

  .word svg {
    width: 14px;
    height: 14px;
  }

  .files {
    display: flex;
    gap: 8px;
  }

  .credits {
    margin: 0;
    padding-top: 12px;
    border-top: 1px solid var(--border);
    font-size: 0.8125rem;
    color: var(--muted);
  }

  .credits a {
    color: inherit;
    text-underline-offset: 3px;
  }

  .credits a:hover {
    color: var(--accent);
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
