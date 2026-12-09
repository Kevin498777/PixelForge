import { floodFillIndices, getPixel, packRgba, PixelRecorder, readPacked, shiftCel } from '@pixelforge/core';
import type { Editor } from '../editor';
import { paintColor, type Tool, type ToolPointer } from './tool';

/** Paint bucket: one click, one history step. */
export function createFillTool(): Tool {
  return {
    id: 'fill',
    label: 'Balde de relleno',
    shortcut: 'G',
    begin(editor: Editor, pointer: ToolPointer) {
      const { tolerance, contiguous } = editor.options;
      const indices = floodFillIndices(editor.cel, pointer.x, pointer.y, { tolerance, contiguous });
      const recorder = new PixelRecorder(editor.cel);
      const color = paintColor(editor, pointer);
      for (const index of indices) recorder.setIndex(index, color);
      editor.commit(recorder.commit('Relleno'));
      editor.emit('pixels');
    },
    move() {},
    end() {},
    cancel() {},
  };
}

/** Eyedropper: picks the exact color (alpha included) into the slot of the button used. */
export function createEyedropperTool(): Tool {
  const pick = (editor: Editor, pointer: ToolPointer): void => {
    const pixel = getPixel(editor.cel, pointer.x, pointer.y);
    if (pixel) editor.setColor(pointer.slot, packRgba(pixel));
  };
  return {
    id: 'eyedropper',
    label: 'Cuentagotas',
    shortcut: 'I',
    begin: pick,
    move: pick,
    end() {},
    cancel() {},
  };
}

/** Moves the whole cel content. Shown as an offset while dragging, applied on release. */
export function createMoveTool(): Tool {
  let startX = 0;
  let startY = 0;
  return {
    id: 'move',
    label: 'Mover',
    shortcut: 'V',
    begin(editor: Editor, pointer: ToolPointer) {
      startX = pointer.x;
      startY = pointer.y;
      editor.moveOffset = { dx: 0, dy: 0 };
      editor.emit('pixels');
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (!editor.moveOffset) return;
      editor.moveOffset = { dx: pointer.x - startX, dy: pointer.y - startY };
      editor.emit('pixels');
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (!editor.moveOffset) return;
      editor.moveOffset = null;
      const dx = pointer.x - startX;
      const dy = pointer.y - startY;
      if (dx !== 0 || dy !== 0) {
        const moved = shiftCel(editor.cel, dx, dy);
        const recorder = new PixelRecorder(editor.cel);
        const total = editor.cel.width * editor.cel.height;
        for (let i = 0; i < total; i++) {
          const color = readPacked(moved, i);
          if (color !== readPacked(editor.cel, i)) recorder.setIndex(i, color);
        }
        editor.commit(recorder.commit('Mover'));
      }
      editor.emit('pixels');
    },
    cancel(editor: Editor) {
      editor.moveOffset = null;
      editor.emit('pixels');
    },
  };
}
