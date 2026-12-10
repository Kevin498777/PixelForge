import {
  createPainter,
  mirrorPoints,
  PixelPerfect,
  plotLine,
  PixelRecorder,
  TRANSPARENT,
  type Plot,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { brushPlot, paintColor, recorderTarget, type Tool, type ToolPointer } from './tool';

/**
 * Freehand pencil, or eraser when `erase` is true (paints transparent).
 * Painting goes through symmetry, dithering and the alpha masks; the pencil
 * at size 1 can also run pixel perfect.
 */
export function createPencil(erase: boolean): Tool {
  let recorder: PixelRecorder | null = null;
  let plot: Plot | null = null;
  let lastX = 0;
  let lastY = 0;

  // Joins the previous sample to this one so fast strokes have no gaps.
  const paintTo = (editor: Editor, x: number, y: number): void => {
    if (!plot) return;
    plotLine(lastX, lastY, x, y, plot);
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
      const stroke = new PixelRecorder(cel);
      recorder = stroke;
      const options = editor.paintOptions(erase);
      const painter = createPainter(
        recorderTarget(editor, stroke),
        erase ? TRANSPARENT : paintColor(editor, pointer),
        options,
      );
      const { size, pixelPerfect } = editor.options;
      if (!erase && pixelPerfect && size === 1 && !editor.customBrush) {
        const filter = new PixelPerfect();
        plot = (px, py) => {
          const removed = filter.push(px, py);
          painter(px, py);
          if (!removed) return;
          for (const [rx, ry] of mirrorPoints(removed[0], removed[1], options.symmetry)) {
            if (rx >= 0 && ry >= 0 && rx < cel.width && ry < cel.height) stroke.restore(ry * cel.width + rx);
          }
        };
      } else {
        plot = brushPlot(editor, painter);
      }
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
      plot = null;
    },
    cancel(editor: Editor) {
      recorder?.cancel();
      recorder = null;
      plot = null;
      editor.emit('pixels');
    },
  };
}
