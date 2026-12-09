// Platform layer for opening and saving projects. The rest of the app only sees
// ProjectStorage; Phase 7 adds an Android implementation next to these.
import {
  parseProjectJson,
  PROJECT_JSON,
  projectFromFiles,
  projectFromZip,
  projectToFiles,
  projectToZip,
  purePngCodec,
  type Project,
  type ProjectFiles,
} from '@pixelforge/core';

/** Where a project was opened from or saved to, so "Guardar" can write there again. Opaque to the UI. */
export type SaveTarget = { readonly kind: 'folder'; readonly dir: FileSystemDirectoryHandle };

export interface OpenResult {
  project: Project;
  target: SaveTarget | null;
}

export interface ProjectStorage {
  /** "folder": real pixproj folders on disk. "zip": import and download .zip files. */
  readonly mode: 'folder' | 'zip';
  /** Asks the person for a project. Null if they cancelled. */
  open(): Promise<OpenResult | null>;
  /**
   * Saves to `target`, or asks where if it is null. Resolves to null if the
   * person cancelled; otherwise to the target to reuse next time (null for downloads).
   */
  save(project: Project, target: SaveTarget | null): Promise<{ target: SaveTarget | null } | null>;
}

/** Largest .zip accepted when importing. */
const MAX_ZIP_FILE_BYTES = 128 * 1024 * 1024;

// --- File System Access API (Chrome, Edge) --------------------------------

/** Parts of the File System Access API that TypeScript's DOM types do not include yet. */
interface PermissionCapableHandle {
  queryPermission?(descriptor: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}
interface DirectoryPickerWindow {
  showDirectoryPicker?(options?: { mode?: 'read' | 'readwrite'; id?: string }): Promise<FileSystemDirectoryHandle>;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function ensureWritable(dir: FileSystemDirectoryHandle): Promise<void> {
  const handle = dir as FileSystemDirectoryHandle & PermissionCapableHandle;
  if ((await handle.queryPermission?.({ mode: 'readwrite' })) === 'granted') return;
  if ((await handle.requestPermission?.({ mode: 'readwrite' })) === 'denied') {
    throw new Error('No hay permiso para escribir en la carpeta');
  }
}

async function readFileAt(dir: FileSystemDirectoryHandle, path: string): Promise<Uint8Array | undefined> {
  const parts = path.split('/');
  const name = parts.pop() ?? '';
  try {
    let folder = dir;
    for (const part of parts) folder = await folder.getDirectoryHandle(part);
    const file = await (await folder.getFileHandle(name)).getFile();
    return new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
    throw error;
  }
}

async function writeFileAt(dir: FileSystemDirectoryHandle, path: string, bytes: Uint8Array): Promise<void> {
  const parts = path.split('/');
  const name = parts.pop() ?? '';
  let folder = dir;
  for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
  const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await writable.write(new Uint8Array(bytes));
  await writable.close();
}

function createFolderStorage(picker: Required<DirectoryPickerWindow>): ProjectStorage {
  return {
    mode: 'folder',
    async open() {
      let dir: FileSystemDirectoryHandle;
      try {
        dir = await picker.showDirectoryPicker({ mode: 'readwrite', id: 'pixproj' });
      } catch (error) {
        if (isAbort(error)) return null;
        throw error;
      }
      const json = await readFileAt(dir, PROJECT_JSON);
      if (!json) throw new Error(`La carpeta "${dir.name}" no contiene ${PROJECT_JSON}`);
      const file = parseProjectJson(new TextDecoder().decode(json));
      const files: ProjectFiles = new Map([[PROJECT_JSON, json]]);
      for (const frame of file.frames) {
        for (const path of Object.values(frame.cels)) {
          const bytes = await readFileAt(dir, path);
          if (bytes) files.set(path, bytes);
        }
      }
      return { project: projectFromFiles(files, purePngCodec), target: { kind: 'folder', dir } };
    },
    async save(project, target) {
      // Encode (and validate) before touching the disk, so an invalid project writes nothing.
      const files = projectToFiles(project, purePngCodec);
      let dir = target?.dir;
      if (!dir) {
        try {
          dir = await picker.showDirectoryPicker({ mode: 'readwrite', id: 'pixproj' });
        } catch (error) {
          if (isAbort(error)) return null;
          throw error;
        }
        // A freshly picked folder may hold another project: never replace it silently.
        if (
          (await readFileAt(dir, PROJECT_JSON)) &&
          !confirm(`La carpeta "${dir.name}" ya tiene un proyecto. ¿Reemplazarlo?`)
        ) {
          return null;
        }
      }
      await ensureWritable(dir);
      for (const [path, bytes] of files) await writeFileAt(dir, path, bytes);
      return { target: { kind: 'folder', dir } };
    },
  };
}

// --- .zip fallback (Firefox, Safari, mobile browsers) ----------------------

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

function download(bytes: Uint8Array, fileName: string): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** File name safe on every OS. */
function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'proyecto';
}

function createZipStorage(): ProjectStorage {
  return {
    mode: 'zip',
    async open() {
      const file = await pickFile('.zip,application/zip');
      if (!file) return null;
      if (file.size > MAX_ZIP_FILE_BYTES)
        throw new Error(`El archivo es demasiado grande (máximo ${MAX_ZIP_FILE_BYTES} bytes)`);
      return { project: projectFromZip(new Uint8Array(await file.arrayBuffer()), purePngCodec), target: null };
    },
    save(project) {
      download(projectToZip(project, purePngCodec), `${safeName(project.name)}.pixproj.zip`);
      return Promise.resolve({ target: null });
    },
  };
}

export function createStorage(): ProjectStorage {
  const picker = window as Window & DirectoryPickerWindow;
  if (typeof picker.showDirectoryPicker === 'function') {
    return createFolderStorage({ showDirectoryPicker: picker.showDirectoryPicker.bind(window) });
  }
  return createZipStorage();
}
