import { zipSync, type Zippable } from 'fflate';
import { blendOver, compositeFrame } from './compose';
import type { Cel, Project, Tag } from './model';
import { createCel, readPacked, writePacked, type PackedColor } from './pixels';
import { encodePng } from './png';
import { scaleNearest } from './transform';

/** Largest side of an exported image, to keep memory use sane. */
export const MAX_EXPORT_SIDE = 8192;
export const MAX_EXPORT_SCALE = 16;

function checkScale(scale: number): void {
  if (!Number.isInteger(scale) || scale < 1 || scale > MAX_EXPORT_SCALE) {
    throw new RangeError(`La escala debe ser un entero entre 1 y ${MAX_EXPORT_SCALE}`);
  }
}

function checkSide(width: number, height: number): void {
  if (width > MAX_EXPORT_SIDE || height > MAX_EXPORT_SIDE) {
    throw new RangeError(`La imagen sería de ${width}x${height}; el máximo es ${MAX_EXPORT_SIDE} por lado`);
  }
}

/** The cel scaled by an integer factor (nearest neighbor). */
export function scaleCel(cel: Cel, scale: number): Cel {
  checkScale(scale);
  return scale === 1 ? cel : scaleNearest(cel, cel.width * scale, cel.height * scale);
}

/** The cel painted over a solid background color (null = keep transparency). */
export function withBackground(cel: Cel, background: PackedColor | null): Cel {
  if (background === null) return cel;
  const out = createCel(cel.width, cel.height);
  for (let i = 0; i < cel.width * cel.height; i++) writePacked(out, i, background);
  blendOver(out, cel);
  return out;
}

export interface ImageExportOptions {
  scale: number;
  /** Solid background, or null for transparent. */
  background: PackedColor | null;
}

/** One frame as seen (all visible layers), scaled and with its background. */
export function renderFrame(project: Project, frameIndex: number, options: ImageExportOptions): Cel {
  checkScale(options.scale);
  checkSide(project.width * options.scale, project.height * options.scale);
  return withBackground(scaleCel(compositeFrame(project, frameIndex), options.scale), options.background);
}

/** PNG of one frame. */
export function exportFramePng(project: Project, frameIndex: number, options: ImageExportOptions): Uint8Array {
  return encodePng(renderFrame(project, frameIndex, options));
}

// --- Spritesheet ---------------------------------------------------------------

export type SheetLayout = 'horizontal' | 'vertical' | 'grid';

export interface SheetOptions extends ImageExportOptions {
  layout: SheetLayout;
  /** Grid only: frames per row. */
  columns: number;
  /** Empty pixels between frames (not around the sheet). */
  padding: number;
}

/** Position of each cell and the sheet size, for `count` cells of cellWidth x cellHeight. */
export function layoutSheet(
  count: number,
  cellWidth: number,
  cellHeight: number,
  options: Pick<SheetOptions, 'layout' | 'columns' | 'padding'>,
): { width: number; height: number; positions: { x: number; y: number }[] } {
  const padding = Math.max(0, Math.floor(options.padding));
  const columns =
    options.layout === 'horizontal'
      ? Math.max(1, count)
      : options.layout === 'vertical'
        ? 1
        : Math.max(1, Math.min(count, Math.floor(options.columns)));
  const rows = Math.max(1, Math.ceil(count / columns));
  const positions = Array.from({ length: count }, (_, i) => ({
    x: (i % columns) * (cellWidth + padding),
    y: Math.floor(i / columns) * (cellHeight + padding),
  }));
  return {
    width: columns * cellWidth + (columns - 1) * padding,
    height: rows * cellHeight + (rows - 1) * padding,
    positions,
  };
}

/** Metadata in the "array" flavor of Aseprite's JSON, read by most game engines and tools. */
export interface AsepriteJson {
  frames: {
    filename: string;
    frame: { x: number; y: number; w: number; h: number };
    rotated: false;
    trimmed: false;
    spriteSourceSize: { x: number; y: number; w: number; h: number };
    sourceSize: { w: number; h: number };
    duration: number;
  }[];
  meta: {
    app: string;
    version: string;
    image: string;
    format: 'RGBA8888';
    size: { w: number; h: number };
    scale: string;
    frameTags: { name: string; from: number; to: number; direction: 'forward' | 'pingpong' }[];
    layers: { name: string; opacity: number; blendMode: string }[];
  };
}

