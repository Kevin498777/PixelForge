import {
  combineSelections,
  createCel,
  selectMagicWand,
  selectPolygon,
  selectRect,
  type FloatingImage,
  type SelectionOp,
} from '@pixelforge/core';
import type { Editor } from '../editor';
import type { Tool, ToolPointer } from './tool';

const opFor = (pointer: ToolPointer): SelectionOp => (pointer.shift ? 'add' : pointer.alt ? 'subtract' : 'replace');

/** True if the pointer is on a selected pixel (or on floating pixels). */
export function onSelection(editor: Editor, pointer: ToolPointer): boolean {
  const selection = editor.visibleSelection;
  const { x, y } = pointer;
  if (!selection || x < 0 || y < 0 || x >= selection.width || y >= selection.height) return false;
  return selection.mask[y * selection.width + x] === 1;
}

/**
 * Dragging selected pixels: lifts them on the first move (so a plain click
 * does not change anything) and moves the floating image with the pointer.
 */
export function createSelectionMover(label: string): Pick<Tool, 'begin' | 'move' | 'end' | 'cancel'> {
  let start: { x: number; y: number } | null = null;
  let origin: FloatingImage | null = null;
  return {
    begin(_editor: Editor, pointer: ToolPointer) {
      start = { x: pointer.x, y: pointer.y };
      origin = null;
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (!start) return;
      const dx = pointer.x - start.x;
      const dy = pointer.y - start.y;
      if (!origin) {
        if (dx === 0 && dy === 0) return;
        if (!editor.liftSelection(label) || !editor.floating) {
          start = null;
          return;
        }
        origin = editor.floating.image;
      }
      editor.updateFloating({ ...origin, x: origin.x + dx, y: origin.y + dy });
    },
    end(editor: Editor, pointer: ToolPointer) {
      this.move(editor, pointer);
      start = null;
      origin = null;
    },
    cancel(editor: Editor) {
      if (origin) editor.updateFloating(origin);
      start = null;
      origin = null;
    },
  };
}

/**
 * Rectangle selection. Drag to select (Shift adds, Alt subtracts), drag inside
 * the selection to move its pixels, click outside to deselect.
 */
export function createRectSelectTool(): Tool {
  const mover = createSelectionMover('Mover selección');
  let mode: 'idle' | 'select' | 'move' = 'idle';
  let startX = 0;
  let startY = 0;
  let op: SelectionOp = 'replace';

  const rect = (editor: Editor, pointer: ToolPointer) =>
    combineSelections(
      editor.selection,
      selectRect(editor.project.width, editor.project.height, startX, startY, pointer.x, pointer.y),
      op,
    );

  return {
    id: 'select',
    label: 'Selección rectangular',
    shortcut: 'M',
    begin(editor: Editor, pointer: ToolPointer) {
      op = opFor(pointer);
      if (op === 'replace' && onSelection(editor, pointer)) {
        mode = 'move';
        mover.begin(editor, pointer);
        return;
      }
      editor.dropFloating();
      mode = 'select';
      startX = pointer.x;
      startY = pointer.y;
      editor.selectionPreview = rect(editor, pointer);
      editor.emit('region');
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (mode === 'move') mover.move(editor, pointer);
      if (mode !== 'select') return;
      editor.selectionPreview = rect(editor, pointer);
      editor.emit('region');
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (mode === 'move') mover.end(editor, pointer);
      if (mode === 'select') {
        const click = pointer.x === startX && pointer.y === startY;
        // A plain click (no drag, no modifier) clears the selection.
        editor.setSelection(click && op === 'replace' ? null : rect(editor, pointer));
      }
      mode = 'idle';
    },
    cancel(editor: Editor) {
      if (mode === 'move') mover.cancel(editor);
      editor.selectionPreview = null;
      editor.emit('region');
      mode = 'idle';
    },
  };
}

/**
 * Magic wand: selects the area of similar color under the click (tolerance
 * and contiguity like the paint bucket). Shift adds, Alt subtracts; dragging
 * inside the selection moves its pixels.
 */
