# 0006. check() resolves null when superseded, with one check in flight

- Status: accepted (grill-me, milestone 1; public API approved by Richy)
- Date: 2026-10-11

## Context

A 50 KB check takes about 430 ms. `WorkerLinter` queues every request and answers them in order, so a check per typing pause would pile up stale work in the worker. The doc typed `check(text): Promise<CheckResult>`, which leaves no way to say a check was overtaken.

## Decision

```ts
export function ready(): Promise<void>;
export function check(text: string): Promise<CheckResult | null>;
```

- `engine.ts` keeps at most one check in flight and one waiting.
- A newer call replaces the waiting one, which resolves to `null` straight away.
- A result that comes back after a newer call arrived also resolves to `null`.
- The app keeps the last non-null result and ignores nulls.

## Consequences

- Worker work stays bounded at two checks, however fast anyone types.
- A result lands about one lint after the writer pauses. Until then the app shows the last result, rebased onto the live text (ADR 0005), rather than flickering empty.
- Callers must handle `null`, and TypeScript enforces it.
