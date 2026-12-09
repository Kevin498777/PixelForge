import type { Cel } from '../model';
import { createCel } from '../pixels';

/**
 * Returns a copy of the cel moved by (dx, dy). Pixels pushed past the edge are
 * lost and the uncovered area becomes transparent.
 */
export function shiftCel(cel: Cel, dx: number, dy: number): Cel {
  const { width, height } = cel;
  const out = createCel(width, height);
  for (let y = 0; y < height; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= height) continue;
    const fromX = Math.max(0, -dx);
    const toX = Math.min(width, width - dx);
    if (fromX >= toX) continue;
    const src = (y * width + fromX) * 4;
    out.data.set(cel.data.subarray(src, (y * width + toX) * 4), (ty * width + fromX + dx) * 4);
  }
  return out;
}
