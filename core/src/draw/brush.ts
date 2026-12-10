import type { Plot } from './plot';

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 8;

/**
 * Square brush of `size` pixels centered on (x, y). For even sizes the extra
 * pixel goes to the right and down, so size 2 covers (x, y) to (x + 1, y + 1).
 */
export function stampBrush(x: number, y: number, size: number, plot: Plot): void {
  const start = -Math.floor((size - 1) / 2);
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      plot(x + start + dx, y + start + dy);
    }
  }
}

/** Wraps a plot so every point becomes a brush stamp. Size 1 returns the plot unchanged. */
export function withBrush(size: number, plot: Plot): Plot {
  if (size <= 1) return plot;
  return (x, y) => stampBrush(x, y, size, plot);
}

/** Largest side of a custom brush, in pixels. */
export const MAX_CUSTOM_BRUSH = 64;

/** A brush shape made from pixels: 1 = paints. It paints with the current color. */
export interface CustomBrush {
  width: number;
  height: number;
  mask: Uint8Array;
}

/** Stamps the brush centered on (x, y), like the square brush (the extra pixel of even sides goes right and down). */
export function stampCustomBrush(x: number, y: number, brush: CustomBrush, plot: Plot): void {
  const left = x - Math.floor((brush.width - 1) / 2);
  const top = y - Math.floor((brush.height - 1) / 2);
  for (let dy = 0; dy < brush.height; dy++) {
    for (let dx = 0; dx < brush.width; dx++) {
      if (brush.mask[dy * brush.width + dx]) plot(left + dx, top + dy);
    }
  }
}

/** Wraps a plot so every point becomes a stamp of the custom brush. */
export function withCustomBrush(brush: CustomBrush, plot: Plot): Plot {
  return (x, y) => stampCustomBrush(x, y, brush, plot);
}

/**
 * Brush from an image and a mask (e.g. floating pixels of a selection): the
 * selected, non-transparent pixels, cropped to their bounds. Null if there
 * are none or it is larger than MAX_CUSTOM_BRUSH.
 */
export function brushFromPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mask: Uint8Array,
): CustomBrush | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!mask[i] || !data[i * 4 + 3]) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < 0) return null;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w > MAX_CUSTOM_BRUSH || h > MAX_CUSTOM_BRUSH) return null;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (minY + y) * width + minX + x;
      if (mask[i] && data[i * 4 + 3]) out[y * w + x] = 1;
    }
  }
  return { width: w, height: h, mask: out };
}
