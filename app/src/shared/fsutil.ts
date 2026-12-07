import { promises as fs, writeFileSync, renameSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

/**
 * Filesystem primitives shared by the settings store, the vault service and the
 * history snapshots. Every write in Carbon goes through `atomicWriteFile` so a
 * crash or a concurrent reader can never observe a half-written note.
 */

let tempCounter = 0;

/** Writes `content` to a sibling temp file, then renames it into place. */
export async function atomicWriteFile(
  target: string,
  content: string | Uint8Array,
  options: { mode?: number } = {},
): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true });
  tempCounter += 1;
  // A per-call suffix keeps concurrent writers from fighting over one temp path.
  const temp = `${target}.${process.pid}.${tempCounter}.tmp`;
  try {
    await fs.writeFile(temp, content, options.mode === undefined ? {} : { mode: options.mode });
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Synchronous variant of atomicWriteFile for the beforeunload flush path. */
export function atomicWriteFileSync(target: string, content: string): void {
  mkdirSync(path.dirname(target), { recursive: true });
  tempCounter += 1;
  const temp = `${target}.${process.pid}.${tempCounter}.tmp`;
  try {
    writeFileSync(temp, content, 'utf8');
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

/** Reads a file, returning null when it does not exist. */
export async function readFileIfExists(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Resolves true when the path exists. */
export async function pathExists(target: string): Promise<boolean> {
  return fs
    .stat(target)
    .then(() => true)
    .catch(() => false);
}

/**
 * Serialises async work into a single chain. Used by the settings store so two
 * overlapping `update()` calls cannot read the same snapshot and lose an edit.
 */
export class WriteQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    // Swallow rejections on the chain itself; callers still see their own error.
    this.tail = result.catch(() => undefined);
    return result;
  }
}
