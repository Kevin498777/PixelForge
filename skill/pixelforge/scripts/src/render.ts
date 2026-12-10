// Images for looking at a project: one frame, or every frame in a labeled sheet.
import {
  blendOver,
  compositeFrame,
  createCel,
  readPacked,
  renderFrame,
  renderText,
  scaleCel,
  writePacked,
  type Cel,
  type Project,
} from '../../../../core/src';

const LABEL_BG = 0x2a2e37ff;
const LABEL_TEXT = 0xe6e8eeff;
const TAG_TEXT = 0xffa300ff;
const SHEET_BG = 0x16181dff;
const CHECKER = [0x3a3a44ff, 0x2c2c34ff] as const;

/** A scale that makes small sprites big enough to see: about 96 px per side, 1 to 8. */
export function autoScale(project: Project): number {
  return Math.max(1, Math.min(8, Math.floor(96 / Math.max(project.width, project.height))));
}

/** Two-tone checkerboard (squares of `size` px), so transparent pixels are visible. */
function checkerboard(width: number, height: number, size: number): Cel {
  const cel = createCel(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      writePacked(cel, y * width + x, CHECKER[(Math.floor(x / size) + Math.floor(y / size)) % 2] ?? 0);
    }
  }
  return cel;
}

function paste(target: Cel, source: Cel, ox: number, oy: number, clipWidth = source.width): void {
  for (let y = 0; y < source.height; y++) {
    const ty = oy + y;
    if (ty < 0 || ty >= target.height) continue;
    for (let x = 0; x < Math.min(source.width, clipWidth); x++) {
      const tx = ox + x;
      if (tx < 0 || tx >= target.width) continue;
      const c = readPacked(source, y * source.width + x);
      if (c & 255) writePacked(target, ty * target.width + tx, c);
    }
  }
}

function fill(target: Cel, x0: number, y0: number, w: number, h: number, color: number): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (x >= 0 && y >= 0 && x < target.width && y < target.height) writePacked(target, y * target.width + x, color);
    }
  }
}

/** Text from the project font in one color. */
function text(label: string, color: number): Cel {
  const bitmap = renderText(label, 1);
  const cel = createCel(bitmap.width, bitmap.height);
  bitmap.mask.forEach((on, i) => {
    if (on) writePacked(cel, i, color);
  });
  return cel;
}

/** One frame, scaled; transparency over a checkerboard unless `transparent`. Only `layerId` if given. */
export function renderOne(
  project: Project,
  frameIndex: number,
  scale: number,
  options: { transparent: boolean; layerId?: string },
): Cel {
  let image: Cel;
  if (options.layerId) {
    const cel = project.frames[frameIndex]?.cels[options.layerId] ?? createCel(project.width, project.height);
    image = scaleCel(cel, scale);
  } else {
    image = renderFrame(project, frameIndex, { scale, background: null });
  }
  if (options.transparent) return image;
  const out = checkerboard(image.width, image.height, Math.max(2, scale * 2));
  blendOver(out, image);
  return out;
}

/**
 * Every frame in a grid with a label above each one: its number (from 1), its
 * duration and the tags it belongs to. Transparency shows as a checkerboard.
 */
export function renderSheet(project: Project, scale: number, columns: number): Cel {
  const count = project.frames.length;
  const cols = Math.max(1, Math.min(count, columns));
  const rows = Math.ceil(count / cols);
  const cellW = project.width * scale;
  const cellH = project.height * scale;
  const labelH = 13;
  const gap = 4;
  const sheet = createCel(cols * (cellW + gap) + gap, rows * (cellH + labelH + gap) + gap);
  fill(sheet, 0, 0, sheet.width, sheet.height, SHEET_BG);
  for (let i = 0; i < count; i++) {
    const x = gap + (i % cols) * (cellW + gap);
    const y = gap + Math.floor(i / cols) * (cellH + labelH + gap);
    fill(sheet, x, y, cellW, labelH, LABEL_BG);
    const tags = project.tags.filter((t) => i >= t.from && i <= t.to).map((t) => t.name);
    const number = text(`${i + 1}  ${project.frames[i]?.duration ?? 0}ms`, LABEL_TEXT);
    paste(sheet, number, x + 2, y + 1, cellW - 4);
    if (tags.length && number.width + 10 < cellW) {
      paste(sheet, text(tags.join(','), TAG_TEXT), x + number.width + 8, y + 1, cellW - number.width - 10);
    }
    const board = checkerboard(cellW, cellH, Math.max(2, scale * 2));
    blendOver(board, scaleCel(compositeFrame(project, i), scale));
    paste(sheet, board, x, y + labelH);
  }
  return sheet;
}
