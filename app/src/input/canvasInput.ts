// Translates pointer and wheel events on the canvas into tool calls, pan and zoom.
// No drawing rules here: tools receive pixel coordinates only.
import type { ColorSlot, Editor, ToolId } from '../editor';
import { getTool } from '../tools';
import type { Tool, ToolPointer } from '../tools/tool';
import { keepImageVisible, screenToPixel, stepZoom, zoomAt, type Viewport } from '../viewport';
import { beginPinch, pinchStep, type PinchState } from './pinch';

/** Tools whose painting wraps around the edges in tile mode. */
const WRAPPING_TOOLS: readonly ToolId[] = ['pencil', 'eraser', 'line', 'rect', 'ellipse', 'shade'];

type Mode =
  | { kind: 'idle' }
  | { kind: 'drawing'; pointerId: number; tool: Tool; slot: ColorSlot }
  | { kind: 'panning'; pointerId: number; lastX: number; lastY: number }
  /** state is null while fewer than two fingers are down (the pinch waits for them). */
  | { kind: 'pinch'; state: PinchState | null };

export interface CanvasInputOptions {
  /** Whether the space bar is held (pan with a plain drag). */
  isSpaceHeld: () => boolean;
  /** Reports the pixel under the cursor, or null when it leaves the canvas. */
  onHover: (pixel: { x: number; y: number } | null) => void;
  /** Called before a tool starts, e.g. to stop playback so the stroke lands on the shown frame. */
  beforeDraw: () => void;
}

/** A touch gesture counts as a tap if every finger lifts within this time and moves less than TAP_SLOP. */
const TAP_MS = 300;
const TAP_SLOP = 12;

