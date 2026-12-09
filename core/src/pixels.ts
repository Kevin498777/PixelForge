import type { Cel } from './model';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_COLOR = /^#[0-9a-fA-F]{8}$/;

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

/** Parses "#RRGGBBAA". Throws on any other shape. */
export function hexToRgba(hex: string): Rgba {
  if (!isHexColor(hex)) {
    throw new Error(`Color inválido "${hex}": se esperaba #RRGGBBAA`);
  }
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
    a: parseInt(hex.slice(7, 9), 16),
  };
}

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

export function rgbaToHex({ r, g, b, a }: Rgba): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}${toHexByte(a)}`;
}

/** Creates a fully transparent cel. */
export function createCel(width: number, height: number): Cel {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export function isInside(cel: Cel, x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < cel.width && y < cel.height;
}

/** Returns the pixel at (x, y), or null if it is outside the cel. */
export function getPixel(cel: Cel, x: number, y: number): Rgba | null {
  if (!isInside(cel, x, y)) return null;
  const i = (y * cel.width + x) * 4;
  return {
    r: cel.data[i] ?? 0,
    g: cel.data[i + 1] ?? 0,
    b: cel.data[i + 2] ?? 0,
    a: cel.data[i + 3] ?? 0,
  };
}

/** Writes a pixel in place. Returns false (and does nothing) if it is outside. */
export function setPixel(cel: Cel, x: number, y: number, color: Rgba): boolean {
  if (!isInside(cel, x, y)) return false;
  const i = (y * cel.width + x) * 4;
  cel.data[i] = color.r;
  cel.data[i + 1] = color.g;
  cel.data[i + 2] = color.b;
  cel.data[i + 3] = color.a;
  return true;
}

export function cloneCel(cel: Cel): Cel {
  return { width: cel.width, height: cel.height, data: new Uint8ClampedArray(cel.data) };
}

/*
 * Packed colors: one unsigned 32-bit number 0xRRGGBBAA. Hot loops (drawing,
 * fill, history) use them to avoid allocating an object per pixel.
 */
export type PackedColor = number;

export const TRANSPARENT: PackedColor = 0;

export function packRgba({ r, g, b, a }: Rgba): PackedColor {
  return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

export function unpackRgba(color: PackedColor): Rgba {
  return { r: (color >>> 24) & 255, g: (color >>> 16) & 255, b: (color >>> 8) & 255, a: color & 255 };
}

export function hexToPacked(hex: string): PackedColor {
  return packRgba(hexToRgba(hex));
}

export function packedToHex(color: PackedColor): string {
  return rgbaToHex(unpackRgba(color));
}

/** Reads pixel number `index` (y * width + x). The caller guarantees it is in range. */
export function readPacked(cel: Cel, index: number): PackedColor {
  const i = index * 4;
  const d = cel.data;
  return (((d[i] ?? 0) << 24) | ((d[i + 1] ?? 0) << 16) | ((d[i + 2] ?? 0) << 8) | (d[i + 3] ?? 0)) >>> 0;
}

/** Writes pixel number `index` (y * width + x). The caller guarantees it is in range. */
export function writePacked(cel: Cel, index: number, color: PackedColor): void {
  const i = index * 4;
  cel.data[i] = (color >>> 24) & 255;
  cel.data[i + 1] = (color >>> 16) & 255;
  cel.data[i + 2] = (color >>> 8) & 255;
  cel.data[i + 3] = color & 255;
}
