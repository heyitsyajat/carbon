/**
 * Turns files pasted or dropped into the editor into markdown links to stored
 * attachments. Attachments live under `Attachments/` in the vault root (see
 * main/attachments.ts) and are referenced with Obsidian's embed syntax so the
 * preview renders them via carbon-media://.
 */

export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read “${file.name || 'the file'}”.`));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma === -1 ? result : result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Saves each file into the vault's attachment folder and returns one markdown
 * link per saved file (`![[Attachments/name.png]]`). Files that exceed the
 * size limit are skipped with a reason.
 */
export async function savePastedFiles(
  files: File[],
  save: (name: string | undefined, base64: string) => Promise<{ path: string }>,
): Promise<{ links: string[]; skipped: string[] }> {
  const links: string[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      skipped.push(`${file.name || 'Untitled file'} (over 15 MB)`);
      continue;
    }
    try {
      const base64 = await readFileAsBase64(file);
      const result = await save(file.name || undefined, base64);
      links.push(`![[${result.path}]]`);
    } catch {
      skipped.push(file.name || 'Untitled file');
    }
  }
  return { links, skipped };
}
