// Colors as the CLI reads and prints them: "#RRGGBB", "#RRGGBBAA" or "transparent".
import { packedToHex, type PackedColor, type Project } from '../../../../core/src';
import { usage } from './errors';

export const TRANSPARENT = 0;

/** Parses "#RGB"-less hex colors: "#ff004d", "ff004d", "#ff004d80", "transparent". */
export function parseColor(value: unknown, where: string): PackedColor {
  if (value === 'transparent' || value === 'transparente') return TRANSPARENT;
  if (typeof value !== 'string' || !/^#?([0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
    throw usage(`${where}: color inválido ${JSON.stringify(value)}; usa "#RRGGBB", "#RRGGBBAA" o "transparent"`);
  }
  const hex = value.replace('#', '');
  return parseInt(hex.length === 6 ? `${hex}ff` : hex, 16) >>> 0;
}

/** "#rrggbb" for opaque colors, "#rrggbbaa" otherwise, "transparent" for alpha 0. */
export function formatColor(color: PackedColor): string {
  if ((color & 0xff) === 0) return 'transparent';
  const hex = packedToHex(color).replace('#', '').toLowerCase();
  return `#${hex.endsWith('ff') && hex.length === 8 ? hex.slice(0, 6) : hex}`;
}

/** Palette colors of the project as packed values. */
export function paletteColors(project: Project): PackedColor[] {
  return project.palette.map((hex) => parseColor(hex, 'paleta'));
}

/** Every color used in any cel, with its pixel count (transparent pixels are not counted). */
export function usedColors(project: Project): Map<PackedColor, number> {
  const counts = new Map<PackedColor, number>();
  for (const frame of project.frames) {
    for (const cel of Object.values(frame.cels)) {
      const d = cel.data;
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        const c = (((d[i] ?? 0) << 24) | ((d[i + 1] ?? 0) << 16) | ((d[i + 2] ?? 0) << 8) | (d[i + 3] ?? 0)) >>> 0;
        counts.set(c, (counts.get(c) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/**
 * Colors a change may use without --allow-new-colors: the palette, or (if the
 * project has none) the colors already in the drawing. Transparent is always allowed.
 */
export function allowedColors(project: Project): Set<PackedColor> {
  const allowed = new Set<PackedColor>(project.palette.length ? paletteColors(project) : usedColors(project).keys());
  allowed.add(TRANSPARENT);
  return allowed;
}

/** Squared RGB distance with a little weight on alpha, to find the nearest palette color. */
export function colorDistance(a: PackedColor, b: PackedColor): number {
  const dr = ((a >>> 24) & 255) - ((b >>> 24) & 255);
  const dg = ((a >>> 16) & 255) - ((b >>> 16) & 255);
  const db = ((a >>> 8) & 255) - ((b >>> 8) & 255);
  const da = (a & 255) - (b & 255);
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db + da * da;
}

export function nearestColor(color: PackedColor, choices: readonly PackedColor[]): PackedColor {
  let best = choices[0] ?? color;
  let bestDistance = Infinity;
  for (const c of choices) {
    const d = colorDistance(color, c);
    if (d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return best;
}
