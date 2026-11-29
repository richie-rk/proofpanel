<script lang="ts">
  import { onMount } from 'svelte';
  import type { Issue } from '../lib/types';

  let {
    text = $bindable(''),
    issues,
    labelledby,
  }: { text: string; issues: Issue[]; labelledby: string } = $props();

  let textarea: HTMLTextAreaElement;
  let backdrop: HTMLDivElement;
  let selection = $state({ start: 0, end: 0 });

  type Piece = { text: string; issue: Issue | null };

  // The backdrop repeats the textarea's text character for character, with
  // each issue wrapped in a <mark>. Marks can't nest, so if two issues ever
  // overlap, the later one is clipped to start where the earlier one ends.
  const pieces = $derived.by(() => {
    const out: Piece[] = [];
    let cursor = 0;
    for (const issue of issues) {
      const start = Math.max(issue.start, cursor);
      if (start >= issue.end) continue;
      if (start > cursor) out.push({ text: text.slice(cursor, start), issue: null });
      out.push({ text: text.slice(start, issue.end), issue });
      cursor = issue.end;
    }
    out.push({ text: text.slice(cursor), issue: null });
    return out;
  });

  // A div drops a final empty line that a textarea keeps.
  const trailing = $derived(text.endsWith('\n') ? ' ' : '');

  // The marks sit under the textarea, so they can never be hovered. The caret
  // stands in for the pointer: an issue it touches is explained under the editor.
  const active = $derived(
    issues.find((issue) =>
      selection.start === selection.end
        ? issue.start <= selection.start && selection.start <= issue.end
        : issue.start < selection.end && selection.start < issue.end,
    ),
  );

  const quoted = (message: string) => message.replace(/`([^`]+)`/g, '“$1”');

  function trackSelection() {
    selection = { start: textarea.selectionStart, end: textarea.selectionEnd };
  }

  function syncScroll() {
    backdrop.scrollTop = textarea.scrollTop;
    backdrop.scrollLeft = textarea.scrollLeft;
  }

  // Re-sync after every re-render: new text can change the scroll height.
  $effect(() => {
    void pieces;
    syncScroll();
  });

  onMount(() => textarea.focus());
</script>

<svelte:document onselectionchange={trackSelection} />
<svelte:window onresize={syncScroll} />

<div class="editor">
  <div class="field">
    <!-- No whitespace between these tags: under pre-wrap it would render. -->
    <div class="layer backdrop" bind:this={backdrop} aria-hidden="true">{#each pieces as piece}{#if piece.issue}<mark class:flag-only={!piece.issue.fix}>{piece.text}</mark>{:else}{piece.text}{/if}{/each}{trailing}</div>
    <textarea
      class="layer input"
      bind:this={textarea}
      bind:value={text}
      onscroll={syncScroll}
      oninput={trackSelection}
      onkeyup={trackSelection}
      onpointerup={trackSelection}
      onselect={trackSelection}
      onfocus={trackSelection}
      spellcheck="false"
      autocomplete="off"
      placeholder="Your words, polished. Start typing."
      aria-labelledby={labelledby}
      aria-describedby="issue-explanation"
    ></textarea>
  </div>
  <p class="explanation" id="issue-explanation">
    <span aria-live="polite">
      {#if active}<strong>{active.category}</strong> · {quoted(active.message)}{/if}
    </span>
    {#if !active && issues.length > 0}
      <span class="hint">Move the cursor onto an underline to see why.</span>
    {/if}
  </p>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  .field {
    position: relative;
    flex: 1;
    min-height: 240px;
  }

  /* Every property that affects where a character lands is set here, once,
     for both layers. A single mismatch misaligns every underline below it. */
  .layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    border: 0;
    padding: 18px 20px;
    font-family: var(--font);
    font-size: 1.0625rem;
    font-weight: 400;
    font-style: normal;
    line-height: 1.7;
    letter-spacing: normal;
    word-spacing: normal;
    text-align: start;
    text-indent: 0;
    text-transform: none;
    tab-size: 4;
    white-space: pre-wrap;
    overflow-wrap: break-word;
    word-break: normal;
    /* The textarea's scrollbar would narrow its text column; reserving the
       gutter on both layers keeps their line wrapping identical. */
    scrollbar-gutter: stable;
  }

  .backdrop {
    overflow: hidden;
    color: transparent;
    pointer-events: none;
    user-select: none;
  }

  /* Room to scroll as far as the textarea can, whatever its padding rules. */
  .backdrop::after {
    content: '';
    display: block;
    height: 100%;
  }

  .input {
    overflow-x: hidden;
    overflow-y: auto;
    resize: none;
    background: transparent;
    color: var(--text);
    caret-color: var(--text);
    outline: none;
  }

  .input::placeholder {
    color: var(--muted);
  }

  mark {
    background: none;
    color: transparent;
    text-decoration-line: underline;
    text-decoration-style: wavy;
    text-decoration-color: var(--issue);
    text-decoration-thickness: 1.5px;
    text-decoration-skip-ink: none;
    text-underline-offset: 4px;
  }

  /* Flag-only: Harper noticed something but offers no fix. */
  mark.flag-only {
    text-decoration-style: dotted;
    text-decoration-thickness: 2px;
  }

  .explanation {
    margin: 0;
    min-height: calc(1.5em + 22px);
    padding: 10px 20px 12px;
    border-top: 1px solid var(--border);
    font-size: 0.9rem;
  }

  .hint {
    color: var(--muted);
  }
</style>
