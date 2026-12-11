// Pure pinch math for two-finger zoom and pan, kept apart from the DOM so it can be tested.
import { clampZoom, zoomAt, type Viewport } from '../viewport';

export interface Point {
  x: number;
  y: number;
}

/** Where a pinch started from: finger distance, zoom and the last midpoint. */
export interface PinchState {
  startDistance: number;
  startZoom: number;
  lastMidX: number;
  lastMidY: number;
}

function measure(points: readonly Point[]): { distance: number; midX: number; midY: number } | null {
  const [a, b] = points;
  if (!a || !b) return null;
  return { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
}

/**
 * Starts (or restarts) a pinch from the fingers down now. Call it again whenever a
 * finger is added or lifted, so the zoom continues from the current positions.
 * Null with fewer than two fingers: then nothing zooms.
 */
export function beginPinch(points: readonly Point[], zoom: number): PinchState | null {
  const m = measure(points);
  return m ? { startDistance: m.distance, startZoom: zoom, lastMidX: m.midX, lastMidY: m.midY } : null;
}

/** New viewport for the current finger positions: zooms around their midpoint and pans with it. */
export function pinchStep(state: PinchState, points: readonly Point[], view: Viewport): Viewport | null {
  const m = measure(points);
  if (!m) return null;
  const zoomed = zoomAt(view, clampZoom(state.startZoom * (m.distance / state.startDistance)), m.midX, m.midY);
  const next = { ...zoomed, x: zoomed.x + m.midX - state.lastMidX, y: zoomed.y + m.midY - state.lastMidY };
  state.lastMidX = m.midX;
  state.lastMidY = m.midY;
  return next;
}
