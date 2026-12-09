import type { PackedColor } from '@pixelforge/core';
import type { ColorSlot, Editor, ToolId } from '../editor';

/** A pointer position already converted to image pixels. */
export interface ToolPointer {
  x: number;
  y: number;
  /** Left button (or touch/pen) paints with the primary color, right button with the secondary. */
  slot: ColorSlot;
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
