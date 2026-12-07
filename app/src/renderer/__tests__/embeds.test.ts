import { describe, expect, it } from 'vitest';
import { clearEmbedCache, collectEmbedTargets, resolveEmbeds, resolveNotePath } from '../lib/embeds';

const notes = [
  { path: 'Folder/Other.md', title: 'Other' },
  { path: 'Unique.md', title: 'Unique' },
  { path: 'clash/Dup.md', title: 'Dup' },
];

const reader = (docs: Record<string, string>) => async (path: string) => {
  const content = docs[path];
  if (content === undefined) throw new Error(`missing ${path}`);
  return { content, mtime: 1 };
};

describe('collectEmbedTargets', () => {
  it('keeps unique note embeds and skips media', () => {
    const targets = collectEmbedTargets('![[Other]] ![[Other]] ![[photo.png]] ![[a.pdf]] ![[Unique#Details]]');
    expect(targets.map((t) => t.raw)).toEqual(['Other', 'Unique#Details']);
    expect(targets[1]).toMatchObject({ note: 'Unique', heading: 'Details' });
  });

  it('keeps same-note embeds', () => {
    const targets = collectEmbedTargets('![[#Section]] ![[#^blk]]');
    expect(targets).toEqual([
      { raw: '#Section', note: '', heading: 'Section', blockId: null },
      { raw: '#^blk', note: '', heading: null, blockId: 'blk' },
    ]);
  });
});

describe('resolveNotePath', () => {
  it('matches by full path, bare title and unique name', () => {
    expect(resolveNotePath('Folder/Other', notes)).toBe('Folder/Other.md');
    expect(resolveNotePath('Unique', notes)).toBe('Unique.md');
    expect(resolveNotePath('folder/other', notes)).toBe('Folder/Other.md');
    expect(resolveNotePath('missing', notes)).toBeNull();
  });

  it('resolves empty targets to the active path', () => {
    expect(resolveNotePath('', notes, 'Active.md')).toBe('Active.md');
    expect(resolveNotePath('', notes, null)).toBeNull();
  });
});

describe('resolveEmbeds', () => {
  it('extracts the requested heading from another note', async () => {
    clearEmbedCache();
    const docs = { 'Folder/Other.md': '# Top\nintro\n## Details\nkept body\n## Other section\nnope' };
    const map = await resolveEmbeds('![[Folder/Other#Details]]', {
      notes,
      activePath: 'Active.md',
      read: reader(docs),
    });
    const entry = map.get('Folder/Other#Details');
    expect(entry).toMatchObject({ path: 'Folder/Other.md', markdown: 'kept body' });
  });

  it('uses the current content for same-note embeds without disk reads', async () => {
    clearEmbedCache();
    const map = await resolveEmbeds('![[#Local]]', {
      notes,
      activePath: 'Active.md',
      read: () => Promise.reject(new Error('must not hit the disk')),
    });
    // Section missing in content -> extractSection returns ''
    expect(map.get('#Local')).toMatchObject({ path: 'Active.md' });
  });

  it('returns null for unknown notes', async () => {
    clearEmbedCache();
    const map = await resolveEmbeds('![[Nope]]', { notes, activePath: null, read: reader({}) });
    expect(map.get('Nope')).toBeNull();
  });

  it('extracts block ids across notes', async () => {
    clearEmbedCache();
    const docs = { 'Unique.md': 'first\npinned line ^blk9\nthird' };
    const map = await resolveEmbeds('![[Unique#^blk9]]', { notes, activePath: null, read: reader(docs) });
    expect(map.get('Unique#^blk9')?.markdown).toBe('pinned line');
  });
});
