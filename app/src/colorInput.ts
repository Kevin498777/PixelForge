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
