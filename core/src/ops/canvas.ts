import { MAX_CANVAS_SIZE, MIN_CANVAS_SIZE, type Cel, type Project } from '../model';
import type { Command } from '../history/history';
import { createCel, readPacked, writePacked } from '../pixels';
import { scaleNearest } from '../transform';
import { makeCommand } from './command';

/** Where the old image stays when the canvas grows or shrinks: 0 = left/top, 0.5 = center, 1 = right/bottom. */
export interface Anchor {
  x: 0 | 0.5 | 1;
  y: 0 | 0.5 | 1;
}

function checkSize(width: number, height: number): void {
  for (const [label, value] of [
    ['El ancho', width],
    ['El alto', height],
  ] as const) {
    if (!Number.isInteger(value) || value < MIN_CANVAS_SIZE || value > MAX_CANVAS_SIZE) {
      throw new RangeError(`${label} debe ser un entero entre ${MIN_CANVAS_SIZE} y ${MAX_CANVAS_SIZE}`);
    }
  }
}

/**
 * Command that swaps every cel of the project (all layers and frames) for a
 * new one and changes the size. Undo puts back the very same cel objects.
 */
function replaceAllCels(
  project: Project,
  label: string,
  width: number,
  height: number,
  convert: (cel: Cel) => Cel,
): Command {
  const before = { width: project.width, height: project.height };
  const oldCels = project.frames.map((frame) => ({ ...frame.cels }));
  const newCels = project.frames.map((frame) =>
    Object.fromEntries(Object.entries(frame.cels).map(([id, cel]) => [id, convert(cel)])),
  );
  const set = (size: { width: number; height: number }, cels: Record<string, Cel>[]) => () => {
    project.width = size.width;
    project.height = size.height;
    project.frames.forEach((frame, i) => {
      frame.cels = { ...(cels[i] ?? {}) };
    });
  };
  return makeCommand(label, set({ width, height }, newCels), set(before, oldCels));
}

/**
 * Changes the canvas size without scaling: the image keeps its pixels and
 * moves according to the anchor; what falls outside is cut. Run with redo().
 */
export function resizeCanvas(project: Project, width: number, height: number, anchor: Anchor): Command | null {
  checkSize(width, height);
  if (width === project.width && height === project.height) return null;
  const dx = Math.round((width - project.width) * anchor.x);
  const dy = Math.round((height - project.height) * anchor.y);
  return replaceAllCels(project, 'Tamaño del lienzo', width, height, (cel) => {
    const out = createCel(width, height);
    for (let y = 0; y < cel.height; y++) {
      const ty = y + dy;
      if (ty < 0 || ty >= height) continue;
      for (let x = 0; x < cel.width; x++) {
        const tx = x + dx;
        if (tx >= 0 && tx < width) writePacked(out, ty * width + tx, readPacked(cel, y * cel.width + x));
      }
    }
    return out;
  });
}

/**
 * Scales the whole image (all layers and frames) by an integer factor with
 * nearest neighbor: `factor` > 0 enlarges (2 = double), < 0 reduces
 * (-2 = half; the size must divide exactly). Run with redo().
 */
export function scaleImage(project: Project, factor: number): Command | null {
  if (!Number.isInteger(factor) || factor === 0 || Math.abs(factor) === 1) {
    if (Math.abs(factor) === 1) return null;
    throw new RangeError('El factor de escala debe ser un entero distinto de 0');
  }
  const reduce = factor < 0;
  const n = Math.abs(factor);
  if (reduce && (project.width % n !== 0 || project.height % n !== 0)) {
    throw new RangeError(`Para reducir a 1/${n}, el ancho y el alto deben ser múltiplos de ${n}`);
  }
  const width = reduce ? project.width / n : project.width * n;
  const height = reduce ? project.height / n : project.height * n;
  checkSize(width, height);
  return replaceAllCels(project, 'Escalar imagen', width, height, (cel) => scaleNearest(cel, width, height));
}
