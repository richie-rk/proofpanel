<script lang="ts">
  let { failed, onretry }: { failed: boolean; onretry: () => void } = $props();
</script>

<!-- Keep in step with the boot markup in index.html, which shows the same
     screen before any script has run. Styles live in app.css for that reason. -->
{#if failed}
  <div class="loading" role="alert">
    <p class="loading-message">The grammar engine couldn't start in this browser.</p>
    <button type="button" class="loading-retry" onclick={onretry}>Retry</button>
  </div>
{:else}
  <div class="loading" role="status">
    <p class="loading-message">Setting up your grammar engine</p>
    <div class="loading-bar" role="progressbar" aria-label="Setting up your grammar engine"></div>
  </div>
{/if}
