import type { Cel } from '../model';
import { readPacked } from '../pixels';

export interface OutlineOptions {
  /** true: around the shape, on transparent pixels. false: on the shape's own edge pixels. */
  outside: boolean;
  /** true: 8 directions (corners too). false: 4 directions. */
  diagonal: boolean;
}

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * Pixels a 1 px outline would paint. The shape is the non-transparent pixels
 * of the cel, limited to `mask` when given (a selection). Outside: transparent
 * pixels touching the shape. Inside: shape pixels touching anything that is
 * not shape (including the canvas edge).
 */
export function outlineIndices(cel: Cel, options: OutlineOptions, mask?: Uint8Array): number[] {
  const { width, height } = cel;
  const inShape = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const i = y * width + x;
    return (readPacked(cel, i) & 255) !== 0 && (!mask || mask[i] === 1);
  };
  const neighbors = options.diagonal ? N8 : N4;
  const touches = (x: number, y: number, want: boolean): boolean =>
    neighbors.some(([dx, dy]) => inShape(x + (dx ?? 0), y + (dy ?? 0)) === want);
  const result: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (options.outside) {
        if ((readPacked(cel, i) & 255) === 0 && touches(x, y, true)) result.push(i);
      } else if (inShape(x, y) && touches(x, y, false)) {
        result.push(i);
      }
    }
  }
  return result;
}
