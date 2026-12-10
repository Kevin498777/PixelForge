import {
  createPainter,
  plotEllipse,
  plotLine,
  plotRect,
  PixelRecorder,
  TRANSPARENT,
  withBrush,
  type PackedColor,
  type Plot,
} from '@pixelforge/core';
import type { Editor, ToolId } from '../editor';
import { brushPlot, overlayTarget, paintColor, recorderTarget, type Tool, type ToolPointer } from './tool';

type ShapeKind = 'line' | 'rect' | 'ellipse';

const LABELS: Record<ShapeKind, { label: string; shortcut: string }> = {
  line: { label: 'Línea', shortcut: 'L' },
  rect: { label: 'Rectángulo', shortcut: 'U' },
  ellipse: { label: 'Elipse', shortcut: 'O' },
};

function drawShape(kind: ShapeKind, editor: Editor, x0: number, y0: number, x1: number, y1: number, plot: Plot): void {
  const { size, filled } = editor.options;
  if (kind === 'line') plotLine(x0, y0, x1, y1, brushPlot(editor, plot));
  else if (kind === 'rect') plotRect(x0, y0, x1, y1, filled, filled ? plot : withBrush(size, plot));
  else plotEllipse(x0, y0, x1, y1, filled, filled ? plot : withBrush(size, plot));
}

/**
 * Line, rectangle and ellipse: previewed on the overlay while dragging and
 * written to the cel (through the history) on release.
 */
export function createShapeTool(kind: ShapeKind): Tool {
  let startX = 0;
  let startY = 0;
  let color: PackedColor = TRANSPARENT;
  let active = false;

  const preview = (editor: Editor, x: number, y: number): void => {
    editor.overlay.data.fill(0);
    // Same filters as the final shape (symmetry, dither, alpha masks), drawn on the overlay.
    drawShape(kind, editor, startX, startY, x, y, createPainter(overlayTarget(editor), color, editor.paintOptions()));
    editor.overlayActive = true;
    editor.emit('pixels');
  };

  const clearPreview = (editor: Editor): void => {
    editor.overlay.data.fill(0);
    editor.overlayActive = false;
    editor.emit('pixels');
  };

  return {
    id: kind as ToolId,
    label: LABELS[kind].label,
    shortcut: LABELS[kind].shortcut,
    begin(editor: Editor, pointer: ToolPointer) {
      if (!editor.editableCel()) return;
      startX = pointer.x;
      startY = pointer.y;
      color = paintColor(editor, pointer);
      active = true;
      preview(editor, pointer.x, pointer.y);
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (active) preview(editor, pointer.x, pointer.y);
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (!active) return;
      active = false;
      const cel = editor.editableCel();
      if (!cel) {
        clearPreview(editor);
        return;
      }
      const recorder = new PixelRecorder(cel);
      const painter = createPainter(recorderTarget(editor, recorder), color, editor.paintOptions());
      drawShape(kind, editor, startX, startY, pointer.x, pointer.y, painter);
      clearPreview(editor);
      editor.commit(recorder.commit(LABELS[kind].label));
    },
    cancel(editor: Editor) {
      active = false;
      clearPreview(editor);
    },
  };
}
