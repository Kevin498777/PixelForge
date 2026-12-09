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
