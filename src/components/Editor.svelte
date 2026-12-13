<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Change, Edit } from '../lib/correct';
  import { SPELLING } from '../lib/dictionaries';
  import { layout } from '../lib/spans';
  import type { Fix, Issue } from '../lib/types';

  type Mode = 'panel' | 'inline';

  let {
    text = $bindable(''),
    issues,
    changes = [],
    mode = 'panel',
    labelledby,
    onfix,
    onignore,
    onadd,
    onrevert,
    onkeep,
  }: {
    text: string;
    issues: Issue[];
    changes?: Change[];
    mode?: Mode;
    labelledby: string;
    onfix?: (issue: Issue, fix: Fix) => void;
    onignore?: (issue: Issue) => void;
    onadd?: (issue: Issue) => void;
    onrevert?: (change: Change) => void;
    onkeep?: (change: Change) => void;
  } = $props();

  let textarea: HTMLTextAreaElement;
  let backdrop: HTMLDivElement;
  let field: HTMLDivElement;
  let editor: HTMLDivElement;
  let card = $state<HTMLDivElement>();
  let selection = $state({ start: 0, end: 0 });
  let focused = $state(false);
  let dismissed = $state('');
  // Where the caret was left by an accept or revert. The card stays closed
  // there, so a fix doesn't immediately greet you with its own Revert card.
  let quietAt = $state(-1);
  let position = $state<{ top: number; left: number } | null>(null);

  const inline = $derived(mode === 'inline');

  // The backdrop repeats the textarea's text character for character, with
  // each issue (and, inline, each accepted change) wrapped in a <mark>.
  const pieces = $derived(layout(text, issues, inline ? changes : []));

  // A div drops a final empty line that a textarea keeps.
  const trailing = $derived(text.endsWith('\n') ? ' ' : '');

  // The marks sit under the textarea, so they can never be hovered. The caret
  // stands in for the pointer: an issue it touches is explained under the
  // editor, or, inline, opened in a card.
  const touches = (span: { start: number; end: number }) =>
    selection.start === selection.end
      ? span.start <= selection.start && selection.start <= span.end
      : span.start < selection.end && selection.start < span.end;
  const active = $derived(issues.find(touches));
  const activeChange = $derived(inline && !active ? changes.find(touches) : undefined);

  // Names what the card is about, so Escape dismisses that one target. The
  // card comes back when the caret moves to another, or on a click.
  const target = $derived(
    active ? `i${active.start}:${active.end}` : activeChange ? `c${activeChange.start}:${activeChange.end}` : '',
  );
  const quiet = $derived(selection.start === selection.end && selection.start === quietAt);
  const showCard = $derived(inline && focused && target !== '' && target !== dismissed && !quiet);

  const quoted = (message: string) => message.replace(/`([^`]+)`/g, '“$1”');

  function label(fix: Fix, issue: Issue): string {
    if (fix.type === 'replace') return fix.text || 'Remove';
    if (fix.type === 'remove') return `Remove “${text.slice(issue.start, issue.end).trim()}”`;
    return `Add “${fix.text}”`;
  }

  // Harper can offer suggestions that differ only in whitespace ("They're"
  // and "They're "), which would look like duplicate buttons. Show each label
  // once, keeping Harper's first, best-ranked version.
  const choices = $derived.by(() => {
    if (!active) return [];
    const seen = new Set<string>();
    return active.fixes
      .map((fix) => ({ fix, label: label(fix, active).trim() }))
      .filter(({ label }) => !seen.has(label) && seen.add(label))
      .slice(0, 4);
  });

  function trackSelection() {
    selection = { start: textarea.selectionStart, end: textarea.selectionEnd };
  }

  function syncScroll() {
    backdrop.scrollTop = textarea.scrollTop;
    backdrop.scrollLeft = textarea.scrollLeft;
    void place();
  }

  // Applies an edit through the textarea itself, so it lands on the browser's
  // own undo stack and Ctrl+Z reverses it like typing. execCommand is
  // deprecated but is still the only API that does this; setRangeText is the
  // fallback, without undo.
  export function replace(edit: Edit) {
    textarea.focus();
    textarea.setSelectionRange(edit.from, edit.to);
    const done = edit.insert
      ? document.execCommand('insertText', false, edit.insert)
      : edit.from === edit.to || document.execCommand('delete');
    if (!done) {
      textarea.setRangeText(edit.insert, edit.from, edit.to, 'end');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    trackSelection();
    quietAt = textarea.selectionStart;
  }

  // Places the card under the active mark, or above it near the bottom.
  async function place() {
    if (!showCard) return;
    await tick();
    const mark = backdrop.querySelector('mark.active');
    if (!mark || !card) return (position = null);
    const box = field.getBoundingClientRect();
    const rect = mark.getBoundingClientRect();
    if (rect.bottom < box.top || rect.top > box.bottom) return (position = null);
    const height = card.offsetHeight;
    const width = card.offsetWidth;
    let top = rect.bottom - box.top + 6;
    if (top + height > box.height && rect.top - box.top - height - 6 > 0) top = rect.top - box.top - height - 6;
    const left = Math.min(Math.max(rect.left - box.left, 8), box.width - width - 8);
    position = { top, left };
  }

  function act(run: () => void) {
    run();
    textarea.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && showCard) {
      dismissed = target;
      event.preventDefault();
    }
  }

  // Focus may move from the textarea into the card; the card stays while
  // focus is anywhere in the editor.
  function onfocusout(event: FocusEvent) {
    if (!editor.contains(event.relatedTarget as Node | null)) focused = false;
  }

  // Re-sync after every re-render: new text can change the scroll height.
  $effect(() => {
    void pieces;
    syncScroll();
  });

  $effect(() => {
    void target;
    void showCard;
    void place();
  });

  onMount(() => textarea.focus());
</script>

<svelte:document onselectionchange={trackSelection} />
<svelte:window onresize={syncScroll} />

<div class="editor" bind:this={editor} onfocusin={() => (focused = true)} {onfocusout}>
  <div class="field" bind:this={field}>
    <!-- No whitespace between these tags: under pre-wrap it would render. -->
    <div class="layer backdrop" bind:this={backdrop} aria-hidden="true">{#each pieces as piece}{#if piece.issue}<mark class:flag-only={piece.issue.fixes.length === 0} class:active={piece.issue === active && showCard}>{piece.text}</mark>{:else if piece.change}<mark class="change" class:empty={piece.text === ''} class:active={piece.change === activeChange && showCard}>{piece.text}</mark>{:else}{piece.text}{/if}{/each}{trailing}</div>
    <textarea
      class="layer input"
      bind:this={textarea}
      bind:value={text}
      onscroll={syncScroll}
      oninput={trackSelection}
      onkeyup={trackSelection}
      {onkeydown}
      onpointerdown={() => ((dismissed = ''), (quietAt = -1))}
      onpointerup={trackSelection}
      onselect={trackSelection}
      onfocus={trackSelection}
      spellcheck="false"
      autocomplete="off"
      placeholder="Your words, polished. Start typing."
      aria-labelledby={labelledby}
      aria-describedby="issue-explanation"
    ></textarea>
    {#if showCard}
      <!-- After the textarea in the DOM, so Tab moves straight into it. -->
      <div
        class="card"
        bind:this={card}
        role="group"
        aria-label={active ? 'Suggestions' : 'Accepted change'}
        style:top="{position?.top ?? 0}px"
        style:left="{position?.left ?? 0}px"
        style:visibility={position ? 'visible' : 'hidden'}
      >
        {#if active}
          <p class="card-message"><strong>{active.category}</strong> · {quoted(active.message)}</p>
          <div class="card-actions">
            {#each choices as { fix, label: text }, index (index)}
              <button
                type="button"
                class={index === 0 ? 'suggestion' : 'alternative'}
                onclick={() => act(() => onfix?.(active, fix))}
              >
                {text}
              </button>
            {/each}
            {#if onadd && active.category === SPELLING}
              <button type="button" class="quiet" onclick={() => act(() => onadd?.(active))}>Add to dictionary</button>
            {/if}
            <button type="button" class="quiet" onclick={() => act(() => onignore?.(active))}>Ignore</button>
          </div>
        {:else if activeChange}
          <p class="card-message">
            {#if activeChange.original}Changed from “{activeChange.original.trim()}”{:else}Added by Proofpanel{/if}
          </p>
          <div class="card-actions">
            <button type="button" class="suggestion" onclick={() => act(() => onrevert?.(activeChange))}>Revert</button>
            <button type="button" class="quiet" onclick={() => act(() => onkeep?.(activeChange))}>Keep</button>
          </div>
        {/if}
      </div>
    {/if}
  </div>
  <p class="explanation" id="issue-explanation">
    <span aria-live="polite">
      {#if active}<strong>{active.category}</strong> · {quoted(active.message)}{/if}
    </span>
    {#if !active && issues.length > 0}
      <span class="hint">
        {inline ? 'Click an underlined word for suggestions.' : 'Move the cursor onto an underline to see why.'}
      </span>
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

  /* The word the open card is about. Background only: anything that takes
     space here would push the backdrop out of line with the textarea. */
  mark.active {
    background: color-mix(in srgb, var(--issue) 14%, transparent);
    border-radius: 2px;
  }

  /* A fix the user accepted inline, revertible until they type over it. */
  mark.change {
    background: var(--changed);
    text-decoration: none;
    border-radius: 2px;
  }

  mark.change.active {
    background: color-mix(in srgb, var(--accent) 30%, transparent);
  }

  /* A removal leaves no text to highlight, so a thin bar marks where it was.
     Absolutely positioned, so it takes no room in the line. */
  mark.change.empty {
    position: relative;
  }

  mark.change.empty::after {
    content: '';
    position: absolute;
    top: 0.2em;
    left: -1px;
    width: 2px;
    height: 1.2em;
    border-radius: 1px;
    background: var(--accent);
  }

  .card {
    position: absolute;
    z-index: 2;
    width: min(360px, calc(100% - 16px));
    padding: 12px 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow);
    font-size: 0.9rem;
  }

  .card-message {
    margin: 0 0 10px;
    color: var(--muted);
  }

  .card-message strong {
    color: var(--text);
  }

  .card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .card-actions button {
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .suggestion {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--accent-text);
  }

  .suggestion:hover {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .alternative {
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent);
  }

  .alternative:hover {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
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
