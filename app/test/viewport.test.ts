import { describe, expect, it } from 'vitest';
import { fitViewport, keepImageVisible, MAX_ZOOM, screenToPixel, stepZoom, zoomAt } from '../src/viewport';

describe('viewport', () => {
  it('convierte puntos de pantalla a píxeles de la imagen', () => {
    const view = { zoom: 4, x: 10, y: 20 };
    expect(screenToPixel(view, 10, 20)).toEqual({ x: 0, y: 0 });
    expect(screenToPixel(view, 13.9, 23.9)).toEqual({ x: 0, y: 0 });
    expect(screenToPixel(view, 14, 24)).toEqual({ x: 1, y: 1 });
    expect(screenToPixel(view, 9, 20)).toEqual({ x: -1, y: 0 });
  });

  it('zoomAt mantiene fijo el punto bajo el cursor', () => {
    const view = { zoom: 2, x: 30, y: 40 };
    const next = zoomAt(view, 8, 50, 60);
    expect(next.zoom).toBe(8);
    // The image point under (50, 60) was (10, 10); it must still be there.
    expect((50 - next.x) / next.zoom).toBeCloseTo((50 - view.x) / view.zoom);
    expect((60 - next.y) / next.zoom).toBeCloseTo((60 - view.y) / view.zoom);
  });

  it('zoomAt no pasa del máximo', () => {
    expect(zoomAt({ zoom: 64, x: 0, y: 0 }, 500, 0, 0).zoom).toBe(MAX_ZOOM);
  });

  it('stepZoom recorre los niveles', () => {
    expect(stepZoom(4, 1)).toBe(6);
    expect(stepZoom(4, -1)).toBe(3);
    expect(stepZoom(5, 1)).toBe(6);
    expect(stepZoom(64, 1)).toBe(64);
    expect(stepZoom(0.25, -1)).toBe(0.25);
  });

  it('fitViewport centra la imagen con el mayor zoom que cabe', () => {
    expect(fitViewport(32, 32, 800, 600)).toEqual({ zoom: 16, x: 144, y: 44 });
    expect(fitViewport(512, 512, 300, 300).zoom).toBe(0.5);
  });

  it('keepImageVisible deja siempre una parte de la imagen en pantalla', () => {
    // 32x32 at 2x = 64 px on a 400x600 area.
    expect(keepImageVisible({ zoom: 2, x: -5000, y: 9000 }, 32, 32, 400, 600)).toEqual({ zoom: 2, x: -16, y: 552 });
    expect(keepImageVisible({ zoom: 2, x: 5000, y: -9000 }, 32, 32, 400, 600)).toEqual({ zoom: 2, x: 352, y: -16 });
    // Inside the area nothing moves.
    expect(keepImageVisible({ zoom: 8, x: 10, y: 20 }, 32, 32, 400, 600)).toEqual({ zoom: 8, x: 10, y: 20 });
    // A tiny image (smaller than the margin) stays fully inside.
    expect(keepImageVisible({ zoom: 0.25, x: -100, y: -100 }, 16, 16, 400, 600)).toEqual({ zoom: 0.25, x: 0, y: 0 });
  });
});
