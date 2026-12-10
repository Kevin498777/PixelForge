import type { Cel } from './model';
import { createCel, readPacked, writePacked } from './pixels';
import type { FloatingImage } from './selection';

export type ResampleAlgorithm = 'nearest' | 'rotsprite';

/** Scales a cel to any size by nearest neighbor (no new colors). */
export function scaleNearest(cel: Cel, width: number, height: number): Cel {
  const out = createCel(width, height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(cel.height - 1, Math.floor(((y + 0.5) * cel.height) / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(cel.width - 1, Math.floor(((x + 0.5) * cel.width) / width));
      writePacked(out, y * width + x, readPacked(cel, sy * cel.width + sx));
    }
  }
  return out;
}

/**
 * Scale2x (EPX): doubles a cel, rounding diagonal edges instead of making
 * blocks. Only copies existing colors.
 */
export function scale2x(cel: Cel): Cel {
  const { width, height } = cel;
  const out = createCel(width * 2, height * 2);
  const at = (x: number, y: number): number =>
    readPacked(cel, Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x)));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = at(x, y);
      const a = at(x, y - 1);
      const b = at(x + 1, y);
      const c = at(x - 1, y);
      const d = at(x, y + 1);
      const keep = c === b || a === d;
      const w = width * 2;
      writePacked(out, 2 * y * w + 2 * x, !keep && c === a ? a : p);
      writePacked(out, 2 * y * w + 2 * x + 1, !keep && a === b ? b : p);
      writePacked(out, (2 * y + 1) * w + 2 * x, !keep && d === c ? c : p);
      writePacked(out, (2 * y + 1) * w + 2 * x + 1, !keep && b === d ? d : p);
    }
  }
  return out;
}

export interface TransformOptions {
  /** Degrees, clockwise. */
  angle: number;
  /** 1 = same size. */
  scaleX: number;
  scaleY: number;
  algorithm: ResampleAlgorithm;
}

/**
 * Scales and rotates floating pixels around the center of their bounds, for
 * pixel art: every output pixel takes one source color (nearest neighbor), so
 * no new colors appear. "rotsprite" samples a Scale2x x3 (8x) version of the
 * source, which keeps lines cleaner when rotating.
 */
export function transformFloating(floating: FloatingImage, options: TransformOptions): FloatingImage {
  const { image, mask } = floating;
  const sw = Math.max(1, Math.round(image.width * Math.abs(options.scaleX)));
  const sh = Math.max(1, Math.round(image.height * Math.abs(options.scaleY)));
  const radians = (options.angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // Snap tiny float errors so 90° turns give exact sizes.
  const clean = (n: number): number => (Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : n);
  const ow = Math.max(1, Math.ceil(clean(Math.abs(sw * cos) + Math.abs(sh * sin))));
  const oh = Math.max(1, Math.ceil(clean(Math.abs(sw * sin) + Math.abs(sh * cos))));

  // Source with unmasked pixels cleared, so they stay out of the result.
  const source = createCel(image.width, image.height);
  mask.forEach((m, i) => {
    if (m) writePacked(source, i, readPacked(image, i));
  });
  const factor = options.algorithm === 'rotsprite' ? 8 : 1;
  const sampled = factor === 8 ? scale2x(scale2x(scale2x(source))) : source;

  const out = createCel(ow, oh);
  const outMask = new Uint8Array(ow * oh);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      // Output pixel center, relative to the output center, rotated back.
      const cx = x + 0.5 - ow / 2;
      const cy = y + 0.5 - oh / 2;
      const rx = clean(cx * cos + cy * sin + sw / 2);
      const ry = clean(-cx * sin + cy * cos + sh / 2);
      if (rx < 0 || ry < 0 || rx >= sw || ry >= sh) continue;
      // Scaled space -> source space (flipped when the scale is negative).
      let ux = (rx / sw) * image.width;
      let uy = (ry / sh) * image.height;
      if (options.scaleX < 0) ux = image.width - ux;
      if (options.scaleY < 0) uy = image.height - uy;
      const px = Math.min(sampled.width - 1, Math.max(0, Math.floor(ux * factor)));
      const py = Math.min(sampled.height - 1, Math.max(0, Math.floor(uy * factor)));
      const color = readPacked(sampled, py * sampled.width + px);
      if ((color & 255) === 0) continue;
      writePacked(out, y * ow + x, color);
      outMask[y * ow + x] = 1;
    }
  }
  const dx = Math.trunc((image.width - ow) / 2);
  const dy = Math.trunc((image.height - oh) / 2);
  return { image: out, mask: outMask, x: floating.x + dx, y: floating.y + dy };
}
