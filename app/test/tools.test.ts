// Every tool driven through the real Editor, without DOM: strokes at the
// edges and outside the canvas, hidden or locked layers, cancel, undo,
// selection limits, symmetry and frame/layer changes in the middle of work.
import {
  addFrame,
  addLayer,
  createProject,
  hexToPacked,
  readPacked,
  removeFrame,
  removeLayer,
  selectRect,
  setLayerProps,
  type Cel,
} from '@pixelforge/core';
import { describe, expect, it } from 'vitest';
import { Editor, type ToolId } from '../src/editor';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  paste,
  selectAllPixels,
  transformSelection,
} from '../src/selectionActions';
import { getTool, TOOLS } from '../src/tools';
import type { ToolPointer } from '../src/tools/tool';

const BLACK = hexToPacked('#000000FF');
const RED = hexToPacked('#FF0000FF');

function editor(width = 8, height = 8): Editor {
  return new Editor(createProject({ name: 't', width, height }));
}

const at = (x: number, y: number, extra: Partial<ToolPointer> = {}): ToolPointer => ({
  x,
  y,
  slot: 'primary',
  shift: false,
  alt: false,
  ...extra,
});

/** begin at the first point, move through the rest, end at the last. */
function stroke(e: Editor, id: ToolId, points: [number, number][], extra: Partial<ToolPointer> = {}): void {
  const tool = getTool(id);
  e.setTool(id);
  const [first, ...rest] = points;
  if (!first) return;
  tool.begin(e, at(first[0], first[1], extra));
  for (const [x, y] of rest) tool.move(e, at(x, y, extra));
  const last = points[points.length - 1] ?? first;
  tool.end(e, at(last[0], last[1], extra));
}

function pixels(cel: Cel | null): number[] {
  if (!cel) return [];
  return Array.from({ length: cel.width * cel.height }, (_, i) => readPacked(cel, i));
}

const painted = (e: Editor): number => pixels(e.activeCel).filter((c) => c !== 0).length;

describe('cada herramienta en los bordes y fuera del lienzo', () => {
  const painting: ToolId[] = ['pencil', 'line', 'rect', 'ellipse', 'gradient', 'fill'];

  it.each(painting)('%s: trazos que salen del lienzo no fallan y deshacer deja todo vacío', (id) => {
    const e = editor();
    stroke(e, id, [
      [-5, -5],
      [3, 3],
      [20, 20],
    ]);
    stroke(e, id, [
      [7, 0],
      [7, 0],
    ]);
    stroke(e, id, [
      [100, 100],
      [200, -50],
    ]);
    expect(e.activeCel?.data.length).toBe(8 * 8 * 4);
    while (e.history.canUndo) e.undo();
    expect(painted(e)).toBe(0);
    expect(e.dirty).toBe(false);
  });

  it.each(TOOLS.map((t) => t.id))('%s: empezar y cancelar no deja cambios ni pasos de historial', (id) => {
    const e = editor();
    e.setColor('primary', RED);
    const tool = getTool(id);
    e.setTool(id);
    tool.begin(e, at(1, 1));
    tool.move(e, at(5, 5));
    tool.cancel(e);
    e.dropFloating();
    expect(painted(e)).toBe(0);
    expect(e.overlayActive).toBe(false);
    expect(e.history.canUndo).toBe(false);
    expect(e.selection).toBeNull();
    expect(e.primary).toBe(RED);
  });

  it.each(TOOLS.map((t) => t.id))('%s: en una capa oculta o bloqueada no pinta', (id) => {
    for (const changes of [{ visible: false }, { locked: true }]) {
      const e = editor();
      e.run(setLayerProps(e.project, 'l1', changes));
      const steps = e.history.canUndo ? 1 : 0;
      stroke(e, id, [
        [1, 1],
        [4, 4],
      ]);
      e.dropFloating();
      expect(painted(e), JSON.stringify(changes)).toBe(0);
      expect(e.history.canUndo && e.history.current !== null).toBe(steps === 1);
    }
  });
});

