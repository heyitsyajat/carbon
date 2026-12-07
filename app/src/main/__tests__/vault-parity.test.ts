import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VaultService, VaultConflictError } from '../vault';

let root: string;
let vault: VaultService;

async function writeFile(rel: string, content: string): Promise<void> {
  const absolute = path.join(root, rel);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  await fs.writeFile(absolute, content, 'utf8');
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'carbon-parity-'));
  vault = await VaultService.open(root);
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('rename rewrites wiki links', () => {
  it('rewrites bare and path-qualified links after a note rename', async () => {
    await writeFile('Folder/Old.md', 'frontmatter: \n---\ntags: []\n---\nbody');
    await writeFile('Other.md', 'links to [[Old]] and [[Folder/Old#Section|Alias]] and [[Folder/Old]]');
    await vault.scan();

    const result = await vault.rename('Folder/Old.md', 'Folder/New.md');
    expect(result.updatedNotes).toContain('Other.md');

    const updated = await fs.readFile(path.join(root, 'Other.md'), 'utf8');
    expect(updated).toContain('[[Folder/New#Section|Alias]]');
    expect(updated).toContain('[[Folder/New]]');
    // The bare link picks up the new title
    expect(updated).toContain('[[New]]');
    expect(updated).not.toContain('[[Old]]');
  });

  it('rewrites prefixed links after a folder rename', async () => {
    await writeFile('Project/Spec.md', 'spec body ^blk1');
    await writeFile('Project/Plan.md', 'see [[Project/Spec]]');
    await writeFile('Elsewhere.md', 'see [[Project/Spec#^blk1]]');
    await vault.scan();

    const result = await vault.rename('Project', 'Program');
    const plan = await fs.readFile(path.join(root, 'Program/Plan.md'), 'utf8');
    const elsewhere = await fs.readFile(path.join(root, 'Elsewhere.md'), 'utf8');
    expect(plan).toContain('[[Program/Spec]]');
    expect(elsewhere).toContain('[[Program/Spec#^blk1]]');
    expect(result.updatedNotes).toEqual(expect.arrayContaining(['Program/Plan.md', 'Elsewhere.md']));
  });

  it('leaves non-matching links alone', async () => {
    await writeFile('A.md', 'rename me');
    await writeFile('B.md', 'keep [[A-note]] and ![[B assets.png]]');
    await vault.scan();
    await vault.rename('A.md', 'Renamed.md');
    expect(await fs.readFile(path.join(root, 'B.md'), 'utf8')).toBe('keep [[A-note]] and ![[B assets.png]]');
  });
});

describe('write conflict detection', () => {
  it('rejects a save when the file changed on disk since it was read', async () => {
    const written = await vault.write('doc.md', 'v1');
    // External editor touches the file, with a clearly different mtime
    await fs.writeFile(path.join(root, 'doc.md'), 'external change', 'utf8');
    const later = new Date(Date.now() + 5000);
    await fs.utimes(path.join(root, 'doc.md'), later, later);
    await expect(vault.write('doc.md', 'v2', written.mtime)).rejects.toBeInstanceOf(VaultConflictError);
    // Nothing was overwritten
    expect(await fs.readFile(path.join(root, 'doc.md'), 'utf8')).toBe('external change');
  });

  it('accepts the save when the mtime still matches', async () => {
    const written = await vault.write('doc.md', 'v1');
    const result = await vault.write('doc.md', 'v2', written.mtime);
    expect(result.mtime).toBeGreaterThan(0);
    expect((await vault.read('doc.md')).content).toBe('v2');
  });
});

describe('link graph extras', () => {
  it('resolves links by frontmatter alias', async () => {
    await writeFile('Note.md', '---\naliases: [AltName]\n---\nbody');
    await writeFile('User.md', 'see [[AltName]]');
    await vault.scan();
    const links = vault.links();
    expect(links.backlinks['Note.md']).toEqual(['User.md']);
    expect(links.unresolved).toEqual([]);
  });

  it('tracks embeds separately and in outgoing links', async () => {
    await writeFile('Embed.md', 'intro\n![[Target]]\n');
    await writeFile('Target.md', 'target body');
    await vault.scan();
    const links = vault.links();
    expect(links.embeds['Target.md']).toEqual(['Embed.md']);
    expect(links.outgoing['Embed.md']).toEqual(['Target.md']);
    expect(links.backlinks['Target.md']).toEqual(['Embed.md']);
  });

  it('does not report attachment embeds as unresolved', async () => {
    await writeFile('Note.md', '![[diagram.png]] and ![[paper.pdf]]');
    await vault.scan();
    const links = vault.links();
    expect(links.unresolved).toEqual([]);
  });
});
