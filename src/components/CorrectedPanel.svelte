<script lang="ts">
  import { toText, type Segment } from '../lib/correct';

  let { segments, empty }: { segments: Segment[]; empty: boolean } = $props();

  let label = $state('Copy');
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy() {
    clearTimeout(timer);
    try {
      // Plain text from the segments, so the highlights never reach the clipboard.
      await navigator.clipboard.writeText(toText(segments));
      label = 'Copied';
    } catch {
      label = 'Copy failed';
    }
    timer = setTimeout(() => (label = 'Copy'), 1500);
  }
</script>

<section class="panel" aria-labelledby="corrected-title">
  <div class="panel-header">
    <h2 class="panel-title" id="corrected-title">Corrected</h2>
    <button type="button" class="copy" onclick={copy} disabled={empty}>{label}</button>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex: keyboard users need to scroll long output -->
  <div class="output" tabindex="0" aria-labelledby="corrected-title">
    {#if empty}
      <p class="placeholder">Corrections appear here.</p>
    {:else}
      <!-- No whitespace between these tags: under pre-wrap it would render. -->
      <div class="text">{#each segments as segment}{#if segment.changed}<mark>{segment.text}</mark>{:else}{segment.text}{/if}{/each}</div>
    {/if}
  </div>
</section>

<style>
  .copy {
    border: 1px solid var(--accent);
    border-radius: 999px;
    padding: 4px 16px;
    background: var(--accent);
    color: var(--accent-text);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .copy:hover:not(:disabled) {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
  }

  .copy:disabled {
    border-color: var(--border);
    background: var(--surface);
    color: var(--muted);
    cursor: default;
  }

  .output {
    flex: 1;
    min-height: 240px;
    overflow-y: auto;
    padding: 18px 20px;
    outline: none;
  }

  .text {
    font-size: 1.0625rem;
    line-height: 1.7;
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }

  mark {
    background: var(--changed);
    color: inherit;
    border-radius: 3px;
    padding: 0 1px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  .placeholder {
    margin: 0;
    color: var(--muted);
  }
</style>
