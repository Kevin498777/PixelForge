import type { Cel } from '../model';
import { readPacked, type PackedColor } from '../pixels';

export interface FillOptions {
  /** Largest per-channel difference (0-255, alpha included) still treated as the same color. */
  tolerance: number;
  /** true: only the connected area (4 directions). false: every matching pixel of the cel. */
  contiguous: boolean;
}

function channelDistance(a: PackedColor, b: PackedColor): number {
  // Fully transparent pixels count as equal whatever their hidden RGB.
  if ((a & 255) === 0 && (b & 255) === 0) return 0;
  return Math.max(
    Math.abs(((a >>> 24) & 255) - ((b >>> 24) & 255)),
    Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
    Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
    Math.abs((a & 255) - (b & 255)),
  );
}

/**
 * Pixel indices (y * width + x) the paint bucket would change when clicking
 * (x, y). Does not modify the cel. Empty if (x, y) is outside.
 */
export function floodFillIndices(cel: Cel, x: number, y: number, options: FillOptions): number[] {
  const { width, height } = cel;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) return [];
  const target = readPacked(cel, y * width + x);
  const matches = (index: number): boolean => channelDistance(readPacked(cel, index), target) <= options.tolerance;

  const result: number[] = [];
  if (!options.contiguous) {
    for (let i = 0; i < width * height; i++) if (matches(i)) result.push(i);
    return result;
  }

  // Explicit stack instead of recursion: a 512x512 area would overflow the call stack.
  const visited = new Uint8Array(width * height);
  const stack: number[] = [];
  const visit = (n: number): void => {
    if (visited[n] === 0) {
      visited[n] = 1;
      stack.push(n);
    }
  };
  visit(y * width + x);
  for (let index = stack.pop(); index !== undefined; index = stack.pop()) {
    if (!matches(index)) continue;
    result.push(index);
    const px = index % width;
    if (px > 0) visit(index - 1);
    if (px < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < width * (height - 1)) visit(index + width);
  }
  return result;
}
