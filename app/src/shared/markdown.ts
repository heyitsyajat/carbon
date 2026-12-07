/**
 * Markdown helpers shared by the main process (search, link graph, tags) and
 * the renderer (preview, outline). Pure string functions — no I/O.
 */

export const WIKI_LINK_PATTERN = /\[\[([^\]\n]+?)\]\]/g;
export const INLINE_TAG_PATTERN = /(^|[\s(])#([\p{L}\p{N}_/-]+)/gu;
export const HEADING_PATTERN = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
export const FENCE_PATTERN = /^\s*(```|~~~)/;

export interface Frontmatter {
  data: Record<string, string | string[]>;
  body: string;
  raw: string;
}

/** Splits a leading YAML-ish frontmatter block from the note body. */
export function parseFrontmatter(content: string): Frontmatter {
  const normalized = content.replace(/^\uFEFF/, '');
  if (!normalized.startsWith('---')) {
    return { data: {}, body: normalized, raw: '' };
  }
  const lines = normalized.split(/\r?\n/);
  const endIndex = lines.findIndex((line, index) => index > 0 && /^---\s*$/.test(line));
  if (endIndex === -1) {
    return { data: {}, body: normalized, raw: '' };
  }
  const raw = lines.slice(1, endIndex).join('\n');
  const LIST_KEYS = new Set(['tags', 'aliases', 'cssclasses']);
  const cleanItem = (value: string) =>
    value.trim().replace(/^["']|["']$/g, '').replace(/^#/, '').trim();
  const data: Record<string, string | string[]> = {};
  const frontLines = lines.slice(1, endIndex);
  for (let index = 0; index < frontLines.length; index += 1) {
    const line = frontLines[index]!;
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const rawValue = (match[2] ?? '').trim().replace(/^["']|["']$/g, '');
    // `tags`, `aliases` and `cssclasses` accept a flow list, a block list or a scalar.
    if (LIST_KEYS.has(key)) {
      if (rawValue === '') {
        const items: string[] = [];
        while (index + 1 < frontLines.length && /^\s*-\s+/.test(frontLines[index + 1]!)) {
          index += 1;
          const item = cleanItem(frontLines[index]!.replace(/^\s*-\s+/, ''));
          if (item) items.push(item);
        }
        data[key] = items;
      } else {
        data[key] = rawValue
          .replace(/^\[|\]$/g, '')
          .split(',')
          .map(cleanItem)
          .filter(Boolean);
      }
    } else {
      data[key] = rawValue;
    }
  }
  return { data, body: lines.slice(endIndex + 1).join('\n'), raw };
}

/** Removes fenced code blocks so tags/links inside code are not indexed. */
export function stripCodeFences(markdown: string): string {
  const out: string[] = [];
  let inside = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE_PATTERN.test(line)) {
      inside = !inside;
      out.push('');
      continue;
    }
    out.push(inside ? '' : line);
  }
  return out.join('\n');
}

/** Inline `#tags` plus frontmatter tags, deduplicated and lowercased. */
export function extractTags(content: string): string[] {
  const { data } = parseFrontmatter(content);
  const tags = new Set<string>();
  const front = data.tags;
  if (Array.isArray(front)) {
    for (const tag of front) tags.add(tag.toLowerCase());
  } else if (typeof front === 'string' && front.trim()) {
    for (const tag of front.split(/[,\s]+/)) {
      const clean = tag.replace(/^#/, '').trim().toLowerCase();
      if (clean) tags.add(clean);
    }
  }
  const body = stripCodeFences(parseFrontmatter(content).body);
  for (const match of body.matchAll(INLINE_TAG_PATTERN)) {
    const tag = match[2];
    if (tag && !/^\d+$/.test(tag)) tags.add(tag.toLowerCase());
  }
  return [...tags].sort();
}

/** Frontmatter `aliases:` values, used as alternate link targets. */
export function extractAliases(content: string): string[] {
  const front = parseFrontmatter(content).data.aliases;
  const values = Array.isArray(front) ? front : typeof front === 'string' ? front.split(/[,\s]+/) : [];
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

/** Extracts wiki-link targets, ignoring aliases (`[[Note|alias]]`) and headings. */
export function parseWikiLinks(content: string): string[] {
  const body = stripCodeFences(parseFrontmatter(content).body);
  const targets = new Set<string>();
  for (const match of body.matchAll(WIKI_LINK_PATTERN)) {
    const raw = match[1] ?? '';
    const target = raw.split('|')[0]?.split('#')[0]?.trim();
    if (target) targets.add(target);
  }
  return [...targets];
}

/** Turns a note path into a display title (`notes/day-one.md` -> `day-one`). */
export function titleFromPath(notePath: string): string {
  const file = notePath.replace(/\\/g, '/').split('/').pop() ?? notePath;
  return file.replace(/\.md$/i, '');
}

export function notePathToLink(notePath: string): string {
  return notePath.replace(/\.md$/i, '');
}

export function normalizeLinkTarget(target: string): string {
  return target
    .replace(/\\/g, '/')
    .replace(/\.md$/i, '')
    .replace(/^\/+/, '')
    .trim()
    .toLowerCase();
}

export interface OutlineEntry {
  level: number;
  text: string;
  line: number;
}

export function extractOutline(content: string): OutlineEntry[] {
  const body = parseFrontmatter(content).body;
  const items: OutlineEntry[] = [];
  let insideFence = false;
  body.split(/\r?\n/).forEach((line, index) => {
    if (FENCE_PATTERN.test(line)) {
      insideFence = !insideFence;
      return;
    }
    if (insideFence) return;
    const match = HEADING_PATTERN.exec(line);
    if (!match) return;
    items.push({
      level: match[1]!.length,
      text: match[2]!.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/[*_`]/g, ''),
      line: index,
    });
  });
  return items;
}

/** A short plain-text excerpt around a search match. */
export function buildSnippet(content: string, query: string, radius = 60): { line: number; snippet: string } | null {
  const index = content.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) return null;
  const start = Math.max(0, index - radius);
  const end = Math.min(content.length, index + query.length + radius);
  const before = content.slice(0, index);
  const line = before.split('\n').length;
  const snippet = `${start > 0 ? '…' : ''}${content
    .slice(start, end)
    .replace(/\s+/g, ' ')
    .trim()}${end < content.length ? '…' : ''}`;
  return { line, snippet };
}

export function countWords(content: string): number {
  const plain = parseFrontmatter(content)
    .body.replace(/```[\s\S]*?```/g, ' ')
    .replace(WIKI_LINK_PATTERN, (_match, target: string, alias?: string) => alias ?? target)
    .replace(/[#>*_`~[\]()-]/g, ' ');
  const words = plain.split(/\s+/).filter(Boolean);
  return words.length;
}

export function readingMinutes(content: string): number {
  return Math.max(1, Math.round(countWords(content) / 220));
}

/* -------------------------------------------------------------------------- */
/* Block references                                                           */
/* -------------------------------------------------------------------------- */

/** Trailing `^block-id` marker Obsidian uses to address a block. */
export const BLOCK_ID_PATTERN = /(?:^|\s)\^([A-Za-z0-9-]+)\s*$/;

/** Extracts the block id from a line, e.g. `Idea worth keeping ^abc123`. */
export function parseBlockId(line: string): string | null {
  const match = BLOCK_ID_PATTERN.exec(line);
  return match ? match[1]! : null;
}

/** Removes the trailing `^block-id` marker so it is not rendered as text. */
export function stripBlockId(line: string): string {
  return line.replace(BLOCK_ID_PATTERN, '').replace(/\s+$/, '');
}

export interface BlockRef {
  /** `Note name`, `Folder/Note` or empty when the reference is local (`^id`). */
  note: string;
  id: string;
}

/** Parses `[[Note#^id]]` and `[[^id]]` block references. */
export function parseBlockRef(target: string): BlockRef | null {
  const trimmed = target.trim();
  if (!trimmed) return null;
  const hash = trimmed.indexOf('#');
  if (hash === -1) return null;
  const note = trimmed.slice(0, hash).trim();
  const fragment = trimmed.slice(hash + 1).trim();
  if (!fragment.startsWith('^')) return null;
  const id = fragment.slice(1).trim();
  if (!id) return null;
  return { note, id };
}

/**
 * Returns the section of `content` headed by a `# Heading` whose text matches
 * `heading`, up to the next heading of the same or higher level. Used by
 * `![[Note#Heading]]` embeds.
 */
export function extractSection(content: string, heading: string): string {
  const wanted = heading.trim().toLowerCase();
  if (!wanted) return '';
  const body = parseFrontmatter(content).body.split(/\r?\n/);
  let start = -1;
  let level = 0;
  for (let index = 0; index < body.length; index += 1) {
    const match = HEADING_PATTERN.exec(body[index] ?? '');
    if (!match) continue;
    if ((match[2] ?? '').trim().toLowerCase() === wanted) {
      start = index;
      level = match[1]!.length;
      break;
    }
  }
  if (start === -1) return '';
  const collected: string[] = [];
  for (let index = start + 1; index < body.length; index += 1) {
    const match = HEADING_PATTERN.exec(body[index] ?? '');
    if (match && match[1]!.length <= level) break;
    collected.push(body[index] ?? '');
  }
  return collected.join('\n').trim();
}

/** Returns the single line that carries `^id`, without the marker. */
export function extractBlock(content: string, id: string): string {
  for (const line of parseFrontmatter(content).body.split(/\r?\n/)) {
    if (parseBlockId(line) === id) return stripBlockId(line);
  }
  return '';
}

/* -------------------------------------------------------------------------- */
/* Headings with inline markup                                                */
/* -------------------------------------------------------------------------- */

export interface HeadingEntry {
  level: number;
  text: string;
  line: number;
  /** Slug used for `[[Note#Heading]]` targets. */
  slug: string;
}

/** Turns heading text into a stable anchor slug. */
export function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Headings for the outline panel, with inline Markdown stripped. */
export function extractHeadings(content: string): HeadingEntry[] {
  const body = parseFrontmatter(content).body;
  const entries: HeadingEntry[] = [];
  let insideFence = false;
  body.split(/\r?\n/).forEach((line, index) => {
    if (FENCE_PATTERN.test(line)) {
      insideFence = !insideFence;
      return;
    }
    if (insideFence) return;
    const match = HEADING_PATTERN.exec(line);
    if (!match) return;
    const text = (match[2] ?? '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/[*_`]/g, '')
      .trim();
    entries.push({ level: match[1]!.length, text, line: index, slug: slugifyHeading(text) });
  });
  return entries;
}

/** True when the note contains `$inline$` or `$$block$$` math. */
export function containsMath(content: string): boolean {
  return /\$\$[\s\S]+?\$\$|\$[^$\n]+\$/.test(content);
}


/**
 * Renames or removes a tag across a note (frontmatter and inline `#tag`).
 * Pass `to: null` to delete the tag. Nested tags (`#parent/child`) follow
 * their parent. Returns the new content and whether anything changed.
 *
 * Frontmatter tags inside code fences are untouched; a few exotic YAML
 * layouts (tags spanning multiple quoted lines) may not rewrite cleanly.
 */
export function replaceTagInContent(
  content: string,
  from: string,
  to: string | null,
): { content: string; changed: boolean } {
  const cleanFrom = from.trim().replace(/^#/, '').toLowerCase();
  const cleanTo = to?.trim().replace(/^#/, '').toLowerCase() ?? null;
  if (!cleanFrom) return { content, changed: false };
  if (cleanTo === cleanFrom) return { content, changed: false };
  const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escaped = escapeRegExp(cleanFrom);
  let next = content;

  // Split off the frontmatter block so tokens there are rewritten with YAML awareness.
  const frontMatch = /^(---\r?\n)([\s\S]*?)(\r?\n---)/.exec(next);
  let front = '';
  let body = next;
  if (frontMatch) {
    front = frontMatch[2] ?? '';
    body = next.slice(frontMatch[0].length);
  }

  if (cleanTo === null) {
    const inlinePattern = new RegExp(
      `(^|[\\s(])#${escaped}(/[\\p{L}\\p{N}_-]+)*(?=$|[^\\p{L}\\p{N}_/-])`,
      'gmu',
    );
    body = body.replace(inlinePattern, '$1');
    const frontToken = new RegExp(`(^|[\\s,\\["'])#?${escaped}(/[\\p{L}\\p{N}_-]+)*(?=$|[\\s,\\]"'])`, 'gmu');
    front = front.replace(frontToken, '$1');
    front = front
      .split('\n')
      .filter((line) => !/^\s*-\s*$/.test(line))
      .join('\n')
      .replace(/\[\s*,/g, '[')
      .replace(/\[\s+/g, '[')
      .replace(/,\s*\]/g, ']')
      .replace(/,\s*,/g, ',')
      .replace(/""|''/g, '');
  } else {
    body = body.replace(new RegExp(`#${escaped}(?=$|/|[^\\p{L}\\p{N}_/-])`, 'gmu'), `#${cleanTo}`);
    const frontToken = new RegExp(`(^|[\\s,\\["'])#?${escaped}(?=$|/|[\\s,\\]"'])`, 'gmu');
    front = front.replace(frontToken, `$1${cleanTo}`);
  }

  next = frontMatch ? `${frontMatch[1]}${front}${frontMatch[3]}${body}` : body;
  return { content: next, changed: next !== content };
}
