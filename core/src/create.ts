import { FORMAT_VERSION, MAX_CANVAS_SIZE, MIN_CANVAS_SIZE, type Project } from './model';
import { createCel } from './pixels';

export interface NewProjectOptions {
  name: string;
  width: number;
  height: number;
  fps?: number;
}

export const DEFAULT_FPS = 12;

function assertCanvasSize(label: string, value: number): void {
  if (!Number.isInteger(value) || value < MIN_CANVAS_SIZE || value > MAX_CANVAS_SIZE) {
    throw new RangeError(`${label} debe ser un entero entre ${MIN_CANVAS_SIZE} y ${MAX_CANVAS_SIZE}`);
  }
}

/** New project with one transparent layer ("l1") and one frame. */
export function createProject(options: NewProjectOptions): Project {
  assertCanvasSize('width', options.width);
  assertCanvasSize('height', options.height);
  const fps = options.fps ?? DEFAULT_FPS;
  if (!(fps > 0) || !Number.isFinite(fps)) throw new RangeError('Los fps deben ser mayores que 0');
  return {
    version: FORMAT_VERSION,
    name: options.name,
    width: options.width,
    height: options.height,
    fps,
    palette: [],
    layers: [{ id: 'l1', name: 'Capa 1', visible: true, opacity: 1, locked: false, blendMode: 'normal' }],
    frames: [{ id: 0, duration: Math.round(1000 / fps), cels: { l1: createCel(options.width, options.height) } }],
    tags: [],
    metadata: {},
  };
}
