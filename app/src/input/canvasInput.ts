// Translates pointer and wheel events on the canvas into tool calls, pan and zoom.
// No drawing rules here: tools receive pixel coordinates only.
import type { ColorSlot, Editor, ToolId } from '../editor';
import { getTool } from '../tools';
import type { Tool, ToolPointer } from '../tools/tool';
import { clampZoom, screenToPixel, stepZoom, zoomAt } from '../viewport';

/** Tools whose painting wraps around the edges in tile mode. */
const WRAPPING_TOOLS: readonly ToolId[] = ['pencil', 'eraser', 'line', 'rect', 'ellipse', 'shade'];

type Mode =
  | { kind: 'idle' }
  | { kind: 'drawing'; pointerId: number; tool: Tool; slot: ColorSlot }
  | { kind: 'panning'; pointerId: number; lastX: number; lastY: number }
  | { kind: 'pinch'; startDistance: number; startZoom: number; lastMidX: number; lastMidY: number };

export interface CanvasInputOptions {
  /** Whether the space bar is held (pan with a plain drag). */
  isSpaceHeld: () => boolean;
  /** Reports the pixel under the cursor, or null when it leaves the canvas. */
  onHover: (pixel: { x: number; y: number } | null) => void;
  /** Called before a tool starts, e.g. to stop playback so the stroke lands on the shown frame. */
  beforeDraw: () => void;
}

export function attachCanvasInput(canvas: HTMLCanvasElement, editor: Editor, options: CanvasInputOptions): void {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: Mode = { kind: 'idle' };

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

  const pinchState = (): { distance: number; midX: number; midY: number } => {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return { distance: 1, midX: 0, midY: 0 };
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  };

  const startPinch = (): void => {
    if (mode.kind === 'drawing') mode.tool.cancel(editor);
    const s = pinchState();
    mode = {
      kind: 'pinch',
      startDistance: s.distance,
      startZoom: editor.viewport.zoom,
      lastMidX: s.midX,
      lastMidY: s.midY,
    };
  };

  canvas.addEventListener('pointerdown', (event) => {
    const p = local(event);
    pointers.set(event.pointerId, p);
    canvas.setPointerCapture(event.pointerId);

    if (pointers.size === 2 && event.pointerType === 'touch') {
      startPinch();
      return;
    }
    if (mode.kind !== 'idle') return;

    if (event.button === 1 || (event.button === 0 && options.isSpaceHeld())) {
      event.preventDefault();
      mode = { kind: 'panning', pointerId: event.pointerId, lastX: p.x, lastY: p.y };
      return;
    }
    if (event.button !== 0 && event.button !== 2) return;
    const slot: ColorSlot = event.button === 2 ? 'secondary' : 'primary';
    options.beforeDraw();
    const tool = getTool(editor.tool);
    mode = { kind: 'drawing', pointerId: event.pointerId, tool, slot };
    tool.begin(editor, toolPointer(event, slot));
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = local(event);
    options.onHover(screenToPixel(editor.viewport, p.x, p.y));
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, p);

    if (mode.kind === 'drawing' && mode.pointerId === event.pointerId) {
      // Coalesced events keep fast strokes smooth on high-rate mice and pens.
      const events = event.getCoalescedEvents?.() ?? [event];
      for (const e of events.length > 0 ? events : [event]) mode.tool.move(editor, toolPointer(e, mode.slot));
    } else if (mode.kind === 'panning' && mode.pointerId === event.pointerId) {
      const view = editor.viewport;
      editor.setViewport({ ...view, x: view.x + p.x - mode.lastX, y: view.y + p.y - mode.lastY });
      mode.lastX = p.x;
      mode.lastY = p.y;
    } else if (mode.kind === 'pinch') {
      const s = pinchState();
      const zoomed = zoomAt(
        editor.viewport,
        clampZoom(mode.startZoom * (s.distance / mode.startDistance)),
        s.midX,
        s.midY,
      );
      editor.setViewport({ ...zoomed, x: zoomed.x + s.midX - mode.lastMidX, y: zoomed.y + s.midY - mode.lastMidY });
      mode.lastMidX = s.midX;
      mode.lastMidY = s.midY;
    }
  });

  const finish = (event: PointerEvent, cancelled: boolean): void => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (mode.kind === 'drawing' && mode.pointerId === event.pointerId) {
      if (cancelled) mode.tool.cancel(editor);
      else mode.tool.end(editor, toolPointer(event, mode.slot));
      mode = { kind: 'idle' };
    } else if (mode.kind === 'panning' && mode.pointerId === event.pointerId) {
      mode = { kind: 'idle' };
    } else if (mode.kind === 'pinch' && pointers.size === 0) {
      mode = { kind: 'idle' };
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
      editor.setViewport(zoomAt(editor.viewport, stepZoom(editor.viewport.zoom, direction), p.x, p.y));
    },
    { passive: false },
  );

  // Right click paints with the secondary color, so no context menu on the canvas.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}
