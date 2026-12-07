import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * Vault attachments (images, PDFs, …) pasted or dropped into the editor.
 * Files are stored under `Attachments/` at the vault root so they travel with
 * the folder; the markdown reference inserted is `![[Attachments/<name>]]`.
 */

export const ATTACHMENTS_DIR = 'Attachments';
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

const RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** Turns an arbitrary file name into a safe single path segment. */
export function sanitizeAttachmentName(name: string | undefined | null): string {
  const base = (name ?? '').split(/[\\/]/).pop()?.trim() ?? '';
  const withoutUnsafe = base.replace(/[^\p{L}\p{N}._()\- ]/gu, '_').replace(/_{2,}/g, '_');
  const trimmed = withoutUnsafe.replace(/^\.+/, '').trim();
  if (!trimmed || !/[\p{L}\p{N}]/u.test(trimmed)) return 'attachment';
  const { stem, ext } = splitName(trimmed);
  if (RESERVED_NAMES.has(stem.toLowerCase())) return `_${stem}${ext}`;
  return trimmed;
}

export function splitName(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { stem: name, ext: '' };
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

/** Picks a non-colliding variant of `name` inside `dir`. */
export function uniqueName(name: string, exists: (candidate: string) => Promise<boolean>): Promise<string> {
  return pick();
  async function pick(): Promise<string> {
    const { stem, ext } = splitName(name);
    let candidate = name;
    let counter = 1;
    // 8 is far beyond sane clipboard behaviour and bounds pathological loops.
    while (counter <= 999 && (await exists(candidate))) {
      candidate = `${stem}-${counter}${ext}`;
      counter += 1;
    }
    return candidate;
  }
}

export interface SavedAttachment {
  /** Vault-relative path using forward slashes, e.g. `Attachments/shot.png`. */
  path: string;
}

/** Writes base64-encoded bytes to a unique file under `<root>/Attachments/`. */
export async function saveAttachment(
  root: string,
  name: string | undefined | null,
  base64: string,
): Promise<SavedAttachment> {
  if (typeof base64 !== 'string' || base64.length === 0) {
    throw new Error('The attachment was empty.');
  }
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, 'base64');
  } catch {
    throw new Error('The attachment was not valid base64.');
  }
  if (buffer.length === 0) throw new Error('The attachment was empty.');
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new Error(`Attachments are limited to ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB.`);
  }

  const dir = path.join(root, ATTACHMENTS_DIR);
  await fs.mkdir(dir, { recursive: true });
  const safe = sanitizeAttachmentName(name);
  const finalName = await uniqueName(safe, async (candidate) => {
    try {
      await fs.access(path.join(dir, candidate));
      return true;
    } catch {
      return false;
    }
  });
  await fs.writeFile(path.join(dir, finalName), buffer);
  return { path: `${ATTACHMENTS_DIR}/${finalName}` };
}
