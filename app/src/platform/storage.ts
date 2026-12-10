// Platform layer for opening and saving projects. The rest of the app only sees
// ProjectStorage: folders (Chrome, Edge), .zip downloads (other browsers) or the
// device's Documents folder (Android app).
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
import { download, pickFile, safeName } from './files';
import { deviceFileExists, isNative, writeDeviceFile } from './native';

/** Where a project was opened from or saved to, so "Guardar" can write there again. Opaque to the UI. */
export type SaveTarget =
  | { readonly kind: 'folder'; readonly dir: FileSystemDirectoryHandle }
  | { readonly kind: 'device'; readonly name: string };

export interface OpenResult {
  project: Project;
  target: SaveTarget | null;
}

export interface ProjectStorage {
  /** "folder": pixproj folders on disk. "zip": import and download .zip. "device": .zip in Documents/PixelForge (Android). */
  readonly mode: 'folder' | 'zip' | 'device';
  /** Asks the person for a project. Null if they cancelled. */
  open(): Promise<OpenResult | null>;
  /**
   * Saves to `target`, or asks where if it is null. Resolves to null if the
   * person cancelled; otherwise to the target to reuse next time (null for downloads).
   */
  save(project: Project, target: SaveTarget | null): Promise<{ target: SaveTarget | null; message: string } | null>;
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
      let dir = target?.kind === 'folder' ? target.dir : undefined;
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
      return { target: { kind: 'folder', dir }, message: 'Proyecto guardado' };
    },
  };
}

// --- .zip fallback (Firefox, Safari, mobile browsers) ----------------------

function createZipStorage(): ProjectStorage {
  return {
    mode: 'zip',
    open: openZip,
    save(project) {
      download(projectToZip(project, purePngCodec), `${safeName(project.name)}.pixproj.zip`, 'application/zip');
      return Promise.resolve({ target: null, message: 'Proyecto descargado como .zip' });
    },
  };
}

/** Asks for a .zip with the file picker (the system one on Android) and reads it. */
async function openZip(): Promise<OpenResult | null> {
  const file = await pickFile('.zip,application/zip');
  if (!file) return null;
  if (file.size > MAX_ZIP_FILE_BYTES)
    throw new Error(`El archivo es demasiado grande (máximo ${MAX_ZIP_FILE_BYTES} bytes)`);
  return { project: projectFromZip(new Uint8Array(await file.arrayBuffer()), purePngCodec), target: null };
}

// --- Android app: Documents/PixelForge -----------------------------------------

/**
 * Projects are .pixproj.zip files in the device's Documents/PixelForge, where any
 * file manager (and a USB cable) can reach them. "Abrir" uses the system picker,
 * so a .zip from Drive or Downloads opens too; to send one elsewhere, use
 * Exportar > Proyecto (.zip), which opens the share sheet.
 */
function createDeviceStorage(): ProjectStorage {
  return {
    mode: 'device',
    open: openZip,
    async save(project, target) {
      const bytes = projectToZip(project, purePngCodec);
      let name = target?.kind === 'device' ? target.name : `${safeName(project.name)}.pixproj.zip`;
      // A new name never replaces another project without asking.
      if (target?.kind !== 'device') {
        while ((await deviceFileExists(name)) && !confirm(`Ya existe Documentos/PixelForge/${name}. ¿Reemplazarlo?`)) {
          const other = prompt('Otro nombre para guardar en Documentos/PixelForge:', name);
          if (!other) return null;
          name = `${safeName(other.replace(/(\.pixproj)?\.zip$/i, ''))}.pixproj.zip`;
        }
      }
      const path = await writeDeviceFile(name, bytes);
      return { target: { kind: 'device', name }, message: `Guardado en ${path}` };
    },
  };
}

export function createStorage(): ProjectStorage {
  if (isNative()) return createDeviceStorage();
  const picker = window as Window & DirectoryPickerWindow;
  if (typeof picker.showDirectoryPicker === 'function') {
    return createFolderStorage({ showDirectoryPicker: picker.showDirectoryPicker.bind(window) });
  }
  return createZipStorage();
}
