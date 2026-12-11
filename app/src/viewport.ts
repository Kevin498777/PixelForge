// Pure viewport math: where the image sits on screen and how screen points map to pixels.

export interface Viewport {
  /** Screen pixels (CSS px) per image pixel. */
  zoom: number;
  /** Screen position (CSS px, relative to the canvas) of the image's top-left corner. */
  x: number;
  y: number;
}

export const ZOOM_LEVELS = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64] as const;
export const MIN_ZOOM = ZOOM_LEVELS[0];
export const MAX_ZOOM = ZOOM_LEVELS[13];
/** The pixel grid is drawn from this zoom on; below it the lines would cover the art. */
export const GRID_MIN_ZOOM = 8;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Image pixel under a screen point. May be outside the image. */
export function screenToPixel(view: Viewport, sx: number, sy: number): { x: number; y: number } {
  return { x: Math.floor((sx - view.x) / view.zoom), y: Math.floor((sy - view.y) / view.zoom) };
}

/** Changes the zoom keeping the image point under (sx, sy) in the same place. */
export function zoomAt(view: Viewport, zoom: number, sx: number, sy: number): Viewport {
  const next = clampZoom(zoom);
  const ratio = next / view.zoom;
  return { zoom: next, x: sx - (sx - view.x) * ratio, y: sy - (sy - view.y) * ratio };
}

/** Next zoom level up (direction 1) or down (-1) from the current zoom. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_LEVELS.find((level) => level > zoom + 1e-9) ?? MAX_ZOOM;
  return [...ZOOM_LEVELS].reverse().find((level) => level < zoom - 1e-9) ?? MIN_ZOOM;
}

/** Largest zoom level at which the image fits in 90% of the area, centered. */
export function fitViewport(imageWidth: number, imageHeight: number, areaWidth: number, areaHeight: number): Viewport {
  const fits = (level: number): boolean =>
    imageWidth * level <= areaWidth * 0.9 && imageHeight * level <= areaHeight * 0.9;
  const zoom = [...ZOOM_LEVELS].reverse().find(fits) ?? MIN_ZOOM;
  return {
    zoom,
    x: Math.round((areaWidth - imageWidth * zoom) / 2),
    y: Math.round((areaHeight - imageHeight * zoom) / 2),
  };
}

/** At least this many screen pixels of the image stay on screen after a pan or zoom. */
export const VISIBLE_MARGIN = 48;

/**
 * Moves the image back so a part of it always stays in the area: a gesture can
 * never leave the drawing off screen with no way to find it again.
 */
export function keepImageVisible(
  view: Viewport,
  imageWidth: number,
  imageHeight: number,
  areaWidth: number,
  areaHeight: number,
): Viewport {
  const clampAxis = (pos: number, size: number, area: number): number => {
    // A small image can only show what it has.
    const margin = Math.min(VISIBLE_MARGIN, size, area);
    return Math.min(area - margin, Math.max(margin - size, pos));
  };
  return {
    zoom: view.zoom,
    x: clampAxis(view.x, imageWidth * view.zoom, areaWidth),
    y: clampAxis(view.y, imageHeight * view.zoom, areaHeight),
  };
}
