import type { Command } from './history/history';
import { PixelRecorder } from './history/pixelPatch';
import type { Project } from './model';
import { makeCommand } from './ops/command';
import { hexToPacked, packedToHex, readPacked, type PackedColor } from './pixels';

/** A named list of colors as "#RRGGBBAA" (the same form as project.palette). */
export interface Palette {
  name: string;
  colors: string[];
}

const opaque = (rgb: string): string => `#${rgb.toUpperCase()}FF`;

/** Built-in palettes, colors as published on Lospec. */
export const PRESET_PALETTES: readonly Palette[] = [
  {
    name: 'PICO-8',
    colors: [
      '000000',
      '1d2b53',
      '7e2553',
      '008751',
      'ab5236',
      '5f574f',
      'c2c3c7',
      'fff1e8',
      'ff004d',
      'ffa300',
      'ffec27',
      '00e436',
      '29adff',
      '83769c',
      'ff77a8',
      'ffccaa',
    ].map(opaque),
  },
  {
    name: 'Sweetie 16',
    colors: [
      '1a1c2c',
      '5d275d',
      'b13e53',
      'ef7d57',
      'ffcd75',
      'a7f070',
      '38b764',
      '257179',
      '29366f',
      '3b5dc9',
      '41a6f6',
      '73eff7',
      'f4f4f4',
      '94b0c2',
      '566c86',
      '333c57',
    ].map(opaque),
  },
  {
    name: 'Endesga 32',
    colors: [
      'be4a2f',
      'd77643',
      'ead4aa',
      'e4a672',
      'b86f50',
      '733e39',
      '3e2731',
      'a22633',
      'e43b44',
      'f77622',
      'feae34',
      'fee761',
      '63c74d',
      '3e8948',
      '265c42',
      '193c3e',
      '124e89',
      '0099db',
      '2ce8f5',
      'ffffff',
      'c0cbdc',
      '8b9bb4',
      '5a6988',
      '3a4466',
      '262b44',
      '181425',
      'ff0044',
      '68386c',
      'b55088',
      'f6757a',
      'e8b796',
      'c28569',
    ].map(opaque),
  },
  {
    name: 'ARNE 16',
    colors: [
      '000000',
      '493c2b',
      'be2633',
      'e06f8b',
      '9d9d9d',
      'a46422',
      'eb8931',
      'f7e26b',
      'ffffff',
      '1b2632',
      '2f484e',
      '44891a',
      'a3ce27',
      '005784',
      '31a2f2',
      'b2dcef',
    ].map(opaque),
  },
];

export class PaletteFormatError extends Error {}

/** Max colors read from a palette file; protects against huge or hostile files. */
export const MAX_PALETTE_COLORS = 1024;

function checkCount(colors: string[]): string[] {
  if (colors.length === 0) throw new PaletteFormatError('El archivo no tiene colores');
  if (colors.length > MAX_PALETTE_COLORS) {
    throw new PaletteFormatError(`La paleta tiene más de ${MAX_PALETTE_COLORS} colores`);
  }
  return colors;
}

/** Reads a GIMP palette (.gpl). Colors come out opaque: the format has no alpha. */
export function parseGpl(text: string, fallbackName = 'Paleta'): Palette {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.trim().startsWith('GIMP Palette')) {
    throw new PaletteFormatError('No es un archivo .gpl: falta la línea "GIMP Palette"');
  }
  let name = fallbackName;
  const colors: string[] = [];
  lines.slice(1).forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#') || /^Columns:/i.test(line)) return;
    const named = /^Name:\s*(.*)$/i.exec(line);
    if (named) {
      name = named[1]?.trim() || fallbackName;
      return;
    }
    const match = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(\s|$)/.exec(line);
    const channels = match ? [match[1], match[2], match[3]].map(Number) : [];
    if (channels.length !== 3 || channels.some((c) => c > 255)) {
      throw new PaletteFormatError(`Línea ${i + 2}: se esperaba "R G B" con valores de 0 a 255`);
    }
    colors.push(opaque(channels.map((c) => c.toString(16).padStart(2, '0')).join('')));
  });
  return { name, colors: checkCount(colors) };
}

/** Writes a GIMP palette (.gpl). Alpha is dropped: the format has none. */
export function toGpl(palette: Palette): string {
  const lines = ['GIMP Palette', `Name: ${palette.name.replace(/[\r\n]/g, ' ')}`, 'Columns: 8', '#'];
  for (const hex of palette.colors) {
    const rgb = [1, 3, 5].map((i) => String(parseInt(hex.slice(i, i + 2), 16)).padStart(3, ' '));
    lines.push(`${rgb.join(' ')}\t${hex.slice(1, 7)}`);
  }
  return `${lines.join('\n')}\n`;
}

/** Reads a .hex palette (Lospec): one RRGGBB (or RRGGBBAA) per line, "#" optional. */
export function parseHexPalette(text: string, name = 'Paleta'): Palette {
  const colors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim().replace(/^#/, '');
    if (line === '') return;
    if (/^[0-9a-f]{6}$/i.test(line)) colors.push(opaque(line));
    else if (/^[0-9a-f]{8}$/i.test(line)) colors.push(`#${line.toUpperCase()}`);
    else throw new PaletteFormatError(`Línea ${i + 1}: "${raw.trim().slice(0, 20)}" no es un color RRGGBB`);
  });
  return { name, colors: checkCount(colors) };
}

