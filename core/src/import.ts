import type { Command } from './history/history';
import { MAX_CANVAS_SIZE, type Cel, type Project } from './model';
import { isCelEmpty } from './compose';
import { createProject } from './create';
import { addLayer } from './ops/layers';
import { makeCommand } from './ops/command';
import { createCel } from './pixels';

export interface SheetGrid {
  cellWidth: number;
  cellHeight: number;
  /** Empty pixels around the whole sheet. */
  margin: number;
  /** Empty pixels between cells. */
  spacing: number;
}

/** Rectangles of the cells that fit completely in a sheet of width x height. */
export function gridCells(width: number, height: number, grid: SheetGrid): { x: number; y: number }[] {
  const { cellWidth, cellHeight } = grid;
  if (!Number.isInteger(cellWidth) || !Number.isInteger(cellHeight) || cellWidth < 1 || cellHeight < 1) {
    throw new RangeError('El tamaño de celda debe ser un entero positivo');
  }
  const margin = Math.max(0, Math.floor(grid.margin));
  const spacing = Math.max(0, Math.floor(grid.spacing));
  const cells: { x: number; y: number }[] = [];
  for (let y = margin; y + cellHeight <= height - margin; y += cellHeight + spacing) {
    for (let x = margin; x + cellWidth <= width - margin; x += cellWidth + spacing) {
      cells.push({ x, y });
    }
  }
  return cells;
}

/** Copies a rectangle out of a cel; parts outside stay transparent. */
export function cropCel(cel: Cel, x: number, y: number, width: number, height: number): Cel {
  const out = createCel(width, height);
  for (let row = 0; row < height; row++) {
    const sy = y + row;
    if (sy < 0 || sy >= cel.height) continue;
    const from = Math.max(0, x);
    const to = Math.min(cel.width, x + width);
    if (to <= from) continue;
    out.data.set(
      cel.data.subarray((sy * cel.width + from) * 4, (sy * cel.width + to) * 4),
      (row * width + from - x) * 4,
    );
  }
  return out;
}

/**
 * Cuts a spritesheet into frames, left to right and top to bottom.
 * With `skipEmpty`, fully transparent cells are left out.
 */
export function sliceSpritesheet(sheet: Cel, grid: SheetGrid, skipEmpty: boolean): Cel[] {
  if (grid.cellWidth > MAX_CANVAS_SIZE || grid.cellHeight > MAX_CANVAS_SIZE) {
    throw new RangeError(`La celda no puede pasar de ${MAX_CANVAS_SIZE} px por lado`);
  }
  const cells = gridCells(sheet.width, sheet.height, grid).map(({ x, y }) =>
    cropCel(sheet, x, y, grid.cellWidth, grid.cellHeight),
  );
  return skipEmpty ? cells.filter((c) => !isCelEmpty(c)) : cells;
}

/** New project with one layer and one frame per image (all the same size). */
export function projectFromFrames(name: string, frames: readonly { cel: Cel; duration?: number }[]): Project {
  const first = frames[0];
  if (!first) throw new RangeError('No hay imágenes para importar');
  const { width, height } = first.cel;
  if (width > MAX_CANVAS_SIZE || height > MAX_CANVAS_SIZE) {
    throw new RangeError(`La imagen es de ${width}x${height}; el lienzo admite hasta ${MAX_CANVAS_SIZE} por lado`);
  }
  const project = createProject({ name, width, height });
  project.frames = frames.map((f, id) => ({
    id,
    duration: f.duration ?? Math.round(1000 / project.fps),
    cels: isCelEmpty(f.cel) ? {} : { l1: cropCel(f.cel, 0, 0, width, height) },
  }));
  return project;
}

/**
 * Adds an image as a new layer above the active one, on one frame. Images of
 * another size are placed at the top-left and cut to the canvas. Run with
 * redo(); undo removes the layer.
 */
export function importAsLayer(
  project: Project,
  image: Cel,
  frameIndex: number,
  layerIndex: number,
  name: string,
): { command: Command; layerId: string; cropped: boolean } {
  const { command: add, layer } = addLayer(project, layerIndex, name);
  const cel = cropCel(image, 0, 0, project.width, project.height);
  const command = makeCommand(
    'Importar como capa',
    () => {
      add.redo();
      const frame = project.frames[frameIndex];
      if (frame) frame.cels[layer.id] = cel;
    },
    () => add.undo(),
  );
  return { command, layerId: layer.id, cropped: image.width > project.width || image.height > project.height };
}
