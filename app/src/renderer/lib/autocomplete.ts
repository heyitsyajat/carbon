import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
  type Completion,
} from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { preferredLinkText } from '@shared/links';
import { calloutNames } from '@shared/callouts';

/**
 * CodeMirror sources for Obsidian-style completion while typing:
 *
 * - `[[`  → notes in the vault (also `![[` for embeds), closing `]]` inserted
 * - `#`   → tags already used in the vault
 * - `> [!`→ callout types
 *
 * The sources read through getter functions so the editor (created once per
 * tab) always sees the current vault, not a snapshot from mount time.
 */
export interface CompletionSources {
  notes: () => Array<{ path: string; title: string }>;
  tags: () => string[];
}

export function wikiLinkSource(sources: CompletionSources) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/!?\[\[[^\]\n|]*$/);
    if (!match) return null;
    const offset = match.text.indexOf('[[');
    const inner = match.text.slice(offset + 2);
    // Fragment completion (`[[Note#…]]`) needs the target's content, so it is
    // left to the user; we only complete the note part.
    if (inner.includes('#')) return null;
    const from = match.from + offset + 2;
    const query = inner.trim().toLowerCase();
    const notes = sources.notes();
    const allPaths = notes.map((note) => note.path);
    const options = notes
      .filter(
        (note) =>
          !query || note.title.toLowerCase().includes(query) || note.path.toLowerCase().includes(query),
      )
      .slice(0, 24)
      .map((note): Completion => {
        const applyText = preferredLinkText(note.path, allPaths);
        return {
          label: note.title,
          detail: note.path.replace(/\.md$/i, ''),
          type: 'note',
          apply: (view: EditorView, _completion: Completion, applyFrom: number, applyTo: number) => {
            const closing = view.state.sliceDoc(applyTo, applyTo + 2) === ']]' ? 0 : 2;
            view.dispatch({
              changes: { from: applyFrom, to: applyTo, insert: applyText + (closing ? ']]' : '') },
              selection: { anchor: applyFrom + applyText.length + closing },
            });
          },
        };
      });
    if (options.length === 0 && !context.explicit) return null;
    return { from, options, validFor: /^[^\]\n|]*$/ };
  };
}

export function tagSource(sources: CompletionSources) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/(^|\s)#[\p{L}\p{N}_/-]*$/u);
    if (!match) return null;
    const hashIndex = match.text.lastIndexOf('#');
    const from = match.from + hashIndex + 1;
    const query = match.text.slice(hashIndex + 1).toLowerCase();
    const options = sources
      .tags()
      .filter((tag) => !query || tag.toLowerCase().includes(query))
      .slice(0, 24)
      .map((tag): Completion => ({ label: tag, type: 'keyword' }));
    if (options.length === 0 && !context.explicit) return null;
    return { from, options, validFor: /^[\p{L}\p{N}_/-]*$/u };
  };
}

export function calloutSource() {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/>\s*\[!?[A-Za-z-]*$/);
    if (!match) return null;
    const bracketIndex = match.text.lastIndexOf('[');
    const from = match.from + bracketIndex;
    const options = calloutNames().map(
      (name): Completion => ({ label: name, apply: `[!${name}] `, type: 'keyword' }),
    );
    return { from, options, validFor: /^\[!?[A-Za-z-]*$/ };
  };
}

/** The autocompletion extension, wired to the given vault sources. */
export function vaultAutocompletion(sources: CompletionSources) {
  return autocompletion({
    override: [wikiLinkSource(sources), tagSource(sources), calloutSource()],
    icons: false,
    closeOnBlur: true,
  });
}
