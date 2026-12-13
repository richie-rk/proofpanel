<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import CopyButton from './components/CopyButton.svelte';
  import CorrectedPanel from './components/CorrectedPanel.svelte';
  import DictionariesDialog from './components/DictionariesDialog.svelte';
  import DialectPicker from './components/DialectPicker.svelte';
  import Editor from './components/Editor.svelte';
  import Footer from './components/Footer.svelte';
  import LoadingScreen from './components/LoadingScreen.svelte';
  import ModeRail, { type Mode } from './components/ModeRail.svelte';
  import ThemeToggle from './components/ThemeToggle.svelte';
  import WordPanel from './components/WordPanel.svelte';
  import {
    acceptAll as planAcceptAll,
    applyEdit,
    applyFixes,
    fixEdit,
    ignoreKey,
    revertEdit,
    selectFixes,
    type Change,
    type Edit,
  } from './lib/correct';
  import { filterIssues } from './lib/dictionaries';
  import { check, ready, setDialect } from './lib/engine';
  import { rebase } from './lib/spans';
  import { DIALECTS, type CheckResult, type Dialect, type Fix, type Issue } from './lib/types';
  import { addPersonal, lexicon, loadWhenIdle, setDictionaryDialect, subscribe } from './lib/wordlists';
  import { prefetchWordWhenIdle } from './word/loader';

  type Phase = 'loading' | 'ready' | 'error';

  const DEBOUNCE_MS = 150;
  const DIALECT_KEY = 'proofpanel:dialect';
  const MODE_KEY = 'proofpanel:mode';

  let phase = $state<Phase>('loading');
  let text = $state('');
  // The last result the engine returned. What the panels show is derived from
  // it and the live text; nothing else is stored.
  let result = $state<CheckResult>({ text: '', issues: [] });
  let dialect = $state<Dialect>(saved(DIALECT_KEY, DIALECTS, 'American'));
  let mode = $state<Mode>(saved(MODE_KEY, ['panel', 'inline', 'word'] as const, 'panel'));
  let switching = $state(false);
  let editor = $state<Editor>();
  // Bumped once a dialect switch has landed, so an open Word document rechecks.
  let dialectReady = $state(0);

  // Flags the user chose to ignore, by word and message, for this visit.
  const ignored = new SvelteSet<string>();
  // Fixes accepted inline, still revertible. They refer to changesText, which
  // the effect below keeps level with the editor after every edit.
  let changes = $state<Change[]>([]);
  let changesText = '';

  // Bumped whenever a pack loads, a pack is switched, or a personal word
  // changes, so the issues below re-filter without asking Harper again.
  let dictionaryVersion = $state(0);
  const words = $derived.by(() => {
    void dictionaryVersion;
    return lexicon();
  });
  let dictionariesOpen = $state(false);

  const shown = (issues: Issue[], against: string) =>
    filterIssues(against, issues, words).filter((i) => !ignored.has(ignoreKey(against, i)));

  // Issues refer to result.text; rebase moves them onto what's being typed.
  const issues = $derived(shown(rebase(result.issues, result.text, text), text));
  // The corrected panel and the counts describe the text that was checked,
  // so they show the last result until the next one lands.
  const checkedIssues = $derived(shown(result.issues, result.text));
  const segments = $derived(applyFixes(result.text, checkedIssues));
  const fixed = $derived(selectFixes(checkedIssues).length);
  const acceptable = $derived(selectFixes(issues).length);
  const status = $derived.by(() => {
    if (switching) return `Switching to ${dialect} English…`;
    if (!text || !result.text) return '';
    const total = checkedIssues.length;
    if (total === 0) return 'No issues found';
    const judgement = total - fixed;
    const needs = `${judgement} ${judgement === 1 ? 'needs' : 'need'} your judgement`;
    if (mode === 'inline') return `${fixed} ${fixed === 1 ? 'fix' : 'fixes'} to accept · ${needs}`;
    return `${fixed} fixed · ${needs}`;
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

  // Re-anchor accepted changes after every edit. Rebasing one edit at a time
  // keeps them precise; rebasing across several at once would drop any that
  // sat between two edits.
  $effect(() => {
    const current = text;
    untrack(() => {
      if (current === changesText) return;
      changes = rebase(changes, changesText, current);
      changesText = current;
    });
  });

  // Runs an edit in the editor (so it joins the undo history) and records the
  // changes it made, keeping earlier changes that it didn't touch.
  function edit(change: Edit, made: Change[]) {
    if (!editor) return;
    const before = text;
    const expected = applyEdit(before, change).text;
    const kept = rebase(rebase(changes, changesText, before), before, expected);
    editor.replace(change);
    if (text !== expected) return; // the browser edited differently; don't guess
    changes = [...kept, ...made].sort((a, b) => a.start - b.start);
    changesText = text;
  }

  function acceptFix(issue: Issue, fix: Fix) {
    const change = fixEdit(issue, fix);
    edit(change, [applyEdit(text, change).change]);
  }

  function acceptAll() {
    const plan = planAcceptAll(text, issues);
    if (plan) edit(plan.edit, plan.changes);
  }

  function ignore(issue: Issue) {
    ignored.add(ignoreKey(text, issue));
  }

  function addToDictionary(issue: Issue) {
    addPersonal([text.slice(issue.start, issue.end)]);
  }

  function revert(change: Change) {
    edit(revertEdit(change), []);
  }

  function keep(change: Change) {
    changes = changes.filter((c) => c !== change);
  }

  async function start() {
    phase = 'loading';
    try {
      await setDialect(dialect); // before setup, this only picks the dialect to build with
      await ready();
      phase = 'ready';
      loadWhenIdle(dialect);
      prefetchWordWhenIdle();
    } catch (error) {
      console.error('Proofpanel: the grammar engine failed to start', error);
      phase = 'error';
    }
  }

  async function changeDialect(next: Dialect) {
    dialect = next;
    switching = true;
    remember(DIALECT_KEY, next);
    setDictionaryDialect(next);
    try {
      await setDialect(next);
    } catch (error) {
      console.error('Proofpanel: switching dialect failed', error);
    }
    scheduleCheck(0);
    dialectReady++;
  }

  function changeMode(next: Mode) {
    mode = next;
    remember(MODE_KEY, next);
  }

  function remember(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage unavailable (private mode, blocked site data): the choice lasts this visit.
    }
  }

  function saved<T extends string>(key: string, options: readonly T[], fallback: T): T {
    try {
      const value = localStorage.getItem(key);
      return options.find((option) => option === value) ?? fallback;
    } catch {
      return fallback;
    }
  }

  onMount(() => {
    const stop = subscribe(() => dictionaryVersion++);
    void start();
    return stop;
  });
</script>

{#if phase === 'ready'}
  <div class="app">
    <header class="masthead">
      <h1 class="brand">
        <span class="mark" aria-hidden="true">P.</span>
        Proofpanel
      </h1>
      <p class="tagline">Private grammar checking. Your text never leaves this browser.</p>
      <button type="button" class="masthead-link" onclick={() => (dictionariesOpen = true)}>Dictionaries</button>
      <a class="masthead-link" href="/faq/">FAQ</a>
      <ThemeToggle />
    </header>

    <div class="workspace">
      <ModeRail value={mode} onchange={changeMode} />

      {#if mode === 'panel'}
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
      {:else if mode === 'inline'}
        <main class="single">
          <section class="panel" aria-labelledby="your-text-title">
            <div class="panel-header">
              <h2 class="panel-title" id="your-text-title">Your text</h2>
              <div class="tools">
                <DialectPicker value={dialect} onchange={changeDialect} />
                <button type="button" class="accept-all" onclick={acceptAll} disabled={acceptable === 0}>
                  Accept all{acceptable > 0 ? ` (${acceptable})` : ''}
                </button>
                <CopyButton text={() => text} disabled={!text} />
              </div>
            </div>
            <Editor
              bind:this={editor}
              bind:text
              {issues}
              {changes}
              mode="inline"
              labelledby="your-text-title"
              onfix={acceptFix}
              onignore={ignore}
              onadd={addToDictionary}
              onrevert={revert}
              onkeep={keep}
            />
          </section>
        </main>
      {/if}
      <!-- Always mounted once the app is ready, so an open document survives
           a trip to another mode. -->
      <main class="word-mode" hidden={mode !== 'word'}>
        <WordPanel recheck={dialectReady} {dialect} ondialect={changeDialect} />
      </main>
    </div>

    <p class="status" aria-live="polite">{mode === 'word' ? '' : status}</p>
    <Footer />
    <DictionariesDialog bind:open={dictionariesOpen} {dialect} version={dictionaryVersion} />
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

  .masthead-link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--muted);
    text-decoration: none;
    cursor: pointer;
  }

  .masthead-link:hover {
    color: var(--accent);
  }

  .tagline {
    flex: 1;
    margin: 0;
    font-size: 0.875rem;
    color: var(--muted);
  }

  /* The mode rail on the left, the editor(s) filling the rest. */
  .workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 16px;
  }

  .workspace > :global(.rail) {
    align-self: start;
  }

  /* Inline mode is one editor, kept to a readable line length. */
  .single {
    min-height: 0;
    display: grid;
    width: 100%;
    max-width: 960px;
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .accept-all {
    border: 1px solid var(--accent);
    border-radius: 999px;
    padding: 4px 14px;
    background: transparent;
    color: var(--accent);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .accept-all:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }

  .accept-all:disabled {
    border-color: var(--border);
    color: var(--muted);
    cursor: default;
  }

  .word-mode {
    min-height: 0;
    display: grid;
  }

  .word-mode[hidden] {
    display: none;
  }

  .panels {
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

    .workspace {
      flex: none;
      grid-template-columns: minmax(0, 1fr);
    }

    .panels {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: max(340px, 60dvh);
    }

    .single {
      grid-auto-rows: max(340px, 70dvh);
    }

    .tools {
      flex-wrap: wrap;
      justify-content: flex-end;
    }
  }
</style>