/** Tags that fall inside the exported frames, renumbered from the first exported frame. */
export function tagsForFrames(tags: readonly Tag[], frames: readonly number[]): AsepriteJson['meta']['frameTags'] {
  const result: AsepriteJson['meta']['frameTags'] = [];
  for (const tag of tags) {
    const from = frames.indexOf(tag.from);
    const to = frames.lastIndexOf(tag.to);
    if (from < 0 || to < from) continue;
    // Only tags whose whole range was exported in order.
    const inside = frames.slice(from, to + 1);
    if (inside.length !== tag.to - tag.from + 1 || inside.some((f, k) => f !== tag.from + k)) continue;
    result.push({ name: tag.name, from, to, direction: tag.direction });
  }
  return result;
}

/** Aseprite blend mode names for the layer metadata. */
const ASEPRITE_BLEND: Record<string, string> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  lighten: 'lighten',
  darken: 'darken',
  add: 'addition',
  difference: 'difference',
};

/**
 * Spritesheet of the given frames (in that order) plus its Aseprite-style JSON.
 * `imageName` is the PNG file name the JSON points to.
 */
export function buildSpritesheet(
  project: Project,
  frames: readonly number[],
  options: SheetOptions,
  imageName: string,
): { image: Cel; json: AsepriteJson } {
  checkScale(options.scale);
  if (frames.length === 0) throw new RangeError('No hay frames para exportar');
  const cellW = project.width * options.scale;
  const cellH = project.height * options.scale;
  const padding = Math.max(0, Math.floor(options.padding));
  const layout = layoutSheet(frames.length, cellW, cellH, { ...options, padding });
  checkSide(layout.width, layout.height);
  const image = createCel(layout.width, layout.height);
  const jsonFrames: AsepriteJson['frames'] = [];
  frames.forEach((frameIndex, i) => {
    const cell = renderFrame(project, frameIndex, options);
    const pos = layout.positions[i] ?? { x: 0, y: 0 };
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        writePacked(image, (pos.y + y) * layout.width + pos.x + x, readPacked(cell, y * cellW + x));
      }
    }
    jsonFrames.push({
      filename: `${project.name} ${i}`,
      frame: { x: pos.x, y: pos.y, w: cellW, h: cellH },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: cellW, h: cellH },
      sourceSize: { w: cellW, h: cellH },
      duration: project.frames[frameIndex]?.duration ?? 100,
    });
  });
  return {
    image,
    json: {
      frames: jsonFrames,
      meta: {
        app: 'PixelForge',
        version: '1',
        image: imageName,
        format: 'RGBA8888',
        size: { w: layout.width, h: layout.height },
        scale: String(options.scale),
        frameTags: tagsForFrames(project.tags, frames),
        layers: project.layers.map((l) => ({
          name: l.name,
          opacity: Math.round(l.opacity * 255),
          blendMode: ASEPRITE_BLEND[l.blendMode] ?? 'normal',
        })),
      },
    },
  };
}

// --- PNG sequence --------------------------------------------------------------

/** Safe file name part: letters, digits, "-" and "_" only. */
export function fileSafe(name: string, fallback: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}

/**
 * File names for a PNG sequence: frames inside a tag are "tag_00.png",
 * numbered within the tag; the rest "frame_000.png" by their position.
 */
export function sequenceFileNames(project: Project, frames: readonly number[]): string[] {
  const used = new Set<string>();
  return frames.map((frameIndex, position) => {
    const tag = project.tags.find((t) => frameIndex >= t.from && frameIndex <= t.to);
    let base = tag
      ? `${fileSafe(tag.name, 'tag')}_${String(frameIndex - tag.from).padStart(2, '0')}`
      : `frame_${String(position).padStart(3, '0')}`;
    // Ping-pong passes through frames twice: keep every file.
    for (let n = 2; used.has(base); n++) base = `${base}_${n}`;
    used.add(base);
    return `${base}.png`;
  });
}

/** A .zip with one PNG per frame. */
export function exportPngSequence(
  project: Project,
  frames: readonly number[],
  options: ImageExportOptions,
): Uint8Array {
  const names = sequenceFileNames(project, frames);
  const entries: Zippable = {};
  frames.forEach((frameIndex, i) => {
    entries[names[i] ?? `frame_${i}.png`] = [exportFramePng(project, frameIndex, options), { level: 0 }];
  });
  return zipSync(entries);
}
