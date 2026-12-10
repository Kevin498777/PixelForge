// pixels-set: a list of JSON drawing operations applied to one cel.
import {
  createCel,
  plotLine,
  plotRect,
  readPacked,
  shiftCel,
  writePacked,
  type Cel,
  type PackedColor,
  type Project,
} from '../../../../core/src';
import { allowedColors, formatColor, parseColor } from './colors';
import { usage } from './errors';

export type PixelOp =
  | { op: 'setPixel'; x: number; y: number; color: string }
  | { op: 'setPixels'; points: [number, number][]; color: string }
  | { op: 'fillRect'; x: number; y: number; w: number; h: number; color: string }
  | { op: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { op: 'line'; x0: number; y0: number; x1: number; y1: number; color: string }
  | { op: 'replaceColor'; from: string; to: string }
  | { op: 'shift'; dx: number; dy: number; wrap?: boolean }
  | { op: 'flip'; axis: 'x' | 'y' }
  | { op: 'clear' };

export const PIXEL_OPS = [
  'setPixel',
  'setPixels',
  'fillRect',
  'rect',
  'line',
  'replaceColor',
  'shift',
  'flip',
  'clear',
];

function int(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw usage(`${where}: debe ser un número entero`);
  return value;
}

/** Checks the shape of the ops list and returns it typed. Errors name the operation by position. */
export function parseOps(value: unknown): PixelOp[] {
  const list = Array.isArray(value) ? value : [value];
  if (list.length === 0) throw usage('La lista de operaciones está vacía');
  return list.map((raw, i) => {
    const where = `operación ${i + 1}`;
    if (!raw || typeof raw !== 'object') throw usage(`${where}: debe ser un objeto JSON con "op"`);
    const o = raw as Record<string, unknown>;
    const name = o.op;
    if (typeof name !== 'string' || !PIXEL_OPS.includes(name)) {
      throw usage(`${where}: "op" debe ser uno de ${PIXEL_OPS.join(', ')}`);
    }
    for (const key of ['x', 'y', 'w', 'h', 'x0', 'y0', 'x1', 'y1', 'dx', 'dy']) {
      if (key in o) int(o[key], `${where} (${name}).${key}`);
    }
    if (name === 'setPixels') {
      if (!Array.isArray(o.points) || o.points.some((p) => !Array.isArray(p) || p.length !== 2)) {
        throw usage(`${where} (setPixels): "points" debe ser una lista de [x, y]`);
      }
      o.points.forEach((p: unknown[], k: number) => p.forEach((n) => int(n, `${where} (setPixels).points[${k}]`)));
    }
    const required: Record<string, string[]> = {
      setPixel: ['x', 'y', 'color'],
      setPixels: ['points', 'color'],
      fillRect: ['x', 'y', 'w', 'h', 'color'],
      rect: ['x', 'y', 'w', 'h', 'color'],
      line: ['x0', 'y0', 'x1', 'y1', 'color'],
      replaceColor: ['from', 'to'],
      shift: ['dx', 'dy'],
      flip: ['axis'],
      clear: [],
    };
    for (const key of required[name] ?? []) {
      if (!(key in o)) throw usage(`${where} (${name}): falta "${key}"`);
    }
    if (name === 'flip' && o.axis !== 'x' && o.axis !== 'y') throw usage(`${where} (flip): "axis" debe ser "x" o "y"`);
    for (const key of ['color', 'from', 'to']) if (key in o) parseColor(o[key], `${where} (${name}).${key}`);
    return o as unknown as PixelOp;
  });
}

/** Colors an op list paints with (not the ones it replaces). */
function paintedColors(ops: readonly PixelOp[]): { color: PackedColor; where: string }[] {
  const out: { color: PackedColor; where: string }[] = [];
  ops.forEach((op, i) => {
    if ('color' in op) out.push({ color: parseColor(op.color, `operación ${i + 1}`), where: `operación ${i + 1}` });
    if (op.op === 'replaceColor')
      out.push({ color: parseColor(op.to, `operación ${i + 1}`), where: `operación ${i + 1}` });
  });
  return out;
}

/** Throws if an op paints with a color outside the palette (unless allowed). */
export function checkColors(project: Project, ops: readonly PixelOp[], allowNew: boolean): void {
  if (allowNew) return;
  const allowed = allowedColors(project);
  for (const { color, where } of paintedColors(ops)) {
    if (!allowed.has(color)) {
      throw usage(
        `${where}: ${formatColor(color)} no está en la paleta del proyecto. Usa un color de "info" o agrega --allow-new-colors si te lo pidieron.`,
      );
    }
  }
}

/** Applies the ops to a copy of the cel and returns it with the number of pixels that changed. */
export function applyOps(cel: Cel, ops: readonly PixelOp[]): { cel: Cel; changed: number } {
  let out: Cel = { width: cel.width, height: cel.height, data: new Uint8ClampedArray(cel.data) };
  const { width, height } = cel;
  const put =
    (color: PackedColor) =>
    (x: number, y: number): void => {
      if (x >= 0 && y >= 0 && x < width && y < height) writePacked(out, y * width + x, color);
    };
  for (const op of ops) {
    switch (op.op) {
      case 'setPixel':
        put(parseColor(op.color, 'setPixel'))(op.x, op.y);
        break;
      case 'setPixels': {
        const plot = put(parseColor(op.color, 'setPixels'));
        for (const [x, y] of op.points) plot(x, y);
        break;
      }
      case 'fillRect':
      case 'rect':
        if (op.w > 0 && op.h > 0) {
          plotRect(
            op.x,
            op.y,
            op.x + op.w - 1,
            op.y + op.h - 1,
            op.op === 'fillRect',
            put(parseColor(op.color, op.op)),
          );
        }
        break;
      case 'line':
        plotLine(op.x0, op.y0, op.x1, op.y1, put(parseColor(op.color, 'line')));
        break;
      case 'replaceColor': {
        const from = parseColor(op.from, 'replaceColor');
        const to = parseColor(op.to, 'replaceColor');
        for (let i = 0; i < width * height; i++) {
          const c = readPacked(out, i);
          // Every fully transparent pixel counts as "transparent", whatever its RGB.
          if (c === from || (from === 0 && (c & 255) === 0)) writePacked(out, i, to);
        }
        break;
      }
      case 'shift': {
        if (op.wrap) {
          const moved = createCel(width, height);
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const tx = (((x + op.dx) % width) + width) % width;
              const ty = (((y + op.dy) % height) + height) % height;
              writePacked(moved, ty * width + tx, readPacked(out, y * width + x));
            }
          }
          out = moved;
        } else {
          out = shiftCel(out, op.dx, op.dy);
        }
        break;
      }
      case 'flip': {
        const flipped = createCel(width, height);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const sx = op.axis === 'x' ? width - 1 - x : x;
            const sy = op.axis === 'y' ? height - 1 - y : y;
            writePacked(flipped, y * width + x, readPacked(out, sy * width + sx));
          }
        }
        out = flipped;
        break;
      }
      case 'clear':
        out = createCel(width, height);
        break;
    }
  }
  let changed = 0;
  for (let i = 0; i < width * height; i++) {
    const before = readPacked(cel, i);
    const after = readPacked(out, i);
    if (before !== after && ((before & 255) !== 0 || (after & 255) !== 0)) changed++;
  }
  return { cel: out, changed };
}