export function createMagicWandTool(): Tool {
  const mover = createSelectionMover('Mover selección');
  let moving = false;
  let pending: ToolPointer | null = null;
  return {
    id: 'wand',
    label: 'Varita mágica',
    shortcut: 'W',
    begin(editor: Editor, pointer: ToolPointer) {
      const op = opFor(pointer);
      moving = op === 'replace' && onSelection(editor, pointer);
      if (moving) mover.begin(editor, pointer);
      // Selecting waits for the release, so a second finger (pinch) can call it off.
      else pending = pointer;
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (moving) mover.move(editor, pointer);
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (moving) mover.end(editor, pointer);
      moving = false;
      if (pending) select(editor, pending);
      pending = null;
    },
    cancel(editor: Editor) {
      if (moving) mover.cancel(editor);
      moving = false;
      pending = null;
    },
  };

  function select(editor: Editor, pointer: ToolPointer): void {
    const op = opFor(pointer);
    editor.dropFloating();
    const { width, height } = editor.project;
    if (pointer.x < 0 || pointer.y < 0 || pointer.x >= width || pointer.y >= height) {
      if (op === 'replace') editor.setSelection(null);
      return;
    }
    const cel = editor.activeCel ?? createCel(width, height);
    const { tolerance, contiguous } = editor.options;
    const picked = selectMagicWand(cel, pointer.x, pointer.y, { tolerance, contiguous });
    editor.setSelection(combineSelections(editor.selection, picked, op));
  }
}

/**
 * Lasso. Freehand: drag around the area. Polygon: click each corner and
 * click the first corner again (or the last one twice) to close it; Esc
 * cancels. Shift adds, Alt subtracts; dragging inside the selection moves
 * its pixels.
 */
export function createLassoTool(): Tool {
  const mover = createSelectionMover('Mover selección');
  let mode: 'idle' | 'free' | 'polygon' | 'move' = 'idle';
  let points: [number, number][] = [];
  let op: SelectionOp = 'replace';

  const shape = (editor: Editor, extra?: ToolPointer) => {
    const path: [number, number][] = extra ? [...points, [extra.x, extra.y]] : points;
    return combineSelections(editor.selection, selectPolygon(editor.project.width, editor.project.height, path), op);
  };
  const preview = (editor: Editor, extra?: ToolPointer): void => {
    editor.selectionPreview = shape(editor, extra);
    editor.emit('region');
  };
  const finish = (editor: Editor): void => {
    editor.setSelection(points.length > 0 ? shape(editor) : editor.selection);
    editor.selectionPreview = null;
    editor.emit('region');
    points = [];
    mode = 'idle';
  };
  const same = (a: [number, number] | undefined, p: ToolPointer): boolean =>
    !!a && Math.abs(a[0] - p.x) <= 1 && Math.abs(a[1] - p.y) <= 1;

  return {
    id: 'lasso',
    label: 'Lazo',
    shortcut: 'Q',
    begin(editor: Editor, pointer: ToolPointer) {
      // Esc or another tool cleared the preview: the unfinished polygon is gone.
      if (mode === 'polygon' && !editor.selectionPreview) {
        points = [];
        mode = 'idle';
      }
      if (mode === 'polygon') {
        preview(editor, pointer);
        return;
      }
      op = opFor(pointer);
      if (op === 'replace' && onSelection(editor, pointer)) {
        mode = 'move';
        mover.begin(editor, pointer);
        return;
      }
      editor.dropFloating();
      points = [[pointer.x, pointer.y]];
      mode = editor.options.lassoMode === 'polygon' ? 'polygon' : 'free';
      preview(editor);
    },
    move(editor: Editor, pointer: ToolPointer) {
      if (mode === 'move') mover.move(editor, pointer);
      else if (mode === 'free') {
        const last = points[points.length - 1];
        if (last && last[0] === pointer.x && last[1] === pointer.y) return;
        points.push([pointer.x, pointer.y]);
        preview(editor);
      } else if (mode === 'polygon') preview(editor, pointer);
    },
    end(editor: Editor, pointer: ToolPointer) {
      if (mode === 'move') {
        mover.end(editor, pointer);
        mode = 'idle';
      } else if (mode === 'free') {
        this.move(editor, pointer);
        // A plain click (no drag, no modifier) clears the selection, like the rectangle.
        if (points.length === 1 && op === 'replace') points = [];
        if (points.length === 0) editor.setSelection(null);
        finish(editor);
      } else if (mode === 'polygon') {
        const closes = points.length >= 3 && (same(points[0], pointer) || same(points[points.length - 1], pointer));
        if (closes) finish(editor);
        else {
          const last = points[points.length - 1];
          if (points.length === 1 && last && last[0] === pointer.x && last[1] === pointer.y) {
            preview(editor); // the first click: wait for the next corner
          } else {
            points.push([pointer.x, pointer.y]);
            preview(editor);
          }
        }
      }
    },
    cancel(editor: Editor) {
      if (mode === 'move') mover.cancel(editor);
      editor.selectionPreview = null;
      editor.emit('region');
      points = [];
      mode = 'idle';
    },
  };
}
