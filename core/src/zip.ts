import { unzipSync, zipSync, type Zippable } from 'fflate';
import type { Project } from './model';
import { FRAMES_DIR, PROJECT_JSON } from './paths';
import { MAX_PROJECT_JSON_BYTES, ProjectValidationError } from './schema';
import { MAX_PNG_BYTES, projectFromFiles, projectToFiles, type PngCodec, type ProjectFiles } from './serialize';

/** Limits for imported zips, so a small hostile file cannot expand into gigabytes. */
export const MAX_ZIP_ENTRIES = 20_000;
export const MAX_ZIP_TOTAL_BYTES = 256 * 1024 * 1024;

/**
 * Packs a project as a .zip holding the pixproj folder contents at its root
 * (project.json and frames/). PNGs are stored without recompression.
 */
export function projectToZip(project: Project, codec: PngCodec): Uint8Array {
  const entries: Zippable = {};
  for (const [path, bytes] of projectToFiles(project, codec)) {
    entries[path] = [bytes, { level: path.endsWith('.png') ? 0 : 6 }];
  }
  return zipSync(entries);
}

/** Path inside the zip of the folder that holds project.json ("" for the root). */
function findRoot(names: string[]): string | null {
  if (names.includes(PROJECT_JSON)) return '';
  // Also accept a zip made by compressing the project folder itself: "MiSprite/project.json".
  const nested = names.filter((n) => n.endsWith(`/${PROJECT_JSON}`) && n.split('/').length === 2);
  return nested.length === 1 && nested[0] !== undefined ? nested[0].slice(0, -PROJECT_JSON.length) : null;
}

function isProjectEntry(relative: string): boolean {
  return relative === PROJECT_JSON || (relative.startsWith(`${FRAMES_DIR}/`) && relative.endsWith('.png'));
}

/** Opens a project from .zip bytes. Throws ProjectValidationError with a clear reason. */
export function projectFromZip(bytes: Uint8Array, codec: PngCodec): Project {
  const names: string[] = [];
  let total = 0;
  const problems: string[] = [];
  // First pass reads only the directory (filter returns false), to check limits before inflating anything.
  try {
    unzipSync(bytes, {
      filter: (file) => {
        names.push(file.name);
        total += file.originalSize;
        return false;
      },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ProjectValidationError([`el archivo no es un .zip válido (${reason})`]);
  }
  if (names.length > MAX_ZIP_ENTRIES) problems.push(`el .zip tiene demasiados archivos (${names.length})`);
  if (total > MAX_ZIP_TOTAL_BYTES) problems.push(`el .zip ocupa demasiado al descomprimir (${total} bytes)`);
  if (problems.length > 0) throw new ProjectValidationError(problems);

  const root = findRoot(names);
  if (root === null) throw new ProjectValidationError([`el .zip no contiene ${PROJECT_JSON}`]);

  const entries = unzipSync(bytes, {
    filter: (file) => {
      if (!file.name.startsWith(root)) return false;
      const relative = file.name.slice(root.length);
      if (!isProjectEntry(relative)) return false;
      const limit = relative === PROJECT_JSON ? MAX_PROJECT_JSON_BYTES : MAX_PNG_BYTES;
      if (file.originalSize > limit) {
        problems.push(`${relative}: es demasiado grande (${file.originalSize} bytes)`);
        return false;
      }
      return true;
    },
  });
  if (problems.length > 0) throw new ProjectValidationError(problems);

  const files: ProjectFiles = new Map();
  for (const [name, data] of Object.entries(entries)) files.set(name.slice(root.length), data);
  return projectFromFiles(files, codec);
}