describe('lápiz y goma', () => {
  it('un clic pinta un píxel y deshacer/rehacer lo alterna', () => {
    const e = editor();
    stroke(e, 'pencil', [[2, 3]]);
    expect(readPacked(e.activeCel!, 3 * 8 + 2)).toBe(BLACK);
    e.undo();
    expect(readPacked(e.activeCel!, 3 * 8 + 2)).toBe(0);
    e.redo();
    expect(readPacked(e.activeCel!, 3 * 8 + 2)).toBe(BLACK);
  });

  it('un trazo es un solo paso de historial', () => {
    const e = editor();
    stroke(e, 'pencil', [
      [0, 0],
      [7, 7],
      [0, 7],
    ]);
    e.undo();
    expect(painted(e)).toBe(0);
    expect(e.history.canUndo).toBe(false);
  });

  it('pincel de 32 en un lienzo de 1x1', () => {
    const e = editor(1, 1);
    e.setOptions({ size: 32 });
    stroke(e, 'pencil', [[0, 0]]);
    expect(painted(e)).toBe(1);
  });

  it('la goma borra y el botón derecho usa el color secundario', () => {
    const e = editor();
    e.setColor('secondary', RED);
    stroke(e, 'pencil', [[1, 1]], { slot: 'secondary' });
    expect(readPacked(e.activeCel!, 9)).toBe(RED);
    stroke(e, 'eraser', [[1, 1]]);
    expect(readPacked(e.activeCel!, 9)).toBe(0);
  });

  it('simetría horizontal pinta el espejo, también en el borde', () => {
    const e = editor();
    e.setSymmetry({ mode: 'x' });
    stroke(e, 'pencil', [[0, 2]]);
    expect(readPacked(e.activeCel!, 2 * 8 + 7)).toBe(BLACK);
  });

  it('modo mosaico: un trazo que sale por un borde entra por el otro', () => {
    const e = editor();
    e.tileMode = true;
    stroke(e, 'pencil', [[9, 1]]);
    expect(readPacked(e.activeCel!, 1 * 8 + 1)).toBe(BLACK);
  });

  it('con selección solo pinta dentro de ella', () => {
    const e = editor();
    e.setSelection(selectRect(8, 8, 0, 0, 1, 1));
    stroke(e, 'pencil', [
      [0, 0],
      [7, 7],
    ]);
    expect(painted(e)).toBe(2);
  });
});

describe('balde, cuentagotas y degradado', () => {
  it('balde en un lienzo vacío llena todo; en el mismo color no agrega historial', () => {
    const e = editor();
    stroke(e, 'fill', [[3, 3]]);
    expect(painted(e)).toBe(64);
    const before = e.history.current;
    stroke(e, 'fill', [[3, 3]]);
    expect(e.history.current).toBe(before);
  });

  it('cuentagotas toma el color y fuera del lienzo no cambia nada', () => {
    const e = editor();
    e.setColor('primary', RED);
    stroke(e, 'pencil', [[1, 1]]);
    e.setColor('primary', BLACK);
    stroke(e, 'eyedropper', [[1, 1]]);
    expect(e.primary).toBe(RED);
    stroke(e, 'eyedropper', [[-1, 50]]);
    expect(e.primary).toBe(RED);
  });

  it('degradado de un solo punto no falla', () => {
    const e = editor();
    stroke(e, 'gradient', [[4, 4]]);
    expect(e.activeCel?.width ?? 8).toBe(8);
  });
});

