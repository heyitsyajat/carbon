/**
 * Obsidian-style callouts: `> [!note] Optional title`.
 *
 * Parsing is kept pure so the same rules drive the live preview, the export
 * pipeline and the tests. A callout is a blockquote whose first line matches
 * `[!type]` optionally followed by `+`/`-` (open/closed by default) and a title.
 */

export type CalloutTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface CalloutDefinition {
  /** Canonical type id, e.g. `note`. */
  type: string;
  label: string;
  tone: CalloutTone;
  /** Extra aliases that map onto this callout. */
  aliases?: string[];
}

export const CALLOUT_DEFINITIONS: CalloutDefinition[] = [
  { type: 'note', label: 'Note', tone: 'info', aliases: ['pencil', 'edit'] },
  { type: 'abstract', label: 'Abstract', tone: 'info', aliases: ['summary', 'tldr'] },
  { type: 'info', label: 'Info', tone: 'info', aliases: ['todo'] },
  { type: 'tip', label: 'Tip', tone: 'success', aliases: ['hint', 'important'] },
  { type: 'success', label: 'Success', tone: 'success', aliases: ['check', 'done'] },
  { type: 'question', label: 'Question', tone: 'info', aliases: ['help', 'faq'] },
  { type: 'warning', label: 'Warning', tone: 'warning', aliases: ['caution', 'attention'] },
  { type: 'failure', label: 'Failure', tone: 'danger', aliases: ['fail', 'missing'] },
  { type: 'danger', label: 'Danger', tone: 'danger', aliases: ['error'] },
  { type: 'bug', label: 'Bug', tone: 'danger' },
  { type: 'example', label: 'Example', tone: 'neutral' },
  { type: 'quote', label: 'Quote', tone: 'neutral', aliases: ['cite'] },
];

const BY_NAME = new Map<string, CalloutDefinition>();
for (const definition of CALLOUT_DEFINITIONS) {
  BY_NAME.set(definition.type, definition);
  for (const alias of definition.aliases ?? []) BY_NAME.set(alias, definition);
}

/** Every type id and alias, for the editor's callout completion. */
export function calloutNames(): string[] {
  return [...BY_NAME.keys()];
}

export function resolveCallout(type: string): CalloutDefinition {
  return BY_NAME.get(type.toLowerCase()) ?? { type: 'note', label: 'Note', tone: 'info' };
}

export interface ParsedCallout {
  definition: CalloutDefinition;
  /** Title shown in the header; falls back to the definition's label. */
  title: string;
  /** `+` = expanded by default, `-` = collapsed by default, null = not foldable. */
  fold: 'open' | 'closed' | null;
}

const HEADER = /^\[!([A-Za-z0-9_-]+)\]([+-]?)\s*(.*)$/;

/**
 * Parses the first line inside a blockquote, e.g. `[!warning]- Careful`.
 * Returns null when the line is not a callout header.
 */
export function parseCalloutHeader(line: string): ParsedCallout | null {
  const match = HEADER.exec(line.trim());
  if (!match) return null;
  const definition = resolveCallout(match[1]!);
  const marker = match[2] ?? '';
  const title = (match[3] ?? '').trim();
  return {
    definition,
    title: title || definition.label,
    fold: marker === '-' ? 'closed' : marker === '+' ? 'open' : null,
  };
}

/** Strips the `> ` blockquote prefix from a single line. */
export function stripQuotePrefix(line: string): string {
  return line.replace(/^\s*>\s?/, '');
}
