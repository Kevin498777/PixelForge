// Node-only adapter: file system access and PNG through pngjs.
// Kept apart so the rest of /core runs in the browser unchanged.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import type { Cel, Project } from '../model';
import { PROJECT_JSON } from '../paths';
import { MAX_PROJECT_JSON_BYTES, parseProjectJson, ProjectValidationError } from '../schema';
import { projectFromFiles, projectToFiles, type PngCodec, type ProjectFiles } from '../serialize';

/** Lossless RGBA PNG codec backed by pngjs. */
export const nodePngCodec: PngCodec = {
  encode(cel: Cel): Uint8Array {
    const png = new PNG({ width: cel.width, height: cel.height, colorType: 6 });
    png.data = Buffer.from(cel.data);
    return new Uint8Array(PNG.sync.write(png, { colorType: 6, inputColorType: 6 }));
  },
  decode(bytes: Uint8Array): Cel {
    // pngjs always returns 8-bit RGBA, whatever the color type of the file.
    const png = PNG.sync.read(Buffer.from(bytes));
    return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
  },
};

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT';
}

async function readIfExists(path: string): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await readFile(path));
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}

/** Loads a pixproj folder. Throws ProjectValidationError if it is missing or invalid. */
export async function loadProject(dir: string): Promise<Project> {
  const jsonBytes = await readIfExists(join(dir, PROJECT_JSON));
  if (jsonBytes === undefined) throw new ProjectValidationError([`falta ${PROJECT_JSON} en ${dir}`]);
  if (jsonBytes.length > MAX_PROJECT_JSON_BYTES) {
    throw new ProjectValidationError([`project.json es demasiado grande (máximo ${MAX_PROJECT_JSON_BYTES} bytes)`]);
  }
  // Paths are validated by the schema (fixed pattern), so they cannot escape `dir`.
  const file = parseProjectJson(new TextDecoder().decode(jsonBytes));
  const files: ProjectFiles = new Map([[PROJECT_JSON, jsonBytes]]);
  for (const frame of file.frames) {
    for (const path of Object.values(frame.cels)) {
      const bytes = await readIfExists(join(dir, path));
      if (bytes !== undefined) files.set(path, bytes);
    }
  }
  return projectFromFiles(files, nodePngCodec);
}

/**
 * Writes a project to a pixproj folder, validating it first.
 * Overwrites files with the same name and never deletes other files: making a
 * backup before overwriting a user's project is the caller's job.
 */
export async function saveProject(dir: string, project: Project): Promise<void> {
  const files = projectToFiles(project, nodePngCodec);
  for (const [path, bytes] of files) {
    const target = join(dir, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }
}
