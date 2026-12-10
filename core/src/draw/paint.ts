import type { PackedColor } from '../pixels';
import type { Plot } from './plot';

/**
 * Mirror mode. "x" mirrors left-right (across a vertical axis), "y" mirrors
 * top-bottom (across a horizontal axis), "both" does both (4 copies).
 */
export type SymmetryMode = 'none' | 'x' | 'y' | 'both';

export interface Symmetry {
  mode: SymmetryMode;
  /**
   * Twice the axis position, in pixel edges. The image width puts the axis in
   * the middle; an odd value puts it on the center of a pixel column.
   */
  axisX2: number;
  axisY2: number;
}

export type DitherPattern = 'none' | 'checker' | 'bayer2' | 'bayer4';

/** How painting is filtered before it reaches the pixels. */
export interface PaintOptions {
  symmetry: Symmetry;
  dither: DitherPattern;
  /** Bayer patterns: share of pixels painted, 0-1. Checker always paints half. */
  ditherDensity: number;
  /** Keep each pixel's alpha: only recolor pixels that are not transparent. */
  alphaLock: boolean;
  /** Paint (color and alpha) only where there already is a non-transparent pixel. */
  onlyExisting: boolean;
  /** Tile mode: points past an edge come in from the opposite edge, for seamless textures. */
  wrap?: boolean;
}

export const DEFAULT_PAINT_OPTIONS: PaintOptions = {
  symmetry: { mode: 'none', axisX2: 0, axisY2: 0 },
  dither: 'none',
  ditherDensity: 0.5,
  alphaLock: false,
  onlyExisting: false,
};

/** The point and its mirror images, without duplicates (a point on an axis is its own mirror). */
export function mirrorPoints(x: number, y: number, symmetry: Symmetry): [number, number][] {
  const { mode, axisX2, axisY2 } = symmetry;
  const mx = axisX2 - 1 - x;
  const my = axisY2 - 1 - y;
  const points: [number, number][] = [[x, y]];
  if (mode === 'x' || mode === 'both') points.push([mx, y]);
  if (mode === 'y' || mode === 'both') points.push([x, my]);
  if (mode === 'both') points.push([mx, my]);
  return points.filter(([px, py], i) => points.findIndex(([qx, qy]) => qx === px && qy === py) === i);
}

/** Wraps a plot so each point is also painted at its mirror images. */
export function withSymmetry(symmetry: Symmetry, plot: Plot): Plot {
  if (symmetry.mode === 'none') return plot;
  return (x, y) => {
    for (const [px, py] of mirrorPoints(x, y, symmetry)) plot(px, py);
  };
}

const BAYER2 = [0, 2, 3, 1];
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/**
 * Whether the dither pattern paints pixel (x, y). The pattern is anchored to
 * the canvas, so overlapping strokes line up instead of shifting.
 */
export function ditherAllows(pattern: DitherPattern, density: number, x: number, y: number): boolean {
  if (pattern === 'none') return true;
  if (pattern === 'checker') return mod(x + y, 2) === 0;
  const size = pattern === 'bayer2' ? 2 : 4;
  const matrix = pattern === 'bayer2' ? BAYER2 : BAYER4;
  const threshold = matrix[mod(y, size) * size + mod(x, size)] ?? 0;
  return threshold < Math.round(density * size * size);
}

/**
 * Threshold (0-1) of the pattern at (x, y), for blending two colors by a
 * value t: the second color wins where t > threshold. "none" splits at 0.5;
 * the checker gives three bands (first, 50 % mix, second).
 */
export function ditherThreshold(pattern: DitherPattern, x: number, y: number): number {
  if (pattern === 'none') return 0.5;
  if (pattern === 'checker') return mod(x + y, 2) === 0 ? 1 / 3 : 2 / 3;
  const size = pattern === 'bayer2' ? 2 : 4;
  const matrix = pattern === 'bayer2' ? BAYER2 : BAYER4;
  return ((matrix[mod(y, size) * size + mod(x, size)] ?? 0) + 0.5) / (size * size);
}

/**
 * Color to write over `original` under alpha lock / only-existing, or null to
 * leave the pixel alone.
 */
export function maskedColor(original: PackedColor, color: PackedColor, options: PaintOptions): PackedColor | null {
  const originalAlpha = original & 255;
  if ((options.alphaLock || options.onlyExisting) && originalAlpha === 0) return null;
  if (options.alphaLock) return ((color & 0xffffff00) | originalAlpha) >>> 0;
  return color;
}

/** Where a painter reads the original pixel and writes the new one. */
export interface PaintTarget {
  width: number;
  height: number;
  /** Color before the current stroke. */
  original(index: number): PackedColor;
  write(index: number, color: PackedColor): void;
}

/**
 * Plot that paints `color` through symmetry, dithering and the alpha masks.
 * Brush stamping goes before this (mirror after the brush, so even-sized
 * brushes mirror exactly).
 */
export function createPainter(target: PaintTarget, color: PackedColor, options: PaintOptions): Plot {
  const paintPixel: Plot = (x, y) => {
    if (options.wrap) {
      x = mod(x, target.width);
      y = mod(y, target.height);
    }
    if (x < 0 || y < 0 || x >= target.width || y >= target.height) return;
    if (!ditherAllows(options.dither, options.ditherDensity, x, y)) return;
    const index = y * target.width + x;
    const next = maskedColor(target.original(index), color, options);
    if (next !== null) target.write(index, next);
  };
  return withSymmetry(options.symmetry, paintPixel);
}

/**
 * Pixel perfect: tracks the pixels of a 1-pixel stroke and reports the
 * middle pixel of each L-shaped corner, which the caller removes, so curves
 * stay one pixel thick.
 */
export class PixelPerfect {
  private points: [number, number][] = [];

  /** Adds the next stroke pixel. Returns the pixel to remove, or null. */
  push(x: number, y: number): [number, number] | null {
    const last = this.points[this.points.length - 1];
    if (last && last[0] === x && last[1] === y) return null;
    this.points.push([x, y]);
    const n = this.points.length;
    if (n < 3) return null;
    const a = this.points[n - 3] as [number, number];
    const b = this.points[n - 2] as [number, number];
    const c = this.points[n - 1] as [number, number];
    const orthogonal = (p: [number, number], q: [number, number]): boolean =>
      Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) === 1;
    const diagonal = Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1;
    if (orthogonal(a, b) && orthogonal(b, c) && diagonal) {
      this.points.splice(n - 2, 1);
      return b;
    }
    return null;
  }

  reset(): void {
    this.points = [];
  }
}
