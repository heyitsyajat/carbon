import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ATTACHMENTS_DIR,
  MAX_ATTACHMENT_BYTES,
  sanitizeAttachmentName,
  saveAttachment,
  splitName,
  uniqueName,
} from '../attachments';

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'carbon-attach-'));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('sanitizeAttachmentName', () => {
  it('keeps safe names and replaces unsafe characters', () => {
    expect(sanitizeAttachmentName('shot.png')).toBe('shot.png');
    expect(sanitizeAttachmentName('my file (final).JPG')).toBe('my file (final).JPG');
    // Traversal-ish names are reduced to their basename before sanitising.
    expect(sanitizeAttachmentName('a/b\\c:d*e?f"g<h>i|j.png')).toBe('c_d_e_f_g_h_i_j.png');
  });

  it('strips leading dots and falls back when nothing remains', () => {
    expect(sanitizeAttachmentName('...hidden')).toBe('hidden');
    expect(sanitizeAttachmentName('')).toBe('attachment');
    expect(sanitizeAttachmentName(undefined)).toBe('attachment');
    expect(sanitizeAttachmentName('   ')).toBe('attachment');
    expect(sanitizeAttachmentName('::')).toBe('attachment');
  });

  it('renames Windows reserved device names', () => {
    expect(sanitizeAttachmentName('con.md')).toBe('_con.md');
    expect(sanitizeAttachmentName('COM1.txt')).toBe('_COM1.txt');
    expect(sanitizeAttachmentName('lpt9.png')).toBe('_lpt9.png');
  });

  it('keeps the extension separate for the reserved-name prefix', () => {
    const result = sanitizeAttachmentName('aux');
    expect(result).toBe('_aux');
  });
});

describe('splitName', () => {
  it('splits on the last dot and treats dotfiles as having no extension', () => {
    expect(splitName('a.b.png')).toEqual({ stem: 'a.b', ext: '.png' });
    expect(splitName('.png')).toEqual({ stem: '.png', ext: '' });
    expect(splitName('nodots')).toEqual({ stem: 'nodots', ext: '' });
  });
});

describe('uniqueName', () => {
  it('returns the name as-is when free, then bumps a counter', async () => {
    const taken = new Set(['a.png', 'a-1.png']);
    const candidate = await uniqueName('a.png', async (name) => taken.has(name));
    expect(candidate).toBe('a-2.png');
  });
});

describe('saveAttachment', () => {
  it('writes the file under the vault Attachments folder', async () => {
    const { path: rel } = await saveAttachment(root, 'shot.png', Buffer.from('png-bytes').toString('base64'));
    expect(rel).toBe(`${ATTACHMENTS_DIR}/shot.png`);
    expect(await fs.readFile(path.join(root, rel), 'utf8')).toBe('png-bytes');
  });

  it('never overwrites an existing file', async () => {
    const first = await saveAttachment(root, 'a.png', Buffer.from('one').toString('base64'));
    const second = await saveAttachment(root, 'a.png', Buffer.from('two').toString('base64'));
    expect(first.path).toBe(`${ATTACHMENTS_DIR}/a.png`);
    expect(second.path).toBe(`${ATTACHMENTS_DIR}/a-1.png`);
    expect(await fs.readFile(path.join(root, first.path), 'utf8')).toBe('one');
    expect(await fs.readFile(path.join(root, second.path), 'utf8')).toBe('two');
  });

  it('sanitises hostile file names', async () => {
    const { path: rel } = await saveAttachment(root, '../../etc/passwd', Buffer.from('x').toString('base64'));
    expect(rel).toBe(`${ATTACHMENTS_DIR}/passwd`);
    expect(path.resolve(root, rel)).toContain(path.resolve(root, ATTACHMENTS_DIR));
  });

  it('rejects empty and oversized payloads', async () => {
    await expect(saveAttachment(root, 'x.png', '')).rejects.toThrow();
    const big = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1);
    await expect(saveAttachment(root, 'x.png', big.toString('base64'))).rejects.toThrow(/15 MB/);
    await expect(saveAttachment(root, 'x.png', Buffer.alloc(0).toString('base64'))).rejects.toThrow();
  });
});
