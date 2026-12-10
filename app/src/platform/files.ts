// Small file helpers: pick a file, and save bytes or text (download in a browser,
// share sheet in the Android app).
import { isNative, shareFiles, type OutFile } from './native';

/** Opens the file picker (the system one on Android). Resolves null if the person cancels. */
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

function browserDownload(content: Uint8Array | string, fileName: string, type: string): void {
  const part = typeof content === 'string' ? content : new Uint8Array(content);
  const url = URL.createObjectURL(new Blob([part], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves files the person exported. Browser: one download per file. Android: one
 * share sheet with all of them (Drive, Files, mail...). Errors show as an alert.
 */
export function saveFiles(files: readonly (OutFile & { type: string })[]): Promise<void> {
  if (!isNative()) {
    for (const file of files) browserDownload(file.content, file.name, file.type);
    return Promise.resolve();
  }
  return shareFiles(files).catch((error: unknown) => {
    alert(`No se pudo compartir el archivo.\n\n${error instanceof Error ? error.message : String(error)}`);
  });
}

/** Saves bytes or text with the given name (see saveFiles). */
export function download(content: Uint8Array | string, fileName: string, type: string): void {
  void saveFiles([{ content, name: fileName, type }]);
}

/** File name safe on every OS. */
export function safeName(name: string, fallback = 'proyecto'): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || fallback;
}
