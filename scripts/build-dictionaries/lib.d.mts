// Types for lib.mjs, so the TypeScript tests in tests/ can import it.
export interface Licence {
  spdx: string;
  class: string;
}
export type Route = { file: string; excluded?: undefined } | { excluded: string; file?: undefined };
export interface AffixRule {
  type: 'PFX' | 'SFX';
  cross: boolean;
  entries: { strip: string; affix: string; condition: RegExp }[];
}
export function tokenize(text: string): string[];
export function decodeText(bytes: Uint8Array): string;
export function parseCspellWords(text: string): string[];
export function parseCsv(text: string): Record<string, string>[];
export function parseAff(text: string): Map<string, AffixRule>;
export function expandHunspell(dicText: string, rules: Map<string, AffixRule>, options?: { skipFlags?: string }): string[];
export function licenceRoute(licence: Licence): Route;
export function fileName(route: { file: string }, variant: string | undefined): string;
export function sortUnique(words: string[]): string[];
export function hoistSharedVariants(files: Map<string, string[]>): Map<string, string[]>;
export function dedupeAcrossFiles(files: Map<string, string[]>): Map<string, string[]>;
export function parseVarcon(text: string): Set<string>;
