import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { DocxEditor, useOpenFailure, type DocxEditorRef, type Editor, type HighlightHit } from '@docx-editor.dev/react';
import { SPELLING } from '../lib/dictionaries';
import type { Fix, Issue } from '../lib/types';
import { Proofreader, SET, type IssueRange } from './proofreader';

export interface WordEditorProps {
  bytes: Uint8Array;
  name: string;
  onCount: (count: number) => void;
  onOpen: () => void;
  onSave: () => void;
  onFailure: () => void;
  onReady: (api: { editor: DocxEditorRef; proofreader: Proofreader }) => void;
}

interface Card {
  hit: HighlightHit<IssueRange>;
}

export function WordEditor({ bytes, name, onCount, onOpen, onSave, onFailure, onReady }: WordEditorProps) {
  const ref = useRef<DocxEditorRef>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [proofreader, setProofreader] = useState<Proofreader | null>(null);
  const [card, setCard] = useState<Card | null>(null);

  useEffect(() => {
    if (!editor) return;
    const next = new Proofreader(editor, onCount);
    setProofreader(next);
    if (ref.current) onReady({ editor: ref.current, proofreader: next });
    return () => next.stop();
    // onCount and onReady come from mount() and never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // The pages are painted by the editor, not made of our own elements, so a
  // click is matched to a mark by position.
  useEffect(() => {
    const root = wrapper.current;
    if (!root || !editor) return;
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element).closest('.pp-card')) return;
      const hit = editor.getHighlightsAt<IssueRange>(event.clientX, event.clientY).find((h) => h.name === SET);
      setCard(hit ? { hit } : null);
    };
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event.type === 'scroll' && (event.target as Element | null)?.closest?.('.pp-card')) return;
      setCard(null);
    };
    root.addEventListener('click', onClick);
    // The card is placed from a snapshot of the word's position, so it closes
    // rather than drifting when the pages scroll or the window resizes.
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', close);
    return () => {
      root.removeEventListener('click', onClick);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', close);
    };
  }, [editor]);

  return (
    <div className="pp-word" ref={wrapper}>
      <DocxEditor
        ref={ref}
        document={bytes}
        mode="edit"
        title={name}
        onSave={onSave}
        onOpen={onOpen}
        menu={{
          // Its report-an-issue row links to docx-editor's tracker, not ours.
          reportIssue: false,
          // Export and Print need converters (docx-to-pdf, docx-to-markdown)
          // that are not installed, so those rows would only show an error.
          children: (
            <DocxEditor.Menu.File preset={false}>
              <DocxEditor.Menu.Open />
              <DocxEditor.Menu.Save />
              <DocxEditor.Menu.Separator />
              <DocxEditor.Menu.PageSetup />
            </DocxEditor.Menu.File>
          ),
        }}
        // Proofpanel says why a file failed in its own panel and goes back to
        // the drop zone, rather than leaving a blank editor behind a dialog.
        openFailure={false}
        onReady={setEditor}
      >
        <FailureWatch onFailure={onFailure} />
      </DocxEditor>
      {card && proofreader && (
        <SuggestionCard
          card={card}
          onFix={(fix) => {
            proofreader.apply(card.hit.range, fix, card.hit.start);
            setCard(null);
          }}
          onIgnore={() => {
            proofreader.ignore(card.hit.range);
            setCard(null);
          }}
          onAdd={() => {
            proofreader.addToDictionary(card.hit.range);
            setCard(null);
          }}
        />
      )}
    </div>
  );
}

function FailureWatch({ onFailure }: { onFailure: () => void }) {
  const { failure } = useOpenFailure();
  useEffect(() => {
    if (failure) onFailure();
  }, [failure, onFailure]);
  return null;
}

const quoted = (message: string) => message.replace(/`([^`]+)`/g, '“$1”');

// The same wording as the inline card in Editor.svelte.
function label(fix: Fix, issue: Issue, word: string): string {
  if (fix.type === 'replace') return fix.text || 'Remove';
  if (fix.type === 'remove') return `Remove “${word.trim()}”`;
  return `Add “${fix.text}”`;
}

function SuggestionCard({
  card,
  onFix,
  onIgnore,
  onAdd,
}: {
  card: Card;
  onFix: (fix: Fix) => void;
  onIgnore: () => void;
  onAdd: () => void;
}) {
  const { issue, paragraph } = card.hit.range;
  const word = paragraph.acceptedText.slice(issue.start, issue.end);
  // Harper can offer suggestions that differ only in whitespace; show each once.
  const seen = new Set<string>();
  const choices = issue.fixes
    .map((fix) => ({ fix, label: label(fix, issue, word).trim() }))
    .filter(({ label }) => !seen.has(label) && seen.add(label))
    .slice(0, 4);

  const width = Math.min(360, window.innerWidth - 16);
  const rect = card.hit.rect;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const below = rect.bottom + 6;
  const style = below + 160 < window.innerHeight ? { left, top: below, width } : { left, bottom: window.innerHeight - rect.top + 6, width };

  return (
    <div className="pp-card" role="dialog" aria-label="Suggestions" style={style}>
      <p className="pp-card-message">
        <strong>{issue.category}</strong> · {quoted(issue.message)}
      </p>
      <div className="pp-card-actions">
        {choices.map(({ fix, label }, index) => (
          <button key={label} type="button" className={index === 0 ? 'pp-suggestion' : 'pp-alternative'} onClick={() => onFix(fix)}>
            {label}
          </button>
        ))}
        {issue.category === SPELLING && (
          <button type="button" className="pp-quiet" onClick={onAdd}>
            Add to dictionary
          </button>
        )}
        <button type="button" className="pp-quiet" onClick={onIgnore}>
          Ignore
        </button>
      </div>
    </div>
  );
}

// A document that crashes the editor while rendering must not take the rest of
// Proofpanel down with it.
export class WordBoundary extends Component<{ onError: (error: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
