import { unpackRgba, type PackedColor } from '../pixels';

interface Tone {
  color: PackedColor;
  luma: number;
  hue: number;
  saturation: number;
}

function tone(color: PackedColor): Tone {
  const { r, g, b } = unpackRgba(color);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = (((g - b) / d) % 6) * 60;
    else if (max === g) hue = ((b - r) / d + 2) * 60;
    else hue = ((r - g) / d + 4) * 60;
    if (hue < 0) hue += 360;
  }
  return { color, luma: 0.299 * r + 0.587 * g + 0.114 * b, hue, saturation: max === 0 ? 0 : d / max };
}

const GREY = 0.25;
const HUE_RANGE = 30;

/** Whether two tones belong to the same ramp: both greyish, or both colored with close hues. */
function sameFamily(a: Tone, b: Tone): boolean {
  const aGrey = a.saturation < GREY;
  const bGrey = b.saturation < GREY;
  if (aGrey || bGrey) return aGrey && bGrey;
  const diff = Math.abs(a.hue - b.hue) % 360;
  return Math.min(diff, 360 - diff) <= HUE_RANGE;
}

/**
 * The next lighter (direction 1) or darker (-1) palette color in the ramp of
 * `color`. Ramps are palette colors of the same family (similar hue, or
 * greys) ordered by brightness; if the family has no next step, the whole
 * palette by brightness is used. Null if `color` is not in the palette or is
 * already the lightest/darkest. Alpha of `color` is kept.
 */
export function shadeColor(color: PackedColor, palette: readonly PackedColor[], direction: 1 | -1): PackedColor | null {
  const alpha = color & 255;
  if (alpha === 0) return null;
  const opaque = ((color & 0xffffff00) | 255) >>> 0;
  const tones = [...new Set(palette.map((c) => ((c & 0xffffff00) | 255) >>> 0))].map(tone);
  const current = tones.find((t) => t.color === opaque);
  if (!current) return null;
  const step = (candidates: Tone[]): Tone | undefined => {
    const sorted = [...candidates].sort((a, b) => a.luma - b.luma || a.color - b.color);
    return sorted[sorted.findIndex((t) => t.color === opaque) + direction];
  };
  const next = step(tones.filter((t) => sameFamily(t, current))) ?? step(tones);
  return next ? ((next.color & 0xffffff00) | alpha) >>> 0 : null;
}
