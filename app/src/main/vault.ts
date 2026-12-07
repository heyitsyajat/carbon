import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';
import type { FileNode, LinkGraph, NoteDoc, NoteMeta, SearchHit } from '../shared/types';

export interface SearchFilter {
  tag?: string | null;
  folder?: string | null;
  limit?: number;
}

export interface ImportResult {
  folder: string;
  imported: number;
}
import {
  buildSnippet,
  extractAliases,
  extractTags,
  normalizeLinkTarget,
  titleFromPath,
} from '../shared/markdown';
import { parseNoteLinks } from '../shared/links';
import { atomicWriteFile } from '../shared/fsutil';

/** Thrown when a note changed on disk since the renderer last read it. */
export class VaultConflictError extends Error {
  constructor(
    readonly path: string,
    readonly diskMtime: number,
  ) {
    super(`VAULT_CONFLICT: "${path}" changed on disk since it was loaded. Reload to reconcile before saving.`);
    this.name = 'VaultConflictError';
  }
}
import {
  InvalidPathError,
  dirnameOf,
  isIgnoredDirectory,
  isMarkdownFile,
  toNotePath,
  toRelativePath,
  resolveWithinRoot,
  sanitizeFileName,
} from '../shared/paths';

export interface WriteResult {
  path: string;
  mtime: number;
}

export interface RenameResult {
  oldPath: string;
  newPath: string;
  /** Notes whose wiki links were rewritten to point at the renamed file/folder. */
  updatedNotes: string[];
}

export interface ScanResult {
  notes: NoteMeta[];
  tree: FileNode;
}

interface CacheEntry {
  content: string;
  mtime: number;
}

const MAX_SCAN_FILES = 20_000;
const MAX_SEARCH_RESULTS = 200;

/**
 * Owns everything that touches the user's vault folder. All paths crossing
 * this boundary are vault-relative POSIX paths; any attempt to escape the
 * vault root throws InvalidPathError.
 */
export class VaultService {
  readonly root: string;
  private readonly cache = new Map<string, CacheEntry>();
  private notesIndex: NoteMeta[] = [];

  private constructor(root: string) {
    this.root = root.replace(/\\/g, '/').replace(/\/+$/, '');
  }

  get name(): string {
    return path.basename(this.root);
  }

  static async open(root: string): Promise<VaultService> {
    const normalized = path.resolve(root);
    const stat = await fs.stat(normalized).catch(() => null);
    if (!stat || !stat.isDirectory()) {
      throw new Error(`Vault folder not found: ${normalized}`);
    }
    return new VaultService(normalized);
  }

  static async create(root: string): Promise<VaultService> {
    const normalized = path.resolve(root);
    await fs.mkdir(normalized, { recursive: true });
    const welcome = path.join(normalized, 'Welcome to Carbon.md');
    const exists = await fs
      .stat(welcome)
      .then(() => true)
      .catch(() => false);
    if (!exists) {
      await fs.writeFile(welcome, WELCOME_NOTE, 'utf8');
    }
    return new VaultService(normalized);
  }

  private absolute(relPath: string): string {
    return resolveWithinRoot(this.root, relPath);
  }

