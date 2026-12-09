import type { Plot } from './plot';

/**
 * Bresenham line from (x0, y0) to (x1, y1), both ends included. Integer
 * coordinates only. Also used to join pencil samples so fast strokes have no gaps.
 */
export function plotLine(x0: number, y0: number, x1: number, y1: number, plot: Plot): void {
  // Bresenham breaks ties differently depending on direction. Always tracing
  // from the same end makes A->B and B->A paint identical pixels.
  if (x0 > x1 || (x0 === x1 && y0 > y1)) {
    const points: number[] = [];
    bresenham(x1, y1, x0, y0, (x, y) => points.push(x, y));
    for (let i = points.length - 2; i >= 0; i -= 2) plot(points[i] ?? 0, points[i + 1] ?? 0);
    return;
  }
  bresenham(x0, y0, x1, y1, plot);
}

function bresenham(x0: number, y0: number, x1: number, y1: number, plot: Plot): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    plot(x, y);
    if (x === x1 && y === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
