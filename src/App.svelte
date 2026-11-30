<script lang="ts">
  import { onMount } from 'svelte';
  import CorrectedPanel from './components/CorrectedPanel.svelte';
  import DialectPicker from './components/DialectPicker.svelte';
  import Footer from './components/Footer.svelte';
  import Editor from './components/Editor.svelte';
  import LoadingScreen from './components/LoadingScreen.svelte';
  import ThemeToggle from './components/ThemeToggle.svelte';
  import { applyFixes, selectFixes } from './lib/correct';
  import { check, ready, setDialect } from './lib/engine';
  import { rebase } from './lib/spans';
  import { DIALECTS, type CheckResult, type Dialect } from './lib/types';

  type Phase = 'loading' | 'ready' | 'error';

  const DEBOUNCE_MS = 150;
  const DIALECT_KEY = 'proofpanel:dialect';

  let phase = $state<Phase>('loading');
  let text = $state('');
  // The last result the engine returned. What the panels show is derived from
  // it and the live text; nothing else is stored.
  let result = $state<CheckResult>({ text: '', issues: [] });
  let dialect = $state<Dialect>(savedDialect());
  let switching = $state(false);

  // Issues refer to result.text; rebase moves them onto what's being typed.
  const issues = $derived(rebase(result.issues, result.text, text));
  // The corrected panel and the counts describe the text that was checked,
  // so they show the last result until the next one lands.
  const segments = $derived(applyFixes(result.text, result.issues));
  const fixed = $derived(selectFixes(result.issues).length);
  const status = $derived.by(() => {
    if (switching) return `Switching to ${dialect} English…`;
    if (!text || !result.text) return '';
    const total = result.issues.length;
    if (total === 0) return 'No issues found';
    const judgement = total - fixed;
    return `${fixed} fixed · ${judgement} ${judgement === 1 ? 'needs' : 'need'} your judgement`;
  });

  let timer: ReturnType<typeof setTimeout> | undefined;

  function scheduleCheck(delay = DEBOUNCE_MS) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const next = await check(text);
      if (!next) return; // superseded by a newer check
      result = next;
      switching = false;
    }, delay);
  }

  $effect(() => {
    void text;
    if (phase === 'ready') scheduleCheck();
  });

  async function start() {
    phase = 'loading';
    try {
      await setDialect(dialect); // before setup, this only picks the dialect to build with
      await ready();
      phase = 'ready';
    } catch (error) {
      console.error('Proofpanel: the grammar engine failed to start', error);
      phase = 'error';
    }
  }

  async function changeDialect(next: Dialect) {
    dialect = next;
    switching = true;
    try {
      localStorage.setItem(DIALECT_KEY, next);
    } catch {
      // Storage unavailable (private mode, blocked site data): the choice lasts this visit.
    }
    try {
      await setDialect(next);
    } catch (error) {
      console.error('Proofpanel: switching dialect failed', error);
    }
    scheduleCheck(0);
  }

  function savedDialect(): Dialect {
    try {
      const saved = localStorage.getItem(DIALECT_KEY);
      return DIALECTS.find((option) => option === saved) ?? 'American';
    } catch {
      return 'American';
    }
  }

  onMount(start);
</script>

{#if phase === 'ready'}
  <div class="app">
    <header class="masthead">
      <h1 class="brand">
        <span class="mark" aria-hidden="true">P.</span>
        Proofpanel
      </h1>
      <p class="tagline">Private grammar checking. Your text never leaves this browser.</p>
      <a class="faq-link" href="/faq/">FAQ</a>
      <ThemeToggle />
    </header>

    <main class="panels">
      <section class="panel" aria-labelledby="your-text-title">
        <div class="panel-header">
          <h2 class="panel-title" id="your-text-title">Your text</h2>
          <DialectPicker value={dialect} onchange={changeDialect} />
        </div>
        <Editor bind:text {issues} labelledby="your-text-title" />
      </section>
      <CorrectedPanel {segments} empty={!text || segments.length === 0} />
    </main>

    <p class="status" aria-live="polite">{status}</p>
    <Footer />
  </div>
{:else}
  <LoadingScreen failed={phase === 'error'} onretry={start} />
{/if}

<style>
  .app {
    display: flex;
    flex-direction: column;
    gap: 14px;
    height: 100vh;
    height: 100dvh;
    max-width: 1440px;
    margin: 0 auto;
    padding: 18px 24px 14px;
  }

  .masthead {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text-strong);
  }

  /* Echoes the portfolio's "R." monogram. */
  .mark {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: var(--radius-sm);
    background: var(--text-strong);
    color: var(--bg);
    font-size: 0.9375rem;
    font-weight: 700;
  }

  .faq-link {
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--muted);
    text-decoration: none;
  }

  .faq-link:hover {
    color: var(--accent);
  }

  .tagline {
    flex: 1;
    margin: 0;
    font-size: 0.875rem;
    color: var(--muted);
  }

  .panels {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .status {
    margin: 0;
    min-height: 1.5em;
    font-size: 0.9rem;
    color: var(--muted);
  }

  /* Below 900px the panels stack, editor first, each a fixed share of the
     screen, and the page scrolls instead. */
  @media (width < 900px) {
    .tagline {
      display: none;
    }

    .masthead {
      justify-content: space-between;
    }

    .app {
      height: auto;
      min-height: 100vh;
      min-height: 100dvh;
      padding: 14px 16px 12px;
    }

    .panels {
      flex: none;
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: max(340px, 60dvh);
    }
  }
</style>