  async scan(): Promise<ScanResult> {
    const notes: NoteMeta[] = [];
    const nextCache = new Map<string, CacheEntry>();

    const walk = async (dirRel: string): Promise<FileNode[]> => {
      const absoluteDir = dirRel ? this.absolute(dirRel) : this.root;
      let entries: Dirent[];
      try {
        entries = await fs.readdir(absoluteDir, { withFileTypes: true });
      } catch (error) {
        console.warn(`[vault] cannot read ${absoluteDir}: ${(error as Error).message}`);
        return [];
      }
      const children: FileNode[] = [];
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const rel = dirRel ? `${dirRel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          if (isIgnoredDirectory(entry.name)) continue;
          const nested = await walk(rel);
          children.push({ name: entry.name, path: rel, type: 'folder', children: nested });
          continue;
        }
        if (!entry.isFile() || !isMarkdownFile(entry.name)) continue;
        if (notes.length >= MAX_SCAN_FILES) continue;
        const absolute = this.absolute(rel);
        const stat = await fs.stat(absolute).catch(() => null);
        if (!stat) continue;
        let content: string | undefined;
        const cached = this.cache.get(rel);
        if (cached && Math.abs(cached.mtime - stat.mtimeMs) <= 1) {
          content = cached.content;
        } else {
          content = await fs.readFile(absolute, 'utf8').catch(() => '');
        }
        nextCache.set(rel, { content, mtime: stat.mtimeMs });
        notes.push({
          path: rel,
          title: titleFromPath(rel),
          mtime: stat.mtimeMs,
          size: stat.size,
          tags: extractTags(content),
        });
        children.push({ name: entry.name, path: rel, type: 'file' });
      }
      return sortNodes(children);
    };

    const tree: FileNode = {
      name: this.name,
      path: '',
      type: 'folder',
      children: await walk(''),
    };

    this.cache.clear();
    for (const [key, value] of nextCache) this.cache.set(key, value);
    this.notesIndex = notes.sort((a, b) => a.path.localeCompare(b.path));
    return { notes: this.notesIndex, tree };
  }

  get notes(): NoteMeta[] {
    return this.notesIndex;
  }

  async read(relPath: string): Promise<NoteDoc> {
    const rel = toNotePath(relPath);
    const absolute = this.absolute(rel);
    const [content, stat] = await Promise.all([fs.readFile(absolute, 'utf8'), fs.stat(absolute)]);
    this.cache.set(rel, { content, mtime: stat.mtimeMs });
    return { path: rel, content, mtime: stat.mtimeMs };
  }

  async write(relPath: string, content: string, expectedMtime?: number): Promise<WriteResult> {
    const rel = toNotePath(relPath);
    const absolute = this.absolute(rel);
    if (expectedMtime !== undefined) {
      const stat = await fs.stat(absolute).catch(() => null);
      if (stat && Math.abs(stat.mtimeMs - expectedMtime) > 1) {
        throw new VaultConflictError(rel, stat.mtimeMs);
      }
    }
    await fs.mkdir(path.dirname(absolute), { recursive: true });
    await atomicWriteFile(absolute, content);
    const stat = await fs.stat(absolute);
    this.cache.set(rel, { content, mtime: stat.mtimeMs });
    return { path: rel, mtime: stat.mtimeMs };
  }

  async createNote(relPath: string, content = ''): Promise<WriteResult> {
    const rel = toNotePath(relPath);
    const absolute = this.absolute(rel);
    const exists = await fs
      .stat(absolute)
      .then(() => true)
      .catch(() => false);
    if (exists) throw new Error(`"${rel}" already exists in this vault.`);
    return this.write(rel, content);
  }

  async createFolder(relPath: string): Promise<void> {
    const rel = toRelativePath(relPath);
    await fs.mkdir(this.absolute(rel), { recursive: true });
  }

  async rename(oldRelPath: string, newRelPath: string): Promise<RenameResult> {
    const oldRel = toRelativePath(oldRelPath);
    const newRel = toRelativePath(newRelPath);
    if (oldRel === newRel) return { oldPath: oldRel, newPath: newRel, updatedNotes: [] };
    const from = this.absolute(oldRel);
    const to = this.absolute(newRel);
    const sourceStat = await fs.stat(from).catch(() => null);
    if (!sourceStat) throw new Error(`"${oldRel}" does not exist in this vault.`);
    const wasDirectory = sourceStat.isDirectory();
    const targetExists = await fs
      .stat(to)
      .then(() => true)
      .catch(() => false);
    if (targetExists) throw new Error(`"${newRel}" already exists in this vault.`);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.rename(from, to);

    // Rewire cache keys and the notes index to the new paths.
    const rewire = (key: string): string =>
      key === oldRel || (wasDirectory && key.startsWith(`${oldRel}/`))
        ? `${newRel}${key.slice(oldRel.length)}`
        : key;
    for (const [key, value] of [...this.cache.entries()]) {
      const next = rewire(key);
      if (next !== key) {
        this.cache.delete(key);
        this.cache.set(next, value);
      }
    }
    this.notesIndex = this.notesIndex.map((note) => {
      const next = rewire(note.path);
      return next === note.path ? note : { ...note, path: next, title: titleFromPath(next) };
    });

    const updatedNotes = await this.rewriteLinksAfterRename(oldRel, newRel, wasDirectory);
    return { oldPath: oldRel, newPath: newRel, updatedNotes };
  }

  /**
   * After a rename, rewrites wiki links in every note that referenced the old
   * path or title so links keep resolving. Folder renames rewrite the folder
   * prefix; note renames rewrite both `[[Folder/Old]]` and `[[Old]]` forms.
   */
  private async rewriteLinksAfterRename(oldRel: string, newRel: string, wasDirectory: boolean): Promise<string[]> {
    const updated: string[] = [];
    const oldNorm = normalizeLinkTarget(oldRel);
    const oldTitle = normalizeLinkTarget(titleFromPath(oldRel));
    const newFull = newRel.replace(/\.md$/i, '');
    const newBase = newRel.split('/').pop()?.replace(/\.md$/i, '') ?? oldNorm;

    for (const [notePath, entry] of [...this.cache.entries()]) {
      const content = entry.content;
      let changed = false;
      const next = content.replace(/(!?)\[\[([^[\]\n]+?)\]\]/g, (whole: string, bang: string, inner: string) => {
        const link = parseNoteLinks(`${bang}[[${inner}]]`)[0];
        if (!link || (!link.target && !link.heading)) return whole;
        const targetNorm = normalizeLinkTarget(link.target);
        let replacement: string | null = null;
        if (wasDirectory) {
          const prefix = `${oldNorm}/`;
          if (link.target && targetNorm.startsWith(prefix)) {
            const depth = oldRel.split('/').length;
            const segments = link.target.replace(/\\/g, '/').split('/');
            replacement = `${newFull}/${segments.slice(depth).join('/')}`;
          }
        } else if (link.target && targetNorm === oldNorm) {
          replacement = link.target.includes('/') ? newFull : newBase;
        } else if (link.target && !link.target.includes('/') && targetNorm === oldTitle) {
          replacement = newBase;
        }
        if (replacement === null) return whole;
        changed = true;
        const fragment = link.blockId ? `#^${link.blockId}` : link.heading ? `#${link.heading}` : '';
        const alias = link.alias ? `|${link.alias}` : '';
        return `${bang}[[${replacement}${fragment}${alias}]]`;
      });
      if (changed) {
        const absolute = this.absolute(notePath);
        await atomicWriteFile(absolute, next);
        const stat = await fs.stat(absolute);
        this.cache.set(notePath, { content: next, mtime: stat.mtimeMs });
        updated.push(notePath);
      }
    }
    return updated;
  }

  async remove(relPath: string): Promise<void> {
    const rel = toRelativePath(relPath);
    const absolute = this.absolute(rel);
    const stat = await fs.stat(absolute);
    if (stat.isDirectory()) {
      await fs.rm(absolute, { recursive: true, force: false });
      for (const key of [...this.cache.keys()]) {
        if (key === rel || key.startsWith(`${rel}/`)) this.cache.delete(key);
      }
      return;
    }
    await fs.unlink(absolute);
    this.cache.delete(rel);
  }

  /**
   * Full-text search over the cached note contents, optionally narrowed to a
   * folder or a tag. A blank query with a filter lists matching notes.
   */
  search(query: string, filter: SearchFilter | number = {}): SearchHit[] {
    const options: SearchFilter = typeof filter === 'number' ? { limit: filter } : filter;
    const limit = Math.min(options.limit ?? 80, MAX_SEARCH_RESULTS);
    const needle = query.trim().toLowerCase();
    const tag = options.tag?.trim().toLowerCase() ?? '';
    const folder = options.folder?.trim().toLowerCase().replace(/\/+$/, '') ?? '';
    if (!needle && !tag && !folder) return [];

    const titleMatches: SearchHit[] = [];
    const hits: SearchHit[] = [];
    const filtered: SearchHit[] = [];

    for (const note of this.notesIndex) {
      if (titleMatches.length + hits.length + filtered.length >= limit) break;
      const path = note.path.toLowerCase();
      if (folder && path !== folder && !path.startsWith(`${folder}/`)) continue;
      if (tag && !note.tags.some((entry) => entry === tag || entry.startsWith(`${tag}/`))) continue;

      const base = { path: note.path, title: note.title, tags: note.tags } as const;
      if (!needle) {
        filtered.push({ ...base, line: 0, snippet: '' });
        continue;
      }
      if (note.title.toLowerCase().includes(needle)) {
        titleMatches.push({ ...base, line: 0, snippet: 'Match in note title' });
      }
      const entry = this.cache.get(note.path);
      if (!entry) continue;
      const match = buildSnippet(entry.content, needle);
      if (match) hits.push({ ...base, line: match.line, snippet: match.snippet });
    }

    return [...titleMatches, ...hits, ...filtered].slice(0, limit);
  }

  tags(): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const note of this.notesIndex) {
      const entry = this.cache.get(note.path);
      if (!entry) continue;
      for (const tag of extractTags(entry.content)) {
        const list = map.get(tag) ?? [];
        list.push(note.path);
        map.set(tag, list);
      }
    }
    return map;
  }

  getContent(relPath: string): string | undefined {
    return this.cache.get(relPath)?.content;
  }

  /** Resolves wiki links (and embeds) between notes, backlinks, embeds and unlinked mentions. */
  links(): LinkGraph {
    const outgoing: Record<string, string[]> = {};
    const backlinks: Record<string, string[]> = {};
    const mentions: Record<string, string[]> = {};
    const embeds: Record<string, string[]> = {};
    const unresolved = new Set<string>();

    const index = new Map<string, string>();
    for (const note of this.notesIndex) {
      const withoutExt = note.path.replace(/\.md$/i, '');
      index.set(normalizeLinkTarget(withoutExt), note.path);
      const base = normalizeLinkTarget(note.title);
      if (!index.has(base)) index.set(base, note.path);
      const content = this.cache.get(note.path)?.content;
      if (content) {
        for (const alias of extractAliases(content)) {
          const key = normalizeLinkTarget(alias);
          if (key && !index.has(key)) index.set(key, note.path);
        }
      }
    }

    for (const note of this.notesIndex) {
      const content = this.cache.get(note.path)?.content;
      if (content === undefined) continue;
      const resolvedTargets: string[] = [];
      for (const link of parseNoteLinks(content)) {
        if (!link.target) continue; // same-note `[[#Heading]]` link
        const key = normalizeLinkTarget(link.target);
        const resolved = index.get(key) ?? index.get(normalizeLinkTarget(link.target.split('/').pop() ?? link.target));
        if (!resolved) {
          if (!/\.(png|jpe?g|gif|webp|svg|pdf|mp4|webm|mp3|wav|ogg|canvas)$/i.test(link.target.trim())) {
            unresolved.add(link.target);
          }
          continue;
        }
        if (resolved === note.path) continue;
        if (!resolvedTargets.includes(resolved)) resolvedTargets.push(resolved);
        const list = backlinks[resolved] ?? [];
        if (!list.includes(note.path)) list.push(note.path);
        backlinks[resolved] = list;
        if (link.embed) {
          const embedList = embeds[resolved] ?? [];
          if (!embedList.includes(note.path)) embedList.push(note.path);
          embeds[resolved] = embedList;
        }
      }
      if (resolvedTargets.length > 0) outgoing[note.path] = resolvedTargets;
    }

    // Unlinked mentions: notes that name another note's title without linking.
    const candidates = this.notesIndex
      .filter((note) => note.title.trim().length >= 3)
      .map((note) => ({ path: note.path, title: note.title.toLowerCase() }));
    for (const note of this.notesIndex) {
      const content = this.cache.get(note.path)?.content;
      if (!content) continue;
      const haystack = content.toLowerCase();
      const linked = new Set(outgoing[note.path] ?? []);
      for (const candidate of candidates) {
        if (candidate.path === note.path || linked.has(candidate.path)) continue;
        if (!haystack.includes(candidate.title)) continue;
        const list = mentions[candidate.path] ?? [];
        if (!list.includes(note.path) && list.length < 20) list.push(note.path);
        mentions[candidate.path] = list;
      }
    }

    return { outgoing, backlinks, mentions, embeds, unresolved: [...unresolved].sort() };
  }

  /**
   * Copies Markdown files from another folder (for example an Obsidian vault)
   * into a new subfolder of this vault, preserving folder structure.
   */
  async importMarkdown(sourceRoot: string): Promise<ImportResult> {
    const source = path.resolve(sourceRoot);
    const sourceStat = await fs.stat(source).catch(() => null);
    if (!sourceStat?.isDirectory()) throw new Error(`Import folder not found: ${source}`);
    const relativeToVault = path.relative(this.root, source).replace(/\\/g, '/');
    if (relativeToVault && !relativeToVault.startsWith('..')) {
      throw new Error('Choose a folder outside this vault so notes are not copied onto themselves.');
    }

    const baseName = sanitizeFileName(path.basename(source) || 'Imported notes') || 'Imported notes';
    let folder = baseName;
    let counter = 1;
    while (
      await fs
        .stat(this.absolute(folder))
        .then(() => true)
        .catch(() => false)
    ) {
      counter += 1;
      folder = `${baseName} ${counter}`;
    }

    let imported = 0;
    const walk = async (dir: string): Promise<void> => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const absolute = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (isIgnoredDirectory(entry.name)) continue;
          await walk(absolute);
          continue;
        }
        if (!entry.isFile() || !isMarkdownFile(entry.name)) continue;
        const relative = path.relative(source, absolute).replace(/\\/g, '/');
        const destination = `${folder}/${relative}`;
        const target = this.absolute(destination);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(absolute, target);
        imported += 1;
      }
    };
    await walk(source);

    return { folder, imported };
  }

  /** Builds a flat list of every note path, used for link completion. */
  notePaths(): string[] {
    return this.notesIndex.map((note) => note.path);
  }
}

export const WELCOME_NOTE = `---
tags: [getting-started]
---

# Welcome to Carbon

Carbon stores every note as a plain Markdown file in this folder. Nothing is locked in a database, and nothing is uploaded anywhere unless you choose an AI backend that needs it.

## Try this

- Press \`Ctrl+N\` to create a note.
- Type \`[[\` and a note name to link notes together.
- Press \`Ctrl+P\` for the command palette.
- Press \`Ctrl+Shift+F\` to search every note in the vault.

## Where AI comes in

Open **Settings → AI** to point Carbon at a local model (Ollama), any OpenAI-compatible endpoint, or your own API key. Then press \`Ctrl+K\` inside a note to continue writing, rewrite a selection, summarise, or pull action items out of meeting notes.

Tags work inline: #ideas #writing
`;

export function sortNodes(nodes: FileNode[]): FileNode[] {
  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export { InvalidPathError, dirnameOf, sanitizeFileName, toNotePath, toRelativePath };
