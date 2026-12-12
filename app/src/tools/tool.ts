import {
  readPacked,
  withBrush,
  withCustomBrush,
  writePacked,
  type PackedColor,
  type PaintTarget,
  type PixelRecorder,
  type Plot,
} from '@pixelforge/core';
import type { ColorSlot, Editor, ToolId } from '../editor';

/** A pointer position already converted to image pixels. */
export interface ToolPointer {
  x: number;
  y: number;
  /** Left button (or touch/pen) paints with the primary color, Ctrl + left button with the secondary. */
  slot: ColorSlot;
  /** Selection tools: Shift adds to the selection, Alt subtracts. */
  shift: boolean;
  alt: boolean;
}

/**
 * A drawing tool. Receives pixel coordinates, never DOM events, and changes
 * pixels only through PixelRecorder so every change lands in the history.
 */
export interface Tool {
  readonly id: ToolId;
  readonly label: string;
  /** Single key that selects the tool. */
  readonly shortcut: string;
  begin(editor: Editor, pointer: ToolPointer): void;
  move(editor: Editor, pointer: ToolPointer): void;
  end(editor: Editor, pointer: ToolPointer): void;
  /** Aborts the gesture and restores the pixels (e.g. a second finger turned it into a pinch). */
  cancel(editor: Editor): void;
}

export function paintColor(editor: Editor, pointer: ToolPointer): PackedColor {
  return editor.colorFor(pointer.slot);
}

/** Brush stamping for pencil, eraser and line: the custom brush if one is chosen, else the square of `size`. */
export function brushPlot(editor: Editor, plot: Plot): Plot {
  if (editor.customBrush) return withCustomBrush(editor.customBrush, plot);
  if (!editor.options.pressure) return withBrush(editor.options.size, plot);
  const max = editor.options.size;
  return (x, y) => withBrush(Math.max(1, Math.round(max * editor.pointerPressure)), plot)(x, y);
}

/** Where painting lands: the stroke's recorder, limited to the selection when there is one. */
export function recorderTarget(editor: Editor, recorder: PixelRecorder): PaintTarget {
  return {
    width: recorder.cel.width,
    height: recorder.cel.height,
    original: (index) => recorder.original(index),
    write: (index, color) => {
      if (!editor.inSelection(index)) return;
      recorder.setIndex(index, color);
      editor.touchPixel(index);
    },
  };
}

/** Preview target: the overlay, reading the active cel as the original pixels. */
export function overlayTarget(editor: Editor): PaintTarget {
  const overlay = editor.overlay;
  const cel = editor.activeCel;
  return {
    width: overlay.width,
    height: overlay.height,
    original: (index) => (cel ? readPacked(cel, index) : 0),
    write: (index, color) => {
      if (editor.inSelection(index)) writePacked(overlay, index, color);
    },
  };
}
