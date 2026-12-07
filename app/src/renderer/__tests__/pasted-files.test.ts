// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { MAX_ATTACHMENT_BYTES, savePastedFiles } from '../lib/pasted-files';

function fakeFile(name: string, bytes: number, type = 'image/png'): File {
  const buffer = new ArrayBuffer(Math.min(bytes, 64)); // small payloads; size is spoofed below
  const file = new File([buffer], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

describe('savePastedFiles', () => {
  it('saves each file and returns embed links', async () => {
    const save = vi.fn(async (name?: string) => ({ path: `Attachments/${name}` }));
    const { links, skipped } = await savePastedFiles(
      [fakeFile('shot.png', 10), fakeFile('doc.pdf', 20, 'application/pdf')],
      save,
    );
    expect(links).toEqual(['![[Attachments/shot.png]]', '![[Attachments/doc.pdf]]']);
    expect(skipped).toEqual([]);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('skips files over the size limit without calling save', async () => {
    const save = vi.fn(async () => ({ path: 'x' }));
    const { links, skipped } = await savePastedFiles([fakeFile('big.mov', MAX_ATTACHMENT_BYTES + 1)], save);
    expect(links).toEqual([]);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toContain('big.mov');
    expect(save).not.toHaveBeenCalled();
  });

  it('reports failures and keeps going', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValueOnce({ path: 'Attachments/ok.png' });
    const { links, skipped } = await savePastedFiles([fakeFile('bad.png', 5), fakeFile('ok.png', 5)], save);
    expect(links).toEqual(['![[Attachments/ok.png]]']);
    expect(skipped).toEqual(['bad.png']);
  });
});
