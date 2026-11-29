<script lang="ts">
  import { onMount } from 'svelte';

  type Theme = 'light' | 'dark';

  // Shared with the boot script in index.html, which applies the saved theme
  // before first paint so a dark-theme visitor never sees a light flash.
  const THEME_KEY = 'proofpanel:theme';
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  let theme = $state<Theme>(current());

  function current(): Theme {
    const set = document.documentElement.dataset.theme;
    if (set === 'light' || set === 'dark') return set;
    return media.matches ? 'dark' : 'light';
  }

  function toggle() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage unavailable: the choice lasts this visit.
    }
  }

  // Until the visitor picks, the icon follows a system theme change.
  onMount(() => {
    const follow = () => (theme = current());
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  });

  const label = $derived(theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
</script>

<button type="button" class="toggle" onclick={toggle} aria-label={label} title={label}>
  {#if theme === 'dark'}
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  {:else}
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  {/if}
</button>

<style>
  .toggle {
    display: inline-grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--muted);
    cursor: pointer;
    transition:
      color 150ms var(--ease-out),
      border-color 150ms var(--ease-out);
  }

  .toggle:hover {
    color: var(--accent);
    border-color: var(--accent);
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
