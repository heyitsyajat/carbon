/**
 * Obsidian-style link syntax: `[[Note]]`, `[[Note|alias]]`, `[[Note#Heading]]`,
 * `[[Note#^block]]` and the embed form `![[Note]]`.
 *
 * Everything here is pure parsing — the vault service resolves names to paths
 * and the renderer resolves paths to rendered HTML.
 */

export interface NoteLink {
  /** Raw text between the brackets, e.g. `Folder/Note#Heading|alias`. */
  raw: string;
  /** Note part of the target (no heading, no alias). Empty for local `[[#Heading]]`. */
  target: string;
  /** Heading or `^block` fragment after `#`, if any. */
  heading: string | null;
  /** `^block` id without the caret, if the fragment is a block reference. */
  blockId: string | null;
  /** Display text from `|alias`. */
  alias: string | null;
  /** True for `![[...]]`. */
  embed: boolean;
  /** Offset of the whole match, so the renderer can rewrite it in place. */
  index: number;
  /** Full matched text including brackets and the leading `!`. */
  text: string;
}

const LINK_PATTERN = /(!?)\[\[([^\]\n]+?)\]\]/g;

/** Parses every wiki link (and embed) in a note body. */
export function parseNoteLinks(content: string): NoteLink[] {
  const links: NoteLink[] = [];
  for (const match of content.matchAll(LINK_PATTERN)) {
    const raw = (match[2] ?? '').trim();
    if (!raw) continue;
    const embed = match[1] === '!';
    const pipe = raw.indexOf('|');
    const alias = pipe === -1 ? null : raw.slice(pipe + 1).trim() || null;
    const targetWithHeading = pipe === -1 ? raw : raw.slice(0, pipe);
    const hash = targetWithHeading.indexOf('#');
    const target = (hash === -1 ? targetWithHeading : targetWithHeading.slice(0, hash)).trim();
    const fragment = hash === -1 ? '' : targetWithHeading.slice(hash + 1).trim();
    const blockId = fragment.startsWith('^') ? fragment.slice(1).trim() || null : null;
    links.push({
      raw,
      target,
      heading: !blockId && fragment ? fragment : null,
      blockId,
      alias,
      embed,
      index: match.index ?? 0,
      text: match[0],
    });
  }
  return links;
}

/** The link target a note path should be written as (`notes/a.md` -> `notes/a`). */
export function linkTextForPath(notePath: string): string {
  return notePath.replace(/\.md$/i, '');
}

/**
 * Suggests the shortest unambiguous link text for a note: the bare title when
 * no other note shares it, otherwise the full vault-relative path.
 */
export function preferredLinkText(notePath: string, allPaths: string[]): string {
  const withoutExtension = linkTextForPath(notePath);
  const title = withoutExtension.split('/').pop() ?? withoutExtension;
  const clashes = allPaths.filter(
    (candidate) => candidate !== notePath && (candidate.split('/').pop() ?? '').replace(/\.md$/i, '') === title,
  );
  return clashes.length === 0 ? title : withoutExtension;
}

/** Normalises a link target for lookups (case-insensitive, no extension). */
export function normalizeTarget(target: string): string {
  return target
    .replace(/\\/g, '/')
    .replace(/\.md$/i, '')
    .replace(/^\/+/, '')
    .trim()
    .toLowerCase();
}
