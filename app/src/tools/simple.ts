import {
  compositeFrame,
  createPainter,
  floodFillIndices,
  getPixel,
  packRgba,
  PixelRecorder,
  readPacked,
  shiftCel,
  type Cel,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { createSelectionMover } from './selection';
import { paintColor, recorderTarget, type Tool, type ToolPointer } from './tool';

/**
 * Paint bucket: one click, one history step. Works on the active layer only,
 * inside the selection if there is one, with dithering and the alpha masks.
 */
export function createFillTool(): Tool {
  let pending: ToolPointer | null = null;
  return {
    id: 'fill',
    label: 'Balde de relleno',
    shortcut: 'G',
    // Applied on release, so a second finger (pinch or two-finger undo) can still call it off.
    begin(_editor: Editor, pointer: ToolPointer) {
      pending = pointer;
    },
    move() {},
    end(editor: Editor) {
      const pointer = pending;
      pending = null;
      if (!pointer) return;
      const cel = editor.editableCel();
      if (!cel) return;
      const { tolerance, contiguous } = editor.options;
      const indices = floodFillIndices(cel, pointer.x, pointer.y, { tolerance, contiguous });
      const recorder = new PixelRecorder(cel);
      // No symmetry: the fill already covers the area the user clicked.
      const options = { ...editor.paintOptions(), symmetry: { ...editor.symmetry, mode: 'none' as const } };
      const painter = createPainter(recorderTarget(editor, recorder), paintColor(editor, pointer), options);
      for (const index of indices) painter(index % cel.width, Math.floor(index / cel.width));
      editor.commit(recorder.commit('Relleno'));
      editor.emit('pixels');
    },
    cancel() {
      pending = null;
    },
  };
}

/**
 * Eyedropper: picks the exact color (alpha included) of what is seen (all
 * visible layers) into the slot of the button used.
 */
export function createEyedropperTool(): Tool {
  // Composited once per press: dragging only reads pixels.
  let seen: Cel | null = null;
  let before: { slot: ToolPointer['slot']; color: number } | null = null;
  const pick = (editor: Editor, pointer: ToolPointer): void => {
    const pixel = seen && getPixel(seen, pointer.x, pointer.y);
    if (pixel) editor.setColor(pointer.slot, packRgba(pixel));
  };
  return {
    id: 'eyedropper',
    label: 'Cuentagotas',
    shortcut: 'I',
    begin(editor: Editor, pointer: ToolPointer) {
      seen = compositeFrame(editor.project, editor.frameIndex);
      before = { slot: pointer.slot, color: editor.colorFor(pointer.slot) };
      pick(editor, pointer);
    },
    move: pick,
    end() {
      seen = null;
      before = null;
    },
    cancel(editor: Editor) {
      // A second finger turned the touch into a pinch: keep the color there was.
      if (before) editor.setColor(before.slot, before.color);
      seen = null;
      before = null;
    },
  };
}

/**
 * Moves the whole content of the active cel, or the selected pixels when
 * there is a selection. Shown as an offset while dragging, applied on release.
 */
export function createMoveTool(): Tool {
  const selectionMover = createSelectionMover('Mover selección');
  let movingSelection = false;
  let startX = 0;
  let startY = 0;
  return {
    id: 'move',
    label: 'Mover',
    shortcut: 'V',
    begin(editor: Editor, pointer: ToolPointer) {
      movingSelection = !!(editor.selection || editor.floating);
      if (movingSelection) {
        selectionMover.begin(editor, pointer);
        return;
      }
      if (!editor.editableCel()) return;
      startX = pointer.x;
      startY = pointer.y;
      editor.moveOffset = { dx: 0, dy: 0 };
      editor.emit('pixels');
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (movingSelection) {
        selectionMover.move(editor, pointer);
        return;
      }
      if (!editor.moveOffset) return;
      editor.moveOffset = { dx: pointer.x - startX, dy: pointer.y - startY };
      editor.emit('pixels');
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (movingSelection) {
        selectionMover.end(editor, pointer);
        return;
      }
      if (!editor.moveOffset) return;
      editor.moveOffset = null;
      const cel = editor.editableCel();
      const dx = pointer.x - startX;
      const dy = pointer.y - startY;
      if (cel && (dx !== 0 || dy !== 0)) {
        const moved = shiftCel(cel, dx, dy);
        const recorder = new PixelRecorder(cel);
        const total = cel.width * cel.height;
        for (let i = 0; i < total; i++) {
          const color = readPacked(moved, i);
          if (color !== readPacked(cel, i)) recorder.setIndex(i, color);
        }
        editor.commit(recorder.commit('Mover'));
      }
      editor.emit('pixels');
    },
    cancel(editor: Editor) {
      if (movingSelection) {
        selectionMover.cancel(editor);
        return;
      }
      editor.moveOffset = null;
      editor.emit('pixels');
    },
  };
}
