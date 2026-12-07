import { promises as fs } from 'node:fs';
import path from 'node:path';
import { atomicWriteFile } from '../shared/fsutil';
import { CARBON_CONFIG_DIR, HISTORY_MAX_VERSIONS } from '../shared/paths';
import type { HistoryEntry } from '../shared/types';

/**
 * Per-note version history, stored inside the vault under `.carbon/history/`
 * (the same idea as Obsidian's `.obsidian/.backups` or sync-thing history).
 *
 * Every file write, rename and delete snapshots the previous contents first,
 * so the renderer can offer "File recovery" style restore for anything Carbon
 * overwrote or deleted. Snapshots are pruned to HISTORY_MAX_VERSIONS per note.
 */
export class HistoryService {
  private counter = 0;

  private constructor(private readonly root: string) {}

  static forVault(vaultRoot: string): HistoryService {
    return new HistoryService(path.join(vaultRoot, CARBON_CONFIG_DIR, 'history'));
  }

  /** For tests / explicit overrides. */
  static at(root: string): HistoryService {
    return new HistoryService(root);
  }

  private folderFor(notePath: string): string {
    return path.join(this.root, encodeURIComponent(notePath));
  }

  /** Snapshots the given content as a new version of a note. */
  async snapshot(notePath: string, content: string): Promise<void> {
    if (!content) return;
    const dir = this.folderFor(notePath);
    await fs.mkdir(dir, { recursive: true });
    this.counter = (this.counter + 1) % 1000;
    const id = `${Date.now().toString().padStart(13, '0')}-${process.pid}-${this.counter}`;
    await atomicWriteFile(path.join(dir, `${id}.md`), content);
    await this.prune(dir);
  }

  private async prune(dir: string): Promise<void> {
    const entries = await fs.readdir(dir).catch(() => [] as string[]);
    const snapshots = entries.filter((entry) => entry.endsWith('.md')).sort();
    const excess = snapshots.length - HISTORY_MAX_VERSIONS;
    for (const stale of snapshots.slice(0, Math.max(0, excess))) {
      await fs.unlink(path.join(dir, stale)).catch(() => undefined);
    }
  }

  /** Lists versions of a note, newest first. */
  async list(notePath: string): Promise<HistoryEntry[]> {
    const dir = this.folderFor(notePath);
    const entries = await fs.readdir(dir).catch(() => [] as string[]);
    const snapshots = entries.filter((entry) => entry.endsWith('.md')).sort().reverse().slice(0, HISTORY_MAX_VERSIONS);
    const result: HistoryEntry[] = [];
    for (const snapshot of snapshots) {
      const id = snapshot.slice(0, -3);
      const absolute = path.join(dir, snapshot);
      const stat = await fs.stat(absolute).catch(() => null);
      if (!stat) continue;
      const preview = await this.previewOf(absolute);
      result.push({ id, timestamp: Number(id.split('-')[0]) || stat.mtimeMs, size: stat.size, preview });
    }
    return result;
  }

  private async previewOf(absolute: string): Promise<string> {
    const handle = await fs.open(absolute, 'r').catch(() => null);
    if (!handle) return '';
    try {
      const buffer = Buffer.alloc(2048);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      const text = buffer.subarray(0, bytesRead).toString('utf8');
      const line = text.split('\n').find((candidate) => candidate.trim().length > 0) ?? '';
      return line.replace(/^#+\s*/, '').slice(0, 140);
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  /** Reads one version's contents. Returns null when the id is unknown. */
  async read(notePath: string, versionId: string): Promise<string | null> {
    if (!/^[0-9]+-[0-9]+-[0-9]+$/.test(versionId)) return null;
    const absolute = path.join(this.folderFor(notePath), `${versionId}.md`);
    return fs.readFile(absolute, 'utf8').catch(() => null);
  }

  /** Moves history across renames (file or folder). */
  async renamePath(oldPath: string, newPath: string): Promise<void> {
    const entries = await fs.readdir(this.root).catch(() => [] as string[]);
    for (const entry of entries) {
      const decoded = decodeURIComponent(entry);
      let target: string | null = null;
      if (decoded === oldPath) target = newPath;
      else if (decoded.startsWith(`${oldPath}/`)) target = `${newPath}${decoded.slice(oldPath.length)}`;
      if (!target) continue;
      await fs.rename(path.join(this.root, entry), this.folderFor(target)).catch(() => undefined);
    }
  }
}
