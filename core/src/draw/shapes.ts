import type { Plot } from './plot';

/** Rectangle with corners (x0, y0) and (x1, y1), both included, in any order. */
export function plotRect(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot): void {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  if (filled) {
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) plot(x, y);
    return;
  }
  for (let x = left; x <= right; x++) {
    plot(x, top);
    if (bottom !== top) plot(x, bottom);
  }
  for (let y = top + 1; y < bottom; y++) {
    plot(left, y);
    if (right !== left) plot(right, y);
  }
}

/**
 * Outline of the ellipse inscribed in the box (x0, y0)-(x1, y1). Alois Zingl's
 * algorithm: works for any box, even and odd sizes alike, without gaps.
 */
function plotEllipseOutline(x0: number, y0: number, x1: number, y1: number, plot: Plot): void {
  let a = Math.abs(x1 - x0);
  const b = Math.abs(y1 - y0);
  let b1 = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (b1 + 1) * a * a;
  let err = dx + dy + b1 * a * a;
  if (x0 > x1) {
    x0 = x1;
    x1 += a;
  }
  if (y0 > y1) y0 = y1;
  y0 += (b + 1) >> 1;
  y1 = y0 - b1;
  a = 8 * a * a;
  b1 = 8 * b * b;
  do {
    plot(x1, y0);
    plot(x0, y0);
    plot(x0, y1);
    plot(x1, y1);
    const e2 = 2 * err;
    if (e2 <= dy) {
      y0++;
      y1--;
      dy += a;
      err += dy;
    }
    if (e2 >= dx || 2 * err > dy) {
      x0++;
      x1--;
      dx += b1;
      err += dx;
    }
  } while (x0 <= x1);
  // Flat ellipses: finish the tips.
  while (y0 - y1 <= b) {
    plot(x0 - 1, y0);
    plot(x1 + 1, y0++);
    plot(x0 - 1, y1);
    plot(x1 + 1, y1--);
  }
}

/** Ellipse inscribed in the box (x0, y0)-(x1, y1), both corners included. Each pixel is plotted once. */
export function plotEllipse(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot): void {
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  // Collect each row's span first: the raw algorithm repeats points, and a fill needs the extremes.
  const rows = bottom - top + 1;
  const minX = new Array<number>(rows).fill(Infinity);
  const maxX = new Array<number>(rows).fill(-Infinity);
  const outline = new Set<number>();
  const width = right - left + 1;
  plotEllipseOutline(left, top, right, bottom, (x, y) => {
    if (y < top || y > bottom || x < left || x > right) return;
    const row = y - top;
    minX[row] = Math.min(minX[row] ?? Infinity, x);
    maxX[row] = Math.max(maxX[row] ?? -Infinity, x);
    outline.add(row * width + (x - left));
  });
  for (let row = 0; row < rows; row++) {
    const from = minX[row] ?? Infinity;
    const to = maxX[row] ?? -Infinity;
    if (from > to) continue;
    if (filled) {
      for (let x = from; x <= to; x++) plot(x, top + row);
    }
  }
  if (!filled) {
    for (const key of outline) plot(left + (key % width), top + Math.floor(key / width));
  }
}
