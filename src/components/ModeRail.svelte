<script lang="ts" module>
  export type Mode = 'panel' | 'inline' | 'word';
</script>

<script lang="ts">
  import { prefetchWord } from '../word/loader';

  let { value, onchange }: { value: Mode; onchange: (mode: Mode) => void } = $props();

  const modes: { id: Mode; label: string; hint: string }[] = [
    { id: 'panel', label: 'Side by side', hint: 'Your text and the corrected copy next to each other' },
    { id: 'inline', label: 'Inline', hint: 'Accept, ignore or revert fixes in your own text' },
    { id: 'word', label: 'Word file', hint: 'Check a .docx and download it corrected, formatting intact' },
  ];
</script>

<nav class="rail" aria-label="Checking mode">
  {#each modes as mode (mode.id)}
    <button
      type="button"
      class="mode"
      aria-pressed={value === mode.id}
      title={mode.hint}
      onclick={() => onchange(mode.id)}
      onpointerenter={mode.id === 'word' ? prefetchWord : undefined}
      ontouchstart={mode.id === 'word' ? prefetchWord : undefined}
      onfocus={mode.id === 'word' ? prefetchWord : undefined}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if mode.id === 'panel'}
          <rect x="3" y="4" width="8" height="16" rx="2" />
          <rect x="13" y="4" width="8" height="16" rx="2" />
        {:else if mode.id === 'word'}
          <path d="M7 3h7l5 5v13H7z" />
          <path d="M14 3v5h5" />
          <path d="M9.5 12l1.25 5 1.25-3.5 1.25 3.5 1.25-5" />
        {:else}
          <path d="M4 7h16M4 12h9M4 17h12" />
          <path d="M15 12.5q1.25-1.5 2.5 0t2.5 0" />
        {/if}
      </svg>
      <span>{mode.label}</span>
    </button>
  {/each}
</nav>

<style>
  .rail {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  .mode {
    display: grid;
    justify-items: center;
    gap: 4px;
    width: 76px;
    padding: 10px 4px 8px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transition:
      color 150ms var(--ease-out),
      background 150ms var(--ease-out);
  }

  .mode:hover {
    color: var(--text);
    background: var(--surface-2);
  }

  .mode[aria-pressed='true'] {
    color: var(--accent);
    background: var(--surface-2);
    border-color: var(--border);
  }

  svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Narrow screens: the rail becomes a two-button switch above the editor. */
  @media (width < 900px) {
    .rail {
      flex-direction: row;
    }

    .mode {
      flex: 1;
      width: auto;
      grid-auto-flow: column;
      align-items: center;
      gap: 8px;
      padding: 8px;
    }
  }
</style>
