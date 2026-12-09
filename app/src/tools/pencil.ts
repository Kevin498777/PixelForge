import { plotLine, PixelRecorder, TRANSPARENT, withBrush, type PackedColor } from '@pixelforge/core';
import type { Editor } from '../editor';
import { paintColor, type Tool, type ToolPointer } from './tool';

/** Freehand pencil, or eraser when `erase` is true (paints transparent). */
export function createPencil(erase: boolean): Tool {
  let recorder: PixelRecorder | null = null;
  let color: PackedColor = TRANSPARENT;
  let lastX = 0;
  let lastY = 0;

  // Joins the previous sample to this one so fast strokes have no gaps.
  const paintTo = (editor: Editor, x: number, y: number): void => {
    const target = recorder;
    if (!target) return;
    plotLine(
      lastX,
      lastY,
      x,
      y,
      withBrush(editor.options.size, (px, py) => target.set(px, py, color)),
    );
    lastX = x;
    lastY = y;
    editor.emit('pixels');
  };

  return {
    id: erase ? 'eraser' : 'pencil',
    label: erase ? 'Borrador' : 'Lápiz',
    shortcut: erase ? 'E' : 'B',
    begin(editor: Editor, pointer: ToolPointer) {
      const cel = editor.editableCel();
      if (!cel) return;
      recorder = new PixelRecorder(cel);
      color = erase ? TRANSPARENT : paintColor(editor, pointer);
      lastX = pointer.x;
      lastY = pointer.y;
      paintTo(editor, pointer.x, pointer.y);
    },
    move(editor: Editor, pointer: ToolPointer) {
      paintTo(editor, pointer.x, pointer.y);
    },
    end(editor: Editor) {
      editor.commit(recorder?.commit(erase ? 'Borrador' : 'Lápiz') ?? null);
      recorder = null;
    },
    cancel(editor: Editor) {
      recorder?.cancel();
      recorder = null;
      editor.emit('pixels');
    },
  };
}
