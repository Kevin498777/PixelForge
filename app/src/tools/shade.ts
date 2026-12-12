import { hexToPacked, plotLine, PixelRecorder, shadeColor, withBrush, withSymmetry, type Plot } from '@pixelforge/core';
import type { Editor } from '../editor';
import { recorderTarget, type Tool, type ToolPointer } from './tool';

/**
 * Lighten/darken brush: moves each pixel it touches one step along its ramp
 * in the palette (left button lightens, Ctrl + left button darkens). Each pixel
 * changes at most once per stroke, so going back and forth does not keep
 * stepping. Colors outside the palette are left alone.
 */
export function createShadeTool(): Tool {
  let recorder: PixelRecorder | null = null;
  let plot: Plot | null = null;
  let last = { x: 0, y: 0 };

  return {
    id: 'shade',
    label: 'Aclarar y oscurecer',
    shortcut: 'S',
    begin(editor: Editor, pointer: ToolPointer) {
      const cel = editor.editableCel();
      if (!cel) return;
      const palette = editor.project.palette.map(hexToPacked);
      if (palette.length < 2) {
        editor.notify('Aclarar y oscurecer necesita una paleta con al menos 2 colores');
        return;
      }
      const stroke = new PixelRecorder(cel);
      const target = recorderTarget(editor, stroke);
      const direction = pointer.slot === 'primary' ? 1 : -1;
      const done = new Set<number>();
      recorder = stroke;
      const paint: Plot = (x, y) => {
        if (editor.tileMode) {
          x = ((x % cel.width) + cel.width) % cel.width;
          y = ((y % cel.height) + cel.height) % cel.height;
        }
        if (x < 0 || y < 0 || x >= cel.width || y >= cel.height) return;
        const index = y * cel.width + x;
        if (done.has(index)) return;
        done.add(index);
        const next = shadeColor(target.original(index), palette, direction);
        if (next !== null) target.write(index, next);
      };
      plot = withSymmetry(editor.symmetry, withBrush(editor.options.size, paint));
      last = { x: pointer.x, y: pointer.y };
      plot(pointer.x, pointer.y);
      editor.emit('pixels');
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (!plot) return;
      plotLine(last.x, last.y, pointer.x, pointer.y, plot);
      last = { x: pointer.x, y: pointer.y };
      editor.emit('pixels');
    },
    end(editor: Editor) {
      editor.commit(recorder?.commit('Aclarar y oscurecer') ?? null);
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
