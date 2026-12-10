import { floodFillIndices, type FillOptions } from './draw/fill';
import { plotLine } from './draw/line';
import type { Cel } from './model';
import { createCel, readPacked, writePacked } from './pixels';

/** Selected pixels of the canvas: 1 = selected. Same size as the project. */
export interface Selection {
  width: number;
  height: number;
  mask: Uint8Array;
}

export type SelectionOp = 'replace' | 'add' | 'subtract';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function emptySelection(width: number, height: number): Selection {
  return { width, height, mask: new Uint8Array(width * height) };
}

/** Rectangle between two corners (inclusive, any order), clipped to the canvas. */
export function selectRect(width: number, height: number, x0: number, y0: number, x1: number, y1: number): Selection {
  const selection = emptySelection(width, height);
  const left = Math.max(0, Math.min(x0, x1));
  const right = Math.min(width - 1, Math.max(x0, x1));
  const top = Math.max(0, Math.min(y0, y1));
  const bottom = Math.min(height - 1, Math.max(y0, y1));
  for (let y = top; y <= bottom; y++) selection.mask.fill(1, y * width + left, y * width + right + 1);
  return selection;
}

export function selectAll(width: number, height: number): Selection {
  return { width, height, mask: new Uint8Array(width * height).fill(1) };
}

/** Magic wand: the pixels the paint bucket would fill, with the same tolerance and contiguity. */
export function selectMagicWand(cel: Cel, x: number, y: number, options: FillOptions): Selection {
  const selection = emptySelection(cel.width, cel.height);
  for (const index of floodFillIndices(cel, x, y, options)) selection.mask[index] = 1;
  return selection;
}

/**
 * Lasso: pixels inside the closed polygon through `points` (pixel
 * coordinates, freehand path or polygon corners) plus the pixels on its
 * edges, so thin shapes are never empty.
 */
export function selectPolygon(width: number, height: number, points: readonly [number, number][]): Selection {
  const selection = emptySelection(width, height);
  const set = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < width && y < height) selection.mask[y * width + x] = 1;
  };
  if (points.length === 0) return selection;
  // Edges, closing back to the first point.
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] ?? [x, y];
    plotLine(x, y, nx, ny, set);
  });
  // Interior: even-odd scanline at pixel centers (vertices are pixel centers too).
  for (let y = 0; y < height; y++) {
    const xs: number[] = [];
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length] ?? [ax, ay];
      if (ay === by || y < Math.min(ay, by) || y >= Math.max(ay, by)) return;
      xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    });
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k] ?? 0); x <= Math.floor(xs[k + 1] ?? -1); x++) set(x, y);
    }
  }
  return selection;
}

/** Combines a new selection with the current one (Shift adds, Alt subtracts). */
export function combineSelections(current: Selection | null, next: Selection, op: SelectionOp): Selection {
  if (op === 'replace' || !current) return op === 'subtract' ? emptySelection(next.width, next.height) : next;
  const mask = new Uint8Array(current.mask);
  for (let i = 0; i < mask.length; i++) {
    if (op === 'add' && next.mask[i]) mask[i] = 1;
    if (op === 'subtract' && next.mask[i]) mask[i] = 0;
  }
  return { width: current.width, height: current.height, mask };
}

/** Smallest rectangle holding every selected pixel, or null if nothing is selected. */
export function selectionBounds(selection: Selection): Rect | null {
  const { width, height, mask } = selection;
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export function isSelectionEmpty(selection: Selection): boolean {
  return !selection.mask.includes(1);
}

/**
 * Pixels lifted out of a cel (or from the clipboard): an image, its own
 * shape mask, and its position on the canvas. Pixels outside the mask are
 * transparent and are never written back.
 */
export interface FloatingImage {
  image: Cel;
  mask: Uint8Array;
  x: number;
  y: number;
}

/** Copies the selected pixels into a floating image the size of the selection bounds. */
export function extractSelection(cel: Cel, selection: Selection): FloatingImage | null {
  const bounds = selectionBounds(selection);
  if (!bounds) return null;
  const image = createCel(bounds.width, bounds.height);
  const mask = new Uint8Array(bounds.width * bounds.height);
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const source = (bounds.y + y) * cel.width + bounds.x + x;
      if (!selection.mask[source]) continue;
      mask[y * bounds.width + x] = 1;
      writePacked(image, y * bounds.width + x, readPacked(cel, source));
    }
  }
  return { image, mask, x: bounds.x, y: bounds.y };
}

/**
 * Canvas indices and colors a floating image writes when dropped. Only
 * masked, non-transparent pixels inside the canvas: transparent parts of a
 * paste never erase what is below.
 */
export function floatingWrites(floating: FloatingImage, width: number, height: number): [number, number][] {
  const writes: [number, number][] = [];
  const { image, mask } = floating;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const local = y * image.width + x;
      if (!mask[local]) continue;
      const color = readPacked(image, local);
      if ((color & 255) === 0) continue;
      const cx = floating.x + x;
      const cy = floating.y + y;
      if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
      writes.push([cy * width + cx, color]);
    }
  }
  return writes;
}

/** The selection a floating image covers on the canvas (its mask at its position). */
export function floatingSelection(floating: FloatingImage, width: number, height: number): Selection {
  const selection = emptySelection(width, height);
  const { image, mask } = floating;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const cx = floating.x + x;
      const cy = floating.y + y;
      if (mask[y * image.width + x] && cx >= 0 && cy >= 0 && cx < width && cy < height) {
        selection.mask[cy * width + cx] = 1;
      }
    }
  }
  return selection;
}

/** Mirrors a floating image horizontally ("x", left-right) or vertically ("y"), in place on its bounds. */
export function flipFloating(floating: FloatingImage, axis: 'x' | 'y'): FloatingImage {
  const { width, height } = floating.image;
  const image = createCel(width, height);
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = axis === 'x' ? width - 1 - x : x;
      const sy = axis === 'y' ? height - 1 - y : y;
      const from = sy * width + sx;
      writePacked(image, y * width + x, readPacked(floating.image, from));
      mask[y * width + x] = floating.mask[from] ?? 0;
    }
  }
  return { image, mask, x: floating.x, y: floating.y };
}

/**
 * Rotates a floating image 90 degrees (1 = clockwise, -1 = counterclockwise)
 * around the center of its bounds.
 */
export function rotateFloating(floating: FloatingImage, direction: 1 | -1): FloatingImage {
  const { width, height } = floating.image;
  const image = createCel(height, width);
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Clockwise: (x, y) -> (height - 1 - y, x). Counterclockwise: (x, y) -> (y, width - 1 - x).
      const nx = direction === 1 ? height - 1 - y : y;
      const ny = direction === 1 ? x : width - 1 - x;
      const to = ny * height + nx;
      writePacked(image, to, readPacked(floating.image, y * width + x));
      mask[to] = floating.mask[y * width + x] ?? 0;
    }
  }
  // Keep the center in place. Rounding toward zero is symmetric, so rotating
  // back (or four times) returns to the exact starting position.
  const shift = Math.trunc((width - height) / 2);
  const x = floating.x + shift;
  const y = floating.y - shift;
  return { image, mask, x, y };
}
