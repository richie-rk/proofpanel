<script lang="ts">
  import { toText, type Segment } from '../lib/correct';
  import CopyButton from './CopyButton.svelte';

  let { segments, empty }: { segments: Segment[]; empty: boolean } = $props();
</script>

<section class="panel" aria-labelledby="corrected-title">
  <div class="panel-header">
    <h2 class="panel-title" id="corrected-title">Corrected</h2>
    <!-- Plain text from the segments, so the highlights never reach the clipboard. -->
    <CopyButton text={() => toText(segments)} disabled={empty} />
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
