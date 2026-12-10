// Small browser file helpers: pick a file, download bytes or text.

/** Opens the file picker. Resolves null if the person cancels. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** Saves bytes or text as a download with the given name. */
export function download(content: Uint8Array | string, fileName: string, type: string): void {
  const part = typeof content === 'string' ? content : new Uint8Array(content);
  const url = URL.createObjectURL(new Blob([part], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** File name safe on every OS. */
export function safeName(name: string, fallback = 'proyecto'): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || fallback;
}
