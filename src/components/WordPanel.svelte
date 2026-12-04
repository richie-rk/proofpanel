<script lang="ts">
  import { untrack } from 'svelte';
  import type { Dialect } from '../lib/types';
  import { checkFile, correctedName } from '../lib/word';
  import DialectPicker from './DialectPicker.svelte';
  import { loadWord, prefetchWord } from '../word/loader';
  import type { WordHandle } from '../word/mount';

  // `recheck` goes up by one each time the dialect has finished switching.
  let {
    recheck,
    dialect,
    ondialect,
  }: { recheck: number; dialect: Dialect; ondialect: (dialect: Dialect) => void } = $props();

  const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  let input = $state<HTMLInputElement>();
  let container = $state<HTMLDivElement>();
  let handle: WordHandle | null = null;
  let name = $state('');
  let loading = $state(false);
  let saving = $state(false);
  let message = $state('');
  let count = $state<number | null>(null);
  let dragging = $state(false);

  const status = $derived(
    count === null ? 'Checking…' : count === 0 ? 'No issues found' : `${count} ${count === 1 ? 'issue' : 'issues'} to review`,
  );

  $effect(() => {
    void recheck;
    untrack(() => handle?.recheck());
  });

  function pick() {
    input?.click();
  }

  async function open(file: File | undefined) {
    if (!file) return;
    const verdict = checkFile(file.name, file.size);
    if (!verdict.ok) {
      message = verdict.message;
      return;
    }
    message = '';
    loading = true;
    try {
      const [word, buffer] = await Promise.all([loadWord(), file.arrayBuffer()]);
      handle ??= word.mount(container!, {
        onCount: (next) => (count = next),
        onOpen: pick,
        onSave: () => void download(),
        onFailure: () => {
          message =
            "That file couldn't be opened. It may be damaged, password-protected or not really a Word document. Open it in Word, save it as .docx, and try again.";
          name = '';
        },
        onError: (error) => {
          console.error('Proofpanel: the Word editor failed', error);
          message = 'Something went wrong showing that document. Try opening it again.';
          name = '';
        },
      });
      count = null;
      handle.open(new Uint8Array(buffer), file.name);
      name = file.name;
    } catch (error) {
      console.error('Proofpanel: Word support failed to load', error);
      message = "Word support couldn't load. Check your connection and try again.";
    } finally {
      loading = false;
    }
  }

  async function download() {
    if (!handle || saving) return;
    saving = true;
    try {
      const bytes = await handle.save();
      if (!bytes) throw new Error('nothing to save');
      const url = URL.createObjectURL(new Blob([bytes], { type: DOCX_TYPE }));
      const link = document.createElement('a');
      link.href = url;
      link.download = correctedName(name);
      link.click();
      // Give the download a moment to start before the URL goes away.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      console.error('Proofpanel: saving the Word document failed', error);
      message = "The document couldn't be saved. Try again.";
    } finally {
      saving = false;
    }
  }

  function chosen(event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    void open(target.files?.[0]);
    target.value = ''; // so choosing the same file again still fires
  }

  function dropped(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    void open(event.dataTransfer?.files[0]);
  }
</script>

<section
  class="panel word"
  aria-labelledby="word-title"
  ondragover={(event) => {
    event.preventDefault();
    dragging = true;
  }}
  ondragleave={(event) => {
    if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null)) dragging = false;
  }}
  ondrop={dropped}
>
  <div class="panel-header">
    <h2 class="panel-title" id="word-title">{name || 'Word document'}</h2>
    <div class="tools">
      <DialectPicker value={dialect} onchange={ondialect} />
      {#if name}
        <span class="count" aria-live="polite">{status}</span>
        <button type="button" class="quiet" onclick={pick}>Open another</button>
        <button type="button" class="primary" onclick={download} disabled={saving}>
          {saving ? 'Saving…' : 'Download corrected document'}
        </button>
      {/if}
    </div>
  </div>

  <input bind:this={input} type="file" accept=".docx,{DOCX_TYPE}" hidden onchange={chosen} />

  {#if message}
    <p class="message" role="alert">{message}</p>
  {/if}

  {#if !name}
    <div class="drop" class:dragging>
      {#if loading}
        <div class="spinner" role="status" aria-label="Opening the document"></div>
        <p>Opening your document…</p>
      {:else}
        <p class="lead">Check a Word document and keep its formatting.</p>
        <button
          type="button"
          class="primary"
          onclick={pick}
          onpointerenter={prefetchWord}
          ontouchstart={prefetchWord}
          onfocus={prefetchWord}
        >
          Open Word document
        </button>
        <p class="hint">or drop a .docx file here. It stays in this browser.</p>
      {/if}
    </div>
  {/if}

  <!-- React mounts here; kept in the page while hidden so the open document
       survives a switch to another mode and back. -->
  <div class="host" bind:this={container} hidden={!name}></div>
</section>

<style>
  .word {
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .count {
    font-size: 0.875rem;
    color: var(--muted);
  }

  .host {
    flex: 1;
    min-height: 0;
  }

  .host[hidden] {
    display: none;
  }

  .drop {
    flex: 1;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    margin: 16px;
    padding: 32px;
    border: 2px dashed var(--border-strong);
    border-radius: var(--radius);
    text-align: center;
    color: var(--muted);
  }

  .drop.dragging {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  .drop p {
    margin: 0;
  }

  .lead {
    font-size: 1.05rem;
    color: var(--text);
  }

  .hint {
    font-size: 0.875rem;
  }

  .message {
    margin: 12px 16px 0;
    padding: 10px 14px;
    border: 1px solid color-mix(in srgb, var(--issue) 50%, transparent);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--issue) 8%, transparent);
    color: var(--text);
    font-size: 0.9rem;
  }

  .primary,
  .quiet {
    border-radius: 999px;
    padding: 4px 14px;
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
    border-color: var(--accent-hover);
    background: var(--accent-hover);
  }

  .primary:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .drop .primary {
    padding: 8px 20px;
    font-size: 0.9375rem;
  }

  .quiet {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--muted);
  }

  .quiet:hover {
    color: var(--text);
    border-color: var(--border-strong);
  }

  .spinner {
    width: 28px;
    height: 28px;
    border: 3px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 2.4s;
    }
  }

  @media (width < 900px) {
    .word {
      height: max(480px, 80dvh);
    }

    .panel-header {
      flex-wrap: wrap;
    }

    .tools {
      flex-wrap: wrap;
    }
  }
</style>
