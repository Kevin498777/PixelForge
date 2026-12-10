import { ditherThreshold, type DitherPattern } from './paint';

export type GradientKind = 'linear' | 'radial';

export interface Gradient {
  kind: GradientKind;
  /** Start point (linear) or center (radial), in pixels. */
  x0: number;
  y0: number;
  /** End point (linear) or a point on the edge (radial). */
  x1: number;
  y1: number;
  dither: DitherPattern;
}

/** Position 0-1 of pixel (x, y) along the gradient, measured at the pixel center. */
export function gradientT(gradient: Gradient, x: number, y: number): number {
  const { kind, x0, y0, x1, y1 } = gradient;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) return 0;
  const px = x - x0;
  const py = y - y0;
  const t = kind === 'linear' ? (px * dx + py * dy) / length2 : Math.sqrt((px * px + py * py) / length2);
  return Math.max(0, Math.min(1, t));
}

/**
 * Which of the two colors pixel (x, y) gets: false = first (start), true =
 * second (end). Only ever the two colors, mixed by the dither pattern, so the
 * gradient never creates colors outside the palette.
 */
export function gradientUsesSecond(gradient: Gradient, x: number, y: number): boolean {
  return gradientT(gradient, x, y) > ditherThreshold(gradient.dither, x, y);
}