/** Writes a .hex palette: RRGGBB per line, or RRGGBBAA for translucent colors. */
export function toHexPalette(palette: Palette): string {
  return `${palette.colors.map((hex) => (hex.slice(7, 9).toUpperCase() === 'FF' ? hex.slice(1, 7) : hex.slice(1)).toLowerCase()).join('\n')}\n`;
}

/**
 * Distinct non-transparent colors used in the project (or in one layer),
 * most used first. At most `limit` colors.
 */
export function extractPalette(project: Project, options: { layerId?: string; limit?: number } = {}): string[] {
  const counts = new Map<PackedColor, number>();
  for (const frame of project.frames) {
    for (const [layerId, cel] of Object.entries(frame.cels)) {
      if (options.layerId !== undefined && layerId !== options.layerId) continue;
      const total = cel.width * cel.height;
      for (let i = 0; i < total; i++) {
        const color = readPacked(cel, i);
        if ((color & 255) === 0) continue;
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, options.limit ?? 256)
    .map(([color]) => packedToHex(color));
}

/** Replaces the project palette. Null if it would not change. */
export function setPalette(project: Project, colors: string[]): Command | null {
  const before = [...project.palette];
  const after = colors.map((c) => c.toUpperCase());
  if (before.length === after.length && before.every((c, i) => c === after[i])) return null;
  return makeCommand(
    'Cambiar paleta',
    () => {
      project.palette = [...after];
    },
    () => {
      project.palette = [...before];
    },
  );
}

/**
 * Replaces every pixel of exactly `from` with `to`, in every frame of the
 * whole project or of one layer. One command; null if no pixel uses `from`.
 * Returned already applied, like a pixel stroke.
 */
export function replaceColor(project: Project, from: PackedColor, to: PackedColor, layerId?: string): Command | null {
  if (from === to) return null;
  const commands: Command[] = [];
  for (const frame of project.frames) {
    for (const [id, cel] of Object.entries(frame.cels)) {
      if (layerId !== undefined && id !== layerId) continue;
      const recorder = new PixelRecorder(cel);
      const total = cel.width * cel.height;
      for (let i = 0; i < total; i++) if (readPacked(cel, i) === from) recorder.setIndex(i, to);
      const command = recorder.commit('Reemplazar color');
      if (command) commands.push(command);
    }
  }
  if (commands.length === 0) return null;
  return makeCommand(
    'Reemplazar color',
    () => commands.forEach((c) => c.redo()),
    () => [...commands].reverse().forEach((c) => c.undo()),
  );
}

// --- Color ramps -------------------------------------------------------------

interface Hsv {
  h: number;
  s: number;
  v: number;
}

function rgbToHsv(r: number, g: number, b: number): Hsv {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const d = max - min;
  let h = 0;
  if (d > 0) {
    const [rr, gg, bb] = [r / 255, g / 255, b / 255];
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hsvToRgb({ h, s, v }: Hsv): [number, number, number] {
  const c = v * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const [r, g, b] =
    hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  const m = v - c;
  return [r, g, b].map((n) => Math.round((n + m) * 255)) as [number, number, number];
}

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/** Moves hue `h` up to `amount` degrees toward `target` along the shorter way round. */
function towardHue(h: number, target: number, amount: number): number {
  const diff = ((target - h + 540) % 360) - 180;
  const step = Math.sign(diff) * Math.min(Math.abs(diff), amount);
  return (h + step + 360) % 360;
}

/**
 * Shades of `hex`: `steps` darker, the color itself, `steps` lighter (dark to
 * light). With `hueShift`, darker shades drift toward blue/purple and lighter
 * ones toward yellow, a common pixel art technique. Alpha is kept.
 */
export function colorRamp(hex: string, steps: number, hueShift = false): string[] {
  const color = hexToPacked(hex);
  const alpha = color & 255;
  const base = rgbToHsv((color >>> 24) & 255, (color >>> 16) & 255, (color >>> 8) & 255);
  const shade = (k: number): string => {
    // k < 0 darker, k > 0 lighter, |k| <= steps.
    const t = Math.abs(k) / (steps + 1);
    const hsv: Hsv =
      k < 0
        ? {
            h: hueShift ? towardHue(base.h, 240, 12 * -k) : base.h,
            s: clamp01(base.s + (1 - base.s) * t * 0.5),
            v: clamp01(base.v * (1 - t)),
          }
        : {
            h: hueShift ? towardHue(base.h, 60, 8 * k) : base.h,
            s: clamp01(base.s * (1 - t)),
            v: clamp01(base.v + (1 - base.v) * t),
          };
    const [r, g, b] = hsvToRgb(hsv);
    return packedToHex((((r << 24) | (g << 16) | (b << 8) | alpha) >>> 0) as PackedColor);
  };
  const result: string[] = [];
  for (let k = -steps; k <= steps; k++) result.push(k === 0 ? packedToHex(color) : shade(k));
  return result;
}
