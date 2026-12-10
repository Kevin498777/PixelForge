// Local autosave in IndexedDB: a copy of the open project a few seconds after
// each change, recovery after an unexpected close, and the recent projects list.
// It never writes to the person's own files: it is a separate copy in the browser.
import {
  createCachingPngCodec,
  encodePng,
  projectFromZip,
  projectToZip,
  purePngCodec,
  renderFrame,
  type Project,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import type { SaveTarget } from './storage';

const DB_NAME = 'pixelforge';
const STORE = 'recent';
/** Recent projects kept; older copies are deleted. */
export const MAX_RECENT = 10;
/** Wait after the last change before writing. */
export const AUTOSAVE_DELAY_MS = 3000;

export interface RecentRecord {
  id: string;
  name: string;
  width: number;
  height: number;
  frames: number;
  /** Date.now() of the last write. */
  updated: number;
  /** The project had changes not saved to a file when this copy was written. */
  unsaved: boolean;
  /** The project as a pixproj .zip. */
  zip: Uint8Array;
  /** PNG of the first frame, at 1x. */
  thumbnail: Uint8Array;
  /** Folder it was opened from or saved to, so "Guardar" can go back there. */
  dir?: FileSystemDirectoryHandle;
  /** Android app: file name in Documents/PixelForge it was saved to. */
  deviceName?: string;
}

export type RecentSummary = Omit<RecentRecord, 'zip'>;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error de IndexedDB'));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('No se pudo abrir IndexedDB'));
    };
  });
  return dbPromise;
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return (await openDb()).transaction(STORE, mode).objectStore(STORE);
}

/** Recent projects, newest first. */
export async function listRecent(): Promise<RecentSummary[]> {
  const all = (await request((await store('readonly')).getAll())) as RecentRecord[];
  return all
    .sort((a, b) => b.updated - a.updated)
    .map((record): RecentSummary => {
      const summary: Partial<RecentRecord> = { ...record };
      delete summary.zip;
      return summary as RecentSummary;
    });
}

export async function loadRecent(id: string): Promise<{ project: Project; record: RecentRecord } | null> {
  const record = (await request((await store('readonly')).get(id))) as RecentRecord | undefined;
  if (!record) return null;
  return { project: projectFromZip(record.zip, purePngCodec), record };
}

export async function deleteRecent(id: string): Promise<void> {
  await request((await store('readwrite')).delete(id));
}

async function putRecent(record: RecentRecord): Promise<void> {
  await request((await store('readwrite')).put(record));
  const all = await listRecent();
  for (const old of all.slice(MAX_RECENT)) await deleteRecent(old.id);
}

export async function markRecentSaved(id: string): Promise<void> {
  const s = await store('readwrite');
  const record = (await request(s.get(id))) as RecentRecord | undefined;
  if (record?.unsaved) await request(s.put({ ...record, unsaved: false }));
}

/** The copy to offer after an unexpected close: the newest one, if it had unsaved changes. */
export async function findRecovery(): Promise<RecentSummary | null> {
  const [newest] = await listRecent();
  return newest?.unsaved ? newest : null;
}

const newId = (): string =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

/**
 * Keeps a copy of the editor's project in IndexedDB. Call `track` whenever a
 * project is opened or created; changes are written AUTOSAVE_DELAY_MS after
 * the last one, and right away when the page is hidden or closed.
 */
export class Autosave {
  private id = newId();
  private dir: FileSystemDirectoryHandle | undefined;
  private deviceName: string | undefined;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  /** Only cels changed since the last copy are compressed again. */
  private readonly codec = createCachingPngCodec();
  /** Whether IndexedDB works here (private modes may block it). */
  available = typeof indexedDB !== 'undefined';

  constructor(private readonly editor: Editor) {
    editor.subscribe((kind) => {
      if (kind === 'history' && editor.dirty) this.schedule();
    });
    const flush = (): void => {
      if (this.timer) this.flush();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    window.addEventListener('pagehide', flush);
  }

  /**
   * A project was opened or created. `recentId` reuses its entry in the list
   * (opened from Recientes); a folder already in the list also reuses its entry.
   */
  async track(target: SaveTarget | null, recentId?: string): Promise<void> {
    this.cancel();
    this.id = recentId ?? newId();
    this.dir = target?.kind === 'folder' ? target.dir : undefined;
    this.deviceName = target?.kind === 'device' ? target.name : undefined;
    if (!recentId && this.deviceName && this.available) {
      // The same Documents file already in the list reuses its entry.
      const name = this.deviceName;
      const same = (await listRecent().catch(() => [])).find((r) => r.deviceName === name);
      if (same) this.id = same.id;
    }
    if (!recentId && this.dir && this.available) {
      try {
        for (const r of await listRecent()) {
          if (r.dir && (await r.dir.isSameEntry(this.dir))) {
            this.id = r.id;
            break;
          }
        }
      } catch {
        // No match: keeps the new id.
      }
    }
    // Opened from a file: listed as recent, nothing unsaved.
    if (target || recentId) this.flush();
  }

  /** The project was saved to a file (maybe to a new folder). */
  saved(target: SaveTarget | null): void {
    if (target?.kind === 'folder') this.dir = target.dir;
    if (target?.kind === 'device') this.deviceName = target.name;
    this.flush();
  }

  private schedule(): void {
    if (!this.available) return;
    this.cancel();
    this.timer = setTimeout(() => this.flush(), AUTOSAVE_DELAY_MS);
  }

  private cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Writes now. Writes run one after another so an older copy never lands last. */
  flush(): Promise<void> {
    this.cancel();
    if (!this.available) return Promise.resolve();
    const { project, dirty } = this.editor;
    let record: RecentRecord;
    try {
      record = {
        id: this.id,
        name: project.name,
        width: project.width,
        height: project.height,
        frames: project.frames.length,
        updated: Date.now(),
        unsaved: dirty,
        zip: projectToZip(project, this.codec),
        thumbnail: encodePng(renderFrame(project, 0, { scale: 1, background: null })),
        ...(this.dir ? { dir: this.dir } : {}),
        ...(this.deviceName ? { deviceName: this.deviceName } : {}),
      };
    } catch (error) {
      console.warn('Autoguardado: no se pudo preparar la copia', error);
      return Promise.resolve();
    }
    this.writing = this.writing
      .then(() => putRecent(record))
      .catch((error: unknown) => {
        console.warn('Autoguardado: no se pudo escribir en IndexedDB', error);
        this.available = false;
        this.editor.notify('No se pudo autoguardar en este navegador');
      });
    return this.writing;
  }
}
