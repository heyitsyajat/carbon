import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { atomicWriteFile, pathExists, readFileIfExists, WriteQueue } from '../../shared/fsutil';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'carbon-fsutil-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('atomicWriteFile', () => {
  it('writes content and creates parent directories', async () => {
    const target = path.join(dir, 'nested', 'deep', 'file.md');
    await atomicWriteFile(target, 'hello');
    expect(await fs.readFile(target, 'utf8')).toBe('hello');
  });

  it('leaves no temp files behind for concurrent writers', async () => {
    const target = path.join(dir, 'race.md');
    await Promise.all(
      Array.from({ length: 20 }, (_, index) => atomicWriteFile(target, `content-${index}`)),
    );
    const final = await fs.readFile(target, 'utf8');
    expect(final).toMatch(/^content-\d+$/);
    const leftovers = (await fs.readdir(dir)).filter((entry) => entry.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
  });

  it('cleans up the temp file when the target rename fails', async () => {
    const blocker = path.join(dir, 'blocker');
    await fs.mkdir(blocker);
    await expect(atomicWriteFile(blocker, 'x')).rejects.toThrow();
    const leftovers = (await fs.readdir(dir)).filter((entry) => entry.includes('.tmp'));
    expect(leftovers).toEqual([]);
  });
});

describe('readFileIfExists / pathExists', () => {
  it('returns null for missing files and the content otherwise', async () => {
    expect(await readFileIfExists(path.join(dir, 'missing.md'))).toBeNull();
    expect(await pathExists(path.join(dir, 'missing.md'))).toBe(false);
    await fs.writeFile(path.join(dir, 'here.md'), 'here');
    expect(await readFileIfExists(path.join(dir, 'here.md'))).toBe('here');
    expect(await pathExists(path.join(dir, 'here.md'))).toBe(true);
  });
});

describe('WriteQueue', () => {
  it('serialises tasks in order', async () => {
    const queue = new WriteQueue();
    const order: string[] = [];
    const task = (label: string, delay: number) => async () => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      order.push(label);
    };
    await Promise.all([queue.run(task('slow', 30)), queue.run(task('fast', 1))]);
    expect(order).toEqual(['slow', 'fast']);
  });

  it('keeps the chain alive after a rejection', async () => {
    const queue = new WriteQueue();
    await expect(queue.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(queue.run(() => Promise.resolve('still works'))).resolves.toBe('still works');
  });
});
