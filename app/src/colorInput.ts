import { hexToPacked, type PackedColor } from '@pixelforge/core';

/**
 * Parses what a person types in the hex field: "#RRGGBB", "#RRGGBBAA", "RGB"
 * shorthand, with or without "#". Without alpha, keeps `currentAlpha`.
 * Returns null if it is not a color.
 */
export function parseHexInput(text: string, currentAlpha: number): PackedColor | null {
  let hex = text.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = [...hex].map((c) => c + c).join('');
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    hex += Math.max(0, Math.min(255, Math.round(currentAlpha)))
      .toString(16)
      .padStart(2, '0');
  }
  if (!/^[0-9a-f]{8}$/i.test(hex)) return null;
  return hexToPacked(`#${hex}`);
}

/** Default quick palette: 16 general-purpose colors for sketching. */
export const QUICK_PALETTE = [
  '#000000FF',
  '#FFFFFFFF',
  '#6B6B78FF',
  '#B4B4C0FF',
  '#7A1F2BFF',
  '#D9393BFF',
  '#F08A3CFF',
  '#F5D547FF',
  '#2E7D3AFF',
  '#7CC45BFF',
  '#1F5FA8FF',
  '#5AB4E5FF',
  '#5B3A8EFF',
  '#C266C9FF',
  '#7A4E2FFF',
  '#E8B48AFF',
] as const;
