import { extractBlock, extractSection, titleFromPath } from '@shared/markdown';
import { parseNoteLinks } from '@shared/links';
import type { EmbedResolution } from './preview';

/* Shared embed (transclusion) resolution used by the live preview and HTML export.
   Reads are cached briefly so typing in a note with embeds does not hit the disk per keystroke. */

const embedCache = new Map<string, { content: string; expires: number }>();
const EMBED_CACHE_TTL_MS = 1500;

export const EMBED_MEDIA_EXT =
  /\.(png|jpe?g|gif|webp|svg|avif|bmp|pdf|mp4|webm|mov|mp3|wav|ogg|flac|zip|canvas)$/i;

export interface EmbedCandidate {
  raw: string;
  note: string;
  heading: string | null;
  blockId: string | null;
}

export interface ResolveEmbedsOptions {
  notes: ReadonlyArray<{ path: string; title: string }>;
  activePath: string | null;
  read: (path: string) => Promise<{ content: string }>;
}

/** Collects unique `![[...]]` targets worth resolving (media embeds render on their own). */
export function collectEmbedTargets(content: string): EmbedCandidate[] {
  const seen = new Map<string, EmbedCandidate>();
  for (const link of parseNoteLinks(content)) {
    if (!link.embed || seen.has(link.raw)) continue;
    if (link.target && EMBED_MEDIA_EXT.test(link.target)) continue; // rendered directly
    seen.set(link.raw, { raw: link.raw, note: link.target, heading: link.heading, blockId: link.blockId });
  }
  return [...seen.values()];
}

/** Finds the vault note a `[[target]]` phrase points at (case-insensitive path or title). */
export function resolveNotePath(
  target: string,
  notes: ReadonlyArray<{ path: string; title: string }>,
  activePath: string | null = null,
): string | null {
  const clean = target.split('#')[0]?.trim().toLowerCase() ?? '';
  if (!clean) return activePath; // local [[#Heading]] / [[#^block]]
  const direct = notes.find(
    (note) =>
      note.path.toLowerCase() === `${clean}.md` ||
      note.path.toLowerCase() === clean ||
      note.title.toLowerCase() === clean,
  );
  if (direct) return direct.path;
  const byName = notes.find(
    (note) =>
      note.path.toLowerCase().endsWith(`/${clean}.md`) || note.title.toLowerCase() === clean.split('/').pop(),
  );
  return byName?.path ?? null;
}

/**
 * Resolves every embed target in `content` to the slice of markdown it should inline.
 * Same-note embeds use `content` directly; cross-note embeds go through `read` (with a short TTL cache).
 */
export async function resolveEmbeds(
  content: string,
  options: ResolveEmbedsOptions,
): Promise<Map<string, EmbedResolution | null>> {
  const next = new Map<string, EmbedResolution | null>();
  for (const candidate of collectEmbedTargets(content)) {
    let sourcePath: string | null;
    let sourceContent: string | null;
    if (!candidate.note) {
      // Same-note embed: [[#Heading]] / [[#^block]]
      sourcePath = options.activePath;
      sourceContent = options.activePath ? content : null;
    } else {
      sourcePath = resolveNotePath(candidate.note, options.notes, options.activePath);
      sourceContent = null;
      if (sourcePath) {
        const cached = embedCache.get(sourcePath);
        if (cached && cached.expires > Date.now()) {
          sourceContent = cached.content;
        } else {
          try {
            const doc = await options.read(sourcePath);
            embedCache.set(sourcePath, { content: doc.content, expires: Date.now() + EMBED_CACHE_TTL_MS });
            sourceContent = doc.content;
          } catch {
            sourceContent = null;
          }
        }
      }
    }
    if (sourcePath === null || sourceContent === null) {
      next.set(candidate.raw, null);
      continue;
    }
    let markdown = sourceContent;
    if (candidate.heading) markdown = extractSection(sourceContent, candidate.heading);
    else if (candidate.blockId) markdown = extractBlock(sourceContent, candidate.blockId);
    next.set(candidate.raw, { path: sourcePath, title: titleFromPath(sourcePath), markdown });
  }
  return next;
}

/** Test helper: drop the short-lived read cache between cases. */
export function clearEmbedCache(): void {
  embedCache.clear();
}
