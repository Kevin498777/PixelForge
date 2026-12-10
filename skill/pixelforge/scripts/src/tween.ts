// tween: in-between frames made by moving whole parts (blocks of pixels)
// from where they are in frame A to where they are in frame B.
import { createCel, readPacked, writePacked, type Cel, type PackedColor, type Project } from '../../../../core/src';
import { usage } from './errors';

export type TweenMode = 'layer' | 'color';

interface Part {
  color: PackedColor | null;
  pixels: { x: number; y: number; c: PackedColor }[];
  cx: number;
  cy: number;
}

function centroid(pixels: { x: number; y: number }[]): { cx: number; cy: number } {
  let sx = 0;
  let sy = 0;
  for (const p of pixels) {
    sx += p.x;
    sy += p.y;
  }
  return { cx: sx / Math.max(1, pixels.length), cy: sy / Math.max(1, pixels.length) };
}

/** The whole cel as one part. */
function layerParts(cel: Cel | undefined): Part[] {
  if (!cel) return [];
  const pixels: Part['pixels'] = [];
  for (let i = 0; i < cel.width * cel.height; i++) {
    const c = readPacked(cel, i);
    if (c & 255) pixels.push({ x: i % cel.width, y: Math.floor(i / cel.width), c });
  }
  return pixels.length ? [{ color: null, pixels, ...centroid(pixels) }] : [];
}

/** Groups of touching pixels (8 directions) of exactly the same color. */
function colorParts(cel: Cel | undefined): Part[] {
  if (!cel) return [];
  const { width, height } = cel;
  const seen = new Uint8Array(width * height);
  const parts: Part[] = [];
  for (let start = 0; start < width * height; start++) {
    const color = readPacked(cel, start);
    if (seen[start] || !(color & 255)) continue;
    const pixels: Part['pixels'] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop() ?? 0;
      const x = i % width;
      const y = (i - x) / width;
      pixels.push({ x, y, c: color });
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (!seen[n] && readPacked(cel, n) === color) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    parts.push({ color, pixels, ...centroid(pixels) });
  }
  return parts;
}

/**
 * Pairs each part of A with the part of B most like it: same color (in color
 * mode), then closest size and position. Unpaired parts are returned apart.
 */
function matchParts(a: Part[], b: Part[]): { pairs: [Part, Part][]; onlyA: Part[]; onlyB: Part[] } {
  const free = new Set(b);
  const pairs: [Part, Part][] = [];
  const onlyA: Part[] = [];
  // Big parts first, so they get the best matches.
  for (const part of [...a].sort((p, q) => q.pixels.length - p.pixels.length)) {
    let best: Part | null = null;
    let bestScore = Infinity;
    for (const candidate of free) {
      if (candidate.color !== part.color) continue;
      const sizeRatio =
        Math.max(candidate.pixels.length, part.pixels.length) /
        Math.max(1, Math.min(candidate.pixels.length, part.pixels.length));
      if (sizeRatio > 3) continue;
      const score = Math.hypot(candidate.cx - part.cx, candidate.cy - part.cy) + 4 * (sizeRatio - 1);
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    if (best) {
      free.delete(best);
      pairs.push([part, best]);
    } else onlyA.push(part);
  }
  return { pairs, onlyA, onlyB: [...free] };
}

/**
 * Cels of `count` frames between frame A and frame B, for every layer. Each
 * paired part moves along a straight line by whole pixels; parts that exist
 * only in A show in the first half and parts only in B in the second half.
 */
export function tweenCels(
  project: Project,
  from: number,
  to: number,
  count: number,
  mode: TweenMode,
): Record<string, Cel>[] {
  const a = project.frames[from];
  const b = project.frames[to];
  if (!a || !b) throw usage('Los frames de --from y --to deben existir');
  if (!Number.isInteger(count) || count < 1 || count > 64) throw usage('--frames debe ser un entero entre 1 y 64');
  const result: Record<string, Cel>[] = Array.from({ length: count }, () => ({}));
  for (const layer of project.layers) {
    const split = mode === 'color' ? colorParts : layerParts;
    const { pairs, onlyA, onlyB } = matchParts(split(a.cels[layer.id]), split(b.cels[layer.id]));
    for (let k = 0; k < count; k++) {
      const t = (k + 1) / (count + 1);
      const cel = createCel(project.width, project.height);
      const draw = (part: Part, dx: number, dy: number): void => {
        for (const p of part.pixels) {
          const x = p.x + dx;
          const y = p.y + dy;
          if (x >= 0 && y >= 0 && x < cel.width && y < cel.height) writePacked(cel, y * cel.width + x, p.c);
        }
      };
      if (t < 0.5) for (const part of onlyA) draw(part, 0, 0);
      for (const [pa, pb] of pairs) {
        draw(pa, Math.round((pb.cx - pa.cx) * t), Math.round((pb.cy - pa.cy) * t));
      }
      if (t >= 0.5) for (const part of onlyB) draw(part, 0, 0);
      if (cel.data.some((v, i) => i % 4 === 3 && v !== 0)) {
        const target = result[k];
        if (target) target[layer.id] = cel;
      }
    }
  }
  return result;
}
