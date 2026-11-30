// The only module under src/ that imports harper.js. It owns the single
// WorkerLinter and turns every Lint into a plain Issue before returning, so no
// component ever touches a Harper object or WASM memory.
import {
  createBinaryModuleFromUrl,
  Dialect as HarperDialect,
  SuggestionKind,
  WorkerLinter,
  type Lint,
  type Suggestion,
} from 'harper.js';
import { binary } from 'harper.js/binary';
import type { CheckResult, Dialect, Fix, Issue } from './types';

let linter: WorkerLinter | null = null;
let starting: Promise<void> | null = null;
let dialect: Dialect = 'American';

// One check in flight and at most one waiting (ADR 0006).
let busy = false;
let waiting: { text: string; resolve: (result: CheckResult | null) => void } | null = null;
// Bumped by setDialect, so a lint that ran under the old dialect resolves null.
let generation = 0;

export function ready(): Promise<void> {
  starting ??= start().catch((error: unknown) => {
    starting = null; // so Retry runs setup again from scratch
    throw error;
  });
  return starting;
}

async function start(): Promise<void> {
  // Fetch the bundled .wasm once, here, and give both threads an in-memory
  // copy (ADR 0004). Left to itself, WorkerLinter makes each thread fetch it,
  // and in the worker a failed load is swallowed and setup() never settles.
  const response = await fetch(String(binary.url));
  if (!response.ok) throw new Error(`Harper's WASM failed to load (HTTP ${response.status})`);
  const wasm = new Blob([await response.blob()], { type: 'application/wasm' });
  const wasmUrl = URL.createObjectURL(wasm);
  try {
    const module = createBinaryModuleFromUrl(wasmUrl, 'full');
    const next = new WorkerLinter({ binary: module, dialect: HarperDialect[dialect] });
    // The main thread compiles the module too, because WorkerLinter rebuilds
    // each Lint here from JSON. Awaiting that compile alongside the worker's
    // setup means a broken binary rejects instead of hanging.
    await Promise.all([module.setup(), next.setup()]);
    linter = next;
  } finally {
    // Both threads have compiled and cached the module, so drop the 16 MB copy.
    URL.revokeObjectURL(wasmUrl);
  }
  void pump();
}

export function check(text: string): Promise<CheckResult | null> {
  return new Promise((resolve) => {
    waiting?.resolve(null);
    waiting = { text, resolve };
    void pump();
  });
}

export async function setDialect(next: Dialect): Promise<void> {
  dialect = next;
  generation++;
  // Mid-setup, wait for the linter being built; a failed setup is ready()'s to report.
  await starting?.catch(() => {});
  // Harper rebuilds its dictionary for the new dialect on the next lint.
  await linter?.setDialect(HarperDialect[next]);
}

async function pump(): Promise<void> {
  if (busy || !linter || !waiting) return;
  const { text, resolve } = waiting;
  waiting = null;
  busy = true;
  const startedIn = generation;
  try {
    const lints = await linter.lint(text, { language: 'plaintext' });
    const issues = lints.map(toIssue).sort((a, b) => a.start - b.start || a.end - b.end);
    const stale = waiting !== null || startedIn !== generation;
    resolve(stale ? null : { text, issues });
  } catch (error) {
    console.error('Proofpanel: a check failed', error);
    resolve(null);
  } finally {
    busy = false;
    void pump();
  }
}

// Exported for the engine tests in tests/; components only ever see check().
export function toIssue(lint: Lint): Issue {
  const span = lint.span();
  const suggestions = lint.suggestions();
  try {
    return {
      // Already UTF-16 code units in harper.js 2.10.0, despite Harper's docs
      // saying Unicode scalars (ADR 0005).
      start: span.start,
      end: span.end,
      message: lint.message(),
      category: lint.lint_kind_pretty(),
      fixes: suggestions.map(toFix).filter((fix) => fix !== null),
    };
  } finally {
    // Every one of these pins WASM memory on the main thread until freed.
    span.free();
    for (const suggestion of suggestions) suggestion.free();
    lint.free();
  }
}

function toFix(suggestion: Suggestion): Fix | null {
  const kind = suggestion.kind();
  switch (kind) {
    case SuggestionKind.Replace:
      return { type: 'replace', text: suggestion.get_replacement_text() };
    case SuggestionKind.Remove:
      return { type: 'remove' };
    case SuggestionKind.InsertAfter:
      return { type: 'insertAfter', text: suggestion.get_replacement_text() };
    default:
      // A kind added in a later Harper: underline it, but don't guess the edit.
      return null;
  }
}