export function attachCanvasInput(canvas: HTMLCanvasElement, editor: Editor, options: CanvasInputOptions): void {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: Mode = { kind: 'idle' };
  /**
   * Current touch gesture, to tell a two- or three-finger tap (undo, redo)
   * from a pinch. Starts with the first finger and ends when all are up.
   */
  let touch: {
    start: number;
    fingers: number;
    moved: boolean;
    origins: Map<number, { x: number; y: number }>;
    viewport: typeof editor.viewport;
  } | null = null;
  const touchCount = (): number => (touch ? [...touch.origins.keys()].filter((id) => pointers.has(id)).length : 0);

  /** Pen pressure for the brush; mouse and touch report a fixed value, so they count as full. */
  const readPressure = (event: PointerEvent): void => {
    editor.pointerPressure = event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : 1;
  };

  /** Pan and zoom from gestures never leave the image off screen. */
  const setView = (view: Viewport): void => {
    const { width, height } = editor.project;
    editor.setViewport(keepImageVisible(view, width, height, canvas.clientWidth, canvas.clientHeight));
  };

  const local = (event: PointerEvent | WheelEvent): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const toolPointer = (event: PointerEvent, slot: ColorSlot): ToolPointer => {
    const p = local(event);
    let pixel = screenToPixel(editor.viewport, p.x, p.y);
    // Tile mode: painting tools wrap by themselves (so strokes cross the edges);
    // the rest act on the matching pixel of the real canvas.
    if (editor.tileMode && !WRAPPING_TOOLS.includes(editor.tool)) {
      const { width, height } = editor.project;
      pixel = { x: ((pixel.x % width) + width) % width, y: ((pixel.y % height) + height) % height };
    }
    return { ...pixel, slot, shift: event.shiftKey, alt: event.altKey };
  };

  /** The closed hand shows while the view is being dragged (styles.css). */
  const setMode = (next: Mode): void => {
    mode = next;
    canvas.classList.toggle('panning', next.kind === 'panning');
  };

  const startPinch = (): void => {
    if (mode.kind === 'drawing') mode.tool.cancel(editor);
    setMode({ kind: 'pinch', state: beginPinch([...pointers.values()], editor.viewport.zoom) });
  };

  canvas.addEventListener('pointerdown', (event) => {
    const p = local(event);
    pointers.set(event.pointerId, p);
    canvas.setPointerCapture(event.pointerId);

    if (event.pointerType === 'touch') {
      if (!touch || touchCount() === 0) {
        touch = { start: performance.now(), fingers: 0, moved: false, origins: new Map(), viewport: editor.viewport };
      }
      touch.origins.set(event.pointerId, p);
      touch.fingers = Math.max(touch.fingers, touchCount());
      if (pointers.size >= 2) {
        // A second finger turns a stroke into pinch/pan (the stroke is undone); a third keeps pinching.
        // A finger added to a pinch starts it again from the new positions (no jump).
        startPinch();
        return;
      }
    }
    if (mode.kind !== 'idle') return;

    // The right mouse button grabs the canvas; the side button of a pen keeps painting with the secondary color.
    const grabs = event.button === 1 || (event.button === 2 && event.pointerType === 'mouse');
    if (grabs || (event.button === 0 && options.isSpaceHeld())) {
      event.preventDefault();
      setMode({ kind: 'panning', pointerId: event.pointerId, lastX: p.x, lastY: p.y });
      return;
    }
    if (event.button !== 0 && event.button !== 2) return;
    const slot: ColorSlot = event.button === 2 || event.ctrlKey ? 'secondary' : 'primary';
    options.beforeDraw();
    readPressure(event);
    const tool = getTool(editor.tool);
    setMode({ kind: 'drawing', pointerId: event.pointerId, tool, slot });
    tool.begin(editor, toolPointer(event, slot));
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = local(event);
    options.onHover(screenToPixel(editor.viewport, p.x, p.y));
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, p);
    const origin = touch?.origins.get(event.pointerId);
    if (touch && origin && Math.hypot(p.x - origin.x, p.y - origin.y) > TAP_SLOP) touch.moved = true;

    if (mode.kind === 'drawing' && mode.pointerId === event.pointerId) {
      // Coalesced events keep fast strokes smooth on high-rate mice and pens.
      const events = event.getCoalescedEvents?.() ?? [event];
      for (const e of events.length > 0 ? events : [event]) {
        readPressure(e);
        mode.tool.move(editor, toolPointer(e, mode.slot));
      }
    } else if (mode.kind === 'panning' && mode.pointerId === event.pointerId) {
      const view = editor.viewport;
      setView({ ...view, x: view.x + p.x - mode.lastX, y: view.y + p.y - mode.lastY });
      mode.lastX = p.x;
      mode.lastY = p.y;
    } else if (mode.kind === 'pinch' && mode.state) {
      // With one finger left the state is null: that finger neither zooms nor paints.
      const next = pinchStep(mode.state, [...pointers.values()], editor.viewport);
      if (next) setView(next);
    }
  });

  const finish = (event: PointerEvent, cancelled: boolean): void => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (mode.kind === 'drawing' && mode.pointerId === event.pointerId) {
      if (cancelled) mode.tool.cancel(editor);
      else mode.tool.end(editor, toolPointer(event, mode.slot));
      setMode({ kind: 'idle' });
    } else if (mode.kind === 'panning' && mode.pointerId === event.pointerId) {
      setMode({ kind: 'idle' });
    } else if (mode.kind === 'pinch') {
      // A finger lifted: the others continue from where they are now. Before, the
      // remaining finger was measured against the old two-finger distance, so the
      // image shrank to the minimum zoom and flew off screen.
      if (pointers.size === 0) setMode({ kind: 'idle' });
      else startPinch();
    }
    if (touch && touchCount() === 0) {
      const gesture = touch;
      touch = null;
      const quick = performance.now() - gesture.start < TAP_MS;
      if (!cancelled && quick && !gesture.moved && gesture.fingers >= 2) {
        // Two-finger tap undoes, three-finger tap redoes. The tiny zoom of the tap is undone too.
        editor.setViewport(gesture.viewport);
        if (gesture.fingers === 2) editor.undo();
        else if (gesture.fingers === 3) editor.redo();
      }
    }
  };
  canvas.addEventListener('pointerup', (event) => finish(event, false));
  canvas.addEventListener('pointercancel', (event) => finish(event, true));
  canvas.addEventListener('pointerleave', () => options.onHover(null));

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const p = local(event);
      const direction = event.deltaY < 0 ? 1 : -1;
      setView(zoomAt(editor.viewport, stepZoom(editor.viewport.zoom, direction), p.x, p.y));
    },
    { passive: false },
  );

  // Right click moves the view, and a long press must not open the browser menu
  // or start a text selection on the canvas.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('selectstart', (event) => event.preventDefault());
  // Safari's own pinch gestures (gesturestart is not in the standard DOM types).
  canvas.addEventListener('gesturestart', (event) => event.preventDefault());
}
