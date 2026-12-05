// Entry point of the lazy Word chunk: the only place React meets the Svelte
// app. Svelte hands over a container and drives it through WordHandle.
import { createRoot } from 'react-dom/client';
import '@docx-editor.dev/core/styles/editor.css';
import './word.css';
import type { DocxEditorRef } from '@docx-editor.dev/react';
import type { Proofreader } from './proofreader';
import { WordBoundary, WordEditor } from './WordEditor';

export interface WordOptions {
  onCount: (count: number) => void;
  onOpen: () => void;
  onSave: () => void;
  onError: (error: unknown) => void;
  // The file is not a readable .docx (damaged, encrypted, another format).
  onFailure: () => void;
}

export interface WordHandle {
  open(bytes: Uint8Array, name: string): void;
  recheck(): void;
  save(): Promise<ArrayBuffer | null>;
  destroy(): void;
}

export function mount(target: HTMLElement, options: WordOptions): WordHandle {
  const root = createRoot(target);
  let api: { editor: DocxEditorRef; proofreader: Proofreader } | null = null;
  let opened = 0;

  return {
    open(bytes, name) {
      api = null;
      opened++;
      // A fresh key per file: a new editor, history and proofreader, with
      // nothing left over from the last document.
      root.render(
        <WordBoundary key={opened} onError={options.onError}>
          <WordEditor
            bytes={bytes}
            name={name}
            onCount={options.onCount}
            onOpen={options.onOpen}
            onSave={options.onSave}
            onFailure={options.onFailure}
            onReady={(next) => (api = next)}
          />
        </WordBoundary>,
      );
    },
    recheck() {
      api?.proofreader.recheck();
    },
    async save() {
      return (await api?.editor.save()) ?? null;
    },
    destroy() {
      root.unmount();
    },
  };
}
