import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HistoryService } from '../history';
import { HISTORY_MAX_VERSIONS } from '../../shared/paths';

let dir: string;
let history: HistoryService;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'carbon-history-'));
  history = HistoryService.at(dir);
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('snapshot/list/read', () => {
  it('stores a snapshot and lists it with a preview', async () => {
    await history.snapshot('folder/note.md', '# Title\nbody text');
    const entries = await history.list('folder/note.md');
    expect(entries).toHaveLength(1);
    expect(entries[0]?.preview).toBe('Title');
    expect(entries[0]?.size).toBeGreaterThan(0);
    expect(entries[0]?.timestamp).toBeGreaterThan(0);
  });

  it('reads a version round-trip and rejects bogus ids', async () => {
    await history.snapshot('note.md', 'original content');
    const [entry] = await history.list('note.md');
    expect(await history.read('note.md', entry!.id)).toBe('original content');
    expect(await history.read('note.md', '../../etc/passwd')).toBeNull();
    expect(await history.read('note.md', 'not-an-id')).toBeNull();
  });

  it('keeps at most HISTORY_MAX_VERSIONS per note', async () => {
    for (let index = 0; index < HISTORY_MAX_VERSIONS + 8; index += 1) {
      await history.snapshot('note.md', `version ${index}`);
    }
    const entries = await history.list('note.md');
    expect(entries.length).toBe(HISTORY_MAX_VERSIONS);
    // Newest first
    expect(entries[0]!.timestamp).toBeGreaterThanOrEqual(entries[entries.length - 1]!.timestamp);
  });

  it('skips empty snapshots', async () => {
    await history.snapshot('note.md', '');
    expect(await history.list('note.md')).toEqual([]);
  });
});

describe('renamePath', () => {
  it('moves history for a renamed note', async () => {
    await history.snapshot('old.md', 'before rename');
    await history.renamePath('old.md', 'new.md');
    expect(await history.list('old.md')).toEqual([]);
    expect(await history.list('new.md')).toHaveLength(1);
  });

  it('moves history for every note under a renamed folder', async () => {
    await history.snapshot('folder/a.md', 'a');
    await history.snapshot('folder/nested/b.md', 'b');
    await history.snapshot('other/c.md', 'c');
    await history.renamePath('folder', 'renamed');
    expect(await history.list('renamed/a.md')).toHaveLength(1);
    expect(await history.list('renamed/nested/b.md')).toHaveLength(1);
    expect(await history.list('other/c.md')).toHaveLength(1);
  });
});