describe('selección, mover, copiar y pegar', () => {
  it('cortar y pegar en otro frame, y deshacer todo', () => {
    const e = editor();
    stroke(e, 'pencil', [[0, 0]]);
    selectAllPixels(e);
    cutSelection(e);
    expect(painted(e)).toBe(0);
    e.run(addFrame(e.project, 1).command);
    e.selectFrame(1);
    paste(e);
    e.dropFloating();
    expect(readPacked(e.activeCel!, 0)).toBe(BLACK);
    while (e.history.canUndo) e.undo();
    expect(e.project.frames).toHaveLength(1);
    expect(readPacked(e.project.frames[0]!.cels['l1']!, 0)).toBe(0);
  });

  it('mover una selección fuera del lienzo y soltar pierde solo lo que salió', () => {
    const e = editor();
    stroke(e, 'pencil', [
      [0, 0],
      [1, 0],
    ]);
    e.setSelection(selectRect(8, 8, 0, 0, 1, 0));
    stroke(e, 'move', [
      [0, 0],
      [7, 0],
    ]);
    e.dropFloating();
    expect(painted(e)).toBe(1);
    expect(readPacked(e.activeCel!, 7)).toBe(BLACK);
    e.undo();
    expect(readPacked(e.activeCel!, 0)).toBe(BLACK);
    expect(readPacked(e.activeCel!, 1)).toBe(BLACK);
  });

  it('girar y voltear una selección no cuadrada vuelve al original con 4 giros', () => {
    const e = editor();
    stroke(e, 'pencil', [
      [1, 1],
      [3, 1],
    ]);
    e.setSelection(selectRect(8, 8, 1, 1, 3, 2));
    const before = pixels(e.activeCel);
    for (let i = 0; i < 4; i++) transformSelection(e, 'rotate-cw');
    transformSelection(e, 'flip-x');
    transformSelection(e, 'flip-x');
    e.dropFloating();
    expect(pixels(e.activeCel)).toEqual(before);
  });

  it('borrar sin selección no hace nada; pegar sin portapapeles no falla', () => {
    const e = editor();
    stroke(e, 'pencil', [[0, 0]]);
    e.setSelection(null);
    deleteSelection(e);
    expect(painted(e)).toBe(1);
    expect(() => paste(editor())).not.toThrow();
  });

  it('varita mágica y lazo fuera del lienzo no seleccionan nada', () => {
    const e = editor();
    stroke(e, 'wand', [[-3, 20]]);
    expect(e.selection).toBeNull();
    stroke(e, 'lasso', [
      [-10, -10],
      [-5, -10],
      [-5, -5],
    ]);
    expect(e.selection).toBeNull();
  });

  it('copiar con píxeles flotando no pierde lo flotante', () => {
    const e = editor();
    stroke(e, 'pencil', [[2, 2]]);
    e.setSelection(selectRect(8, 8, 2, 2, 2, 2));
    stroke(e, 'move', [
      [2, 2],
      [4, 4],
    ]);
    copySelection(e);
    e.dropFloating();
    expect(readPacked(e.activeCel!, 4 * 8 + 4)).toBe(BLACK);
  });
});

describe('cambios de frame y capa con trabajo a medias', () => {
  it('borrar el frame activo (y deshacer) deja un frame válido', () => {
    const e = editor();
    e.run(addFrame(e.project, 1).command);
    e.run(addFrame(e.project, 2).command);
    e.selectFrame(2);
    e.run(removeFrame(e.project, 2));
    expect(e.frameIndex).toBe(1);
    e.undo();
    e.undo();
    e.undo();
    expect(e.frameIndex).toBe(0);
    expect(() => e.frame).not.toThrow();
  });

  it('borrar la capa activa con píxeles flotando los suelta antes', () => {
    const e = editor();
    e.run(addLayer(e.project, 1).command);
    stroke(e, 'pencil', [[1, 1]]);
    e.setSelection(selectRect(8, 8, 1, 1, 1, 1));
    stroke(e, 'move', [
      [1, 1],
      [2, 2],
    ]);
    const layer = e.activeLayerId;
    e.run(removeLayer(e.project, layer));
    expect(e.floating).toBeNull();
    expect(e.project.layers.some((l) => l.id === e.activeLayerId)).toBe(true);
    while (e.history.canUndo) e.undo();
    expect(e.project.layers).toHaveLength(1);
  });

  it('abrir otro proyecto de otro tamaño reinicia selección, overlay e historial', () => {
    const e = editor();
    stroke(e, 'pencil', [[1, 1]]);
    e.setSelection(selectRect(8, 8, 0, 0, 3, 3));
    e.setProject(createProject({ name: 'otro', width: 3, height: 2 }));
    expect([e.overlay.width, e.overlay.height]).toEqual([3, 2]);
    expect(e.selection).toBeNull();
    expect(e.history.canUndo).toBe(false);
    stroke(e, 'pencil', [[2, 1]]);
    expect(painted(e)).toBe(1);
  });

  it('dirty: guardar, cambiar, deshacer hasta lo guardado vuelve a limpio', () => {
    const e = editor();
    stroke(e, 'pencil', [[0, 0]]);
    e.markSaved();
    expect(e.dirty).toBe(false);
    stroke(e, 'pencil', [[1, 0]]);
    expect(e.dirty).toBe(true);
    e.undo();
    expect(e.dirty).toBe(false);
    e.undo();
    expect(e.dirty).toBe(true);
  });
});
