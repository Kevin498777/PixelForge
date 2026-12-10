// Reading, writing and backing up pixproj projects (folders or .zip files).
import { cp, copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import {
  FRAMES_DIR,
  MAX_PROJECT_JSON_BYTES,
  parseProjectJson,
  PROJECT_JSON,
  projectFromFiles,
  projectFromZip,
  projectToFiles,
  projectToZip,
  ProjectValidationError,
  purePngCodec,
  type Project,
  type ProjectFiles,
} from '../../../../core/src';
import { CliError } from './errors';

export const BACKUP_DIR = '.pixforge-backup';

export interface ProjectLocation {
  kind: 'folder' | 'zip';
  /** Absolute path of the folder (with project.json) or of the .zip file. */
  path: string;
}

/** A folder with project.json, the project.json itself, or a .zip. */
export async function locate(input: string): Promise<ProjectLocation> {
  const path = resolve(input);
  let info;
  try {
    info = await stat(path);
  } catch {
    throw new CliError(`No existe: ${path}`);
  }
  if (info.isDirectory()) return { kind: 'folder', path };
  if (basename(path) === PROJECT_JSON) return { kind: 'folder', path: dirname(path) };
  if (path.toLowerCase().endsWith('.zip')) return { kind: 'zip', path };
  throw new CliError(`No es un proyecto pixproj (carpeta con project.json o .zip): ${path}`);
}

async function readIfExists(path: string): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await readFile(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function loadProjectAt(location: ProjectLocation): Promise<Project> {
  if (location.kind === 'zip') return projectFromZip(new Uint8Array(await readFile(location.path)), purePngCodec);
  const jsonBytes = await readIfExists(join(location.path, PROJECT_JSON));
  if (!jsonBytes) throw new ProjectValidationError([`falta ${PROJECT_JSON} en ${location.path}`]);
  if (jsonBytes.length > MAX_PROJECT_JSON_BYTES) {
    throw new ProjectValidationError([`project.json es demasiado grande (máximo ${MAX_PROJECT_JSON_BYTES} bytes)`]);
  }
  // The schema only accepts cel paths of a fixed pattern, so they cannot leave the folder.
  const file = parseProjectJson(new TextDecoder().decode(jsonBytes));
  const files: ProjectFiles = new Map([[PROJECT_JSON, jsonBytes]]);
  for (const frame of file.frames) {
    for (const celFile of Object.values(frame.cels)) {
      const bytes = await readIfExists(join(location.path, celFile));
      if (bytes) files.set(celFile, bytes);
    }
  }
  return projectFromFiles(files, purePngCodec);
}

export async function loadProject(input: string): Promise<{ project: Project; location: ProjectLocation }> {
  const location = await locate(input);
  return { project: await loadProjectAt(location), location };
}

const stamp = (date = new Date()): string => {
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}-${p(date.getMilliseconds(), 3)}`;
};

/**
 * Copies the project to .pixforge-backup/<name>-<date>/ next to it and returns
 * that path. Throws (and nothing is modified) if the copy fails.
 */
export async function backup(location: ProjectLocation): Promise<string> {
  const name = basename(location.path);
  const target = join(dirname(location.path), BACKUP_DIR, `${name}-${stamp()}`);
  try {
    await mkdir(target, { recursive: true });
    if (location.kind === 'zip') {
      await copyFile(location.path, join(target, name));
    } else {
      await copyFile(join(location.path, PROJECT_JSON), join(target, PROJECT_JSON));
      try {
        await cp(join(location.path, FRAMES_DIR), join(target, FRAMES_DIR), { recursive: true });
      } catch (error) {
        // A project with no painted cels has no frames/ folder.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  } catch (error) {
    throw new CliError(
      `No se pudo crear el respaldo en ${target}; no se modificó nada. (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  return target;
}

/** Writes the project back. Folders: removes cel PNGs that the new project.json no longer lists. */
export async function saveProjectAt(location: ProjectLocation, project: Project): Promise<void> {
  if (location.kind === 'zip') {
    await writeFile(location.path, projectToZip(project, purePngCodec));
    return;
  }
  const files = projectToFiles(project, purePngCodec);
  await mkdir(join(location.path, FRAMES_DIR), { recursive: true });
  for (const [path, bytes] of files) await writeFile(join(location.path, path), bytes);
  const kept = new Set([...files.keys()].map((p) => basename(p)));
  for (const name of await readdir(join(location.path, FRAMES_DIR))) {
    if (/^frame\d+_layer[A-Za-z0-9_-]+\.png$/.test(name) && !kept.has(name)) {
      await rm(join(location.path, FRAMES_DIR, name));
    }
  }
}

/**
 * Runs a change on a project: loads it, applies `change`, validates, makes a
 * backup and saves. With dryRun nothing is written. Returns what `change` said.
 */
export async function modifyProject(
  input: string,
  dryRun: boolean,
  change: (project: Project) => string[],
): Promise<{ lines: string[]; backupPath: string | null }> {
  const { project, location } = await loadProject(input);
  const lines = change(project);
  if (dryRun) return { lines: [...lines, 'Simulación (--dry-run): no se escribió nada.'], backupPath: null };
  // Validates before touching anything (projectToFiles throws on an invalid project).
  projectToFiles(project, purePngCodec);
  const backupPath = await backup(location);
  await saveProjectAt(location, project);
  return { lines: [...lines, `Respaldo: ${backupPath}`], backupPath };
}
