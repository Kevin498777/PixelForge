import {
  gradientUsesSecond,
  maskedColor,
  PixelRecorder,
  type Gradient,
  type PackedColor,
  type PaintTarget,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import { overlayTarget, recorderTarget, type Tool, type ToolPointer } from './tool';

/**
 * Fills the layer (or the selection) with a gradient between two colors,
 * mixed with the chosen dither pattern so no new colors are created.
 */
function paintGradient(
  editor: Editor,
  target: PaintTarget,
  gradient: Gradient,
  from: PackedColor,
  to: PackedColor,
): void {
  const options = editor.paintOptions();
  for (let y = 0; y < target.height; y++) {
    for (let x = 0; x < target.width; x++) {
      const index = y * target.width + x;
      const color = maskedColor(target.original(index), gradientUsesSecond(gradient, x, y) ? to : from, options);
      if (color !== null) target.write(index, color);
    }
  }
}

/**
 * Gradient: drag from where the first color goes to where the second one
 * ends (linear), or from the center outwards (radial). Left button goes
 * primary to secondary, right button the other way round.
 */
export function createGradientTool(): Tool {
  let start: { x: number; y: number } | null = null;
  let colors: [PackedColor, PackedColor] = [0, 0];

  const gradientTo = (editor: Editor, pointer: ToolPointer): Gradient => ({
    kind: editor.options.gradientKind,
    x0: (start?.x ?? 0) + 0.5,
    y0: (start?.y ?? 0) + 0.5,
    x1: pointer.x + 0.5,
    y1: pointer.y + 0.5,
    dither: editor.options.dither,
  });

  const clearPreview = (editor: Editor): void => {
    editor.overlay.data.fill(0);
    editor.overlayActive = false;
    editor.emit('pixels');
  };

  return {
    id: 'gradient',
    label: 'Degradado',
    shortcut: 'D',
    begin(editor: Editor, pointer: ToolPointer) {
      if (!editor.editableCel()) return;
      start = { x: pointer.x, y: pointer.y };
      const pair: [PackedColor, PackedColor] = [editor.primary, editor.secondary];
      colors = pointer.slot === 'primary' ? pair : [pair[1], pair[0]];
      this.move(editor, pointer);
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (!start) return;
      editor.overlay.data.fill(0);
      paintGradient(editor, overlayTarget(editor), gradientTo(editor, pointer), ...colors);
      editor.overlayActive = true;
      editor.emit('pixels');
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (!start) return;
      const gradient = gradientTo(editor, pointer);
      start = null;
      clearPreview(editor);
      const cel = editor.editableCel();
      if (!cel) return;
      const recorder = new PixelRecorder(cel);
      paintGradient(editor, recorderTarget(editor, recorder), gradient, ...colors);
      editor.commit(recorder.commit('Degradado'));
    },
    cancel(editor: Editor) {
      start = null;
      clearPreview(editor);
    },
  };
}
