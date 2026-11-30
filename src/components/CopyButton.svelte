<script lang="ts">
  let { text, disabled }: { text: () => string; disabled: boolean } = $props();

  let label = $state('Copy');
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy() {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(text());
      label = 'Copied';
    } catch {
      label = 'Copy failed';
    }
    timer = setTimeout(() => (label = 'Copy'), 1500);
  }
</script>

<button type="button" class="copy" onclick={copy} {disabled}>{label}</button>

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
</style>
