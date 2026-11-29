<script lang="ts">
  import { DIALECTS, type Dialect } from '../lib/types';

  let { value, onchange }: { value: Dialect; onchange: (dialect: Dialect) => void } = $props();

  function pick(event: Event & { currentTarget: HTMLSelectElement }) {
    const picked = DIALECTS.find((dialect) => dialect === event.currentTarget.value);
    if (picked) onchange(picked);
  }
</script>

<label class="dialect">
  <span class="label">English</span>
  <select {value} onchange={pick}>
    {#each DIALECTS as dialect (dialect)}
      <option value={dialect}>{dialect}</option>
    {/each}
  </select>
</label>

<style>
  .dialect {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.875rem;
    color: var(--muted);
  }

  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 4px 12px;
    cursor: pointer;
  }

  select:hover {
    border-color: var(--accent);
  }
</style>
