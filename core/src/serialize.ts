import { isCelEmpty } from './compose';
import type { Cel, Frame, Project } from './model';
import { celPath, PROJECT_JSON } from './paths';
import { parseProjectJson, ProjectValidationError, validateProjectJson, type ProjectFile } from './schema';

/** Largest cel PNG accepted. A 512x512 RGBA image is ~1 MiB uncompressed. */
export const MAX_PNG_BYTES = 8 * 1024 * 1024;

/**
 * Encodes and decodes cel PNGs. Injected so /core stays free of Node and browser
 * APIs: Node uses pngjs (see core/node), the browser will use its own codec.
 */
export interface PngCodec {
  encode(cel: Cel): Uint8Array;
  decode(bytes: Uint8Array): Cel;
}

/** A pixproj folder held in memory: relative path -> file bytes. */
export type ProjectFiles = Map<string, Uint8Array>;

/** Cels that get a PNG: fully transparent ones are left out of the files and of project.json. */
function savedCelIds(frame: Frame): string[] {
  return Object.entries(frame.cels)
    .filter(([, cel]) => !isCelEmpty(cel))
    .map(([layerId]) => layerId);
}

/** Converts the in-memory project to its project.json shape (cels become paths, empty cels are omitted). */
export function toProjectFile(project: Project): ProjectFile {
  return {
    version: project.version,
    name: project.name,
    width: project.width,
    height: project.height,
    fps: project.fps,
    palette: [...project.palette],
    layers: project.layers.map((layer) => ({ ...layer })),
    frames: project.frames.map((frame) => ({
      id: frame.id,
      duration: frame.duration,
      cels: Object.fromEntries(savedCelIds(frame).map((layerId) => [layerId, celPath(frame.id, layerId)])),
    })),
    tags: project.tags.map((tag) => ({ ...tag })),
    metadata: structuredClone(project.metadata),
  };
}

function celSizeIssues(project: Project): string[] {
  const issues: string[] = [];
  project.frames.forEach((frame, i) => {
    for (const [layerId, cel] of Object.entries(frame.cels)) {
      const where = `frames.${i}.cels.${layerId}`;
      if (cel.width !== project.width || cel.height !== project.height) {
        issues.push(`${where}: mide ${cel.width}x${cel.height} y el lienzo ${project.width}x${project.height}`);
      } else if (cel.data.length !== cel.width * cel.height * 4) {
        issues.push(`${where}: los datos tienen ${cel.data.length} bytes y deberían ser ${cel.width * cel.height * 4}`);
      }
    }
  });
  return issues;
}

/** Throws ProjectValidationError if the in-memory project would not produce a valid pixproj. */
export function validateProject(project: Project): void {
  validateProjectJson(toProjectFile(project));
  const issues = celSizeIssues(project);
  if (issues.length > 0) throw new ProjectValidationError(issues);
}

/** Serializes a project to the files of a pixproj folder. Validates first. */
export function projectToFiles(project: Project, codec: PngCodec): ProjectFiles {
  validateProject(project);
  const projectFile = toProjectFile(project);
  const files: ProjectFiles = new Map();
  files.set(PROJECT_JSON, new TextEncoder().encode(`${JSON.stringify(projectFile, null, 2)}\n`));
  for (const frame of project.frames) {
    for (const layerId of savedCelIds(frame)) {
      const cel = frame.cels[layerId];
      if (cel) files.set(celPath(frame.id, layerId), codec.encode(cel));
    }
  }
  return files;
}

function decodeCel(path: string, bytes: Uint8Array | undefined, file: ProjectFile, codec: PngCodec): Cel | string {
  if (bytes === undefined) return `${path}: falta el archivo`;
  if (bytes.length > MAX_PNG_BYTES) return `${path}: es demasiado grande (máximo ${MAX_PNG_BYTES} bytes)`;
  let cel: Cel;
  try {
    cel = codec.decode(bytes);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `${path}: no es un PNG válido (${reason})`;
  }
  if (cel.width !== file.width || cel.height !== file.height) {
    return `${path}: mide ${cel.width}x${cel.height} y el lienzo ${file.width}x${file.height}`;
  }
  return cel;
}

/** Reads a pixproj folder held in memory. Throws ProjectValidationError listing every problem found. */
export function projectFromFiles(files: ProjectFiles, codec: PngCodec): Project {
  const jsonBytes = files.get(PROJECT_JSON);
  if (jsonBytes === undefined) throw new ProjectValidationError([`falta ${PROJECT_JSON}`]);
  const file = parseProjectJson(new TextDecoder().decode(jsonBytes));

  const issues: string[] = [];
  const frames: Frame[] = file.frames.map((frameFile) => {
    const cels: Record<string, Cel> = {};
    for (const [layerId, path] of Object.entries(frameFile.cels)) {
      const result = decodeCel(path, files.get(path), file, codec);
      if (typeof result === 'string') issues.push(result);
      else cels[layerId] = result;
    }
    return { id: frameFile.id, duration: frameFile.duration, cels };
  });
  if (issues.length > 0) throw new ProjectValidationError(issues);

  return {
    version: file.version,
    name: file.name,
    width: file.width,
    height: file.height,
    fps: file.fps,
    palette: file.palette,
    layers: file.layers,
    frames,
    tags: file.tags,
    metadata: file.metadata,
  };
}
