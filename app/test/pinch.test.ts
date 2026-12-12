import { describe, expect, it } from 'vitest';
import { beginPinch, pinchStep } from '../src/input/pinch';

const view = { zoom: 8, x: 100, y: 100 };

describe('pellizco', () => {
  it('separar los dedos acerca alrededor del punto medio', () => {
    const state = beginPinch(
      [
        { x: 150, y: 200 },
        { x: 250, y: 200 },
      ],
      view.zoom,
    )!;
    const next = pinchStep(
      state,
      [
        { x: 100, y: 200 },
        { x: 300, y: 200 },
      ],
      view,
    )!;
    expect(next.zoom).toBe(16);
    // The image point under the midpoint (200, 200) stays there.
    expect((200 - next.x) / next.zoom).toBeCloseTo((200 - view.x) / view.zoom);
  });

  it('con un solo dedo no cambia nada (antes encogía la imagen y la sacaba de la pantalla)', () => {
    const state = beginPinch(
      [
        { x: 150, y: 200 },
        { x: 250, y: 200 },
      ],
      view.zoom,
    )!;
    expect(pinchStep(state, [{ x: 152, y: 203 }], view)).toBeNull();
    expect(beginPinch([{ x: 152, y: 203 }], view.zoom)).toBeNull();
  });

  it('al volver a empezar con otros dedos no hay salto', () => {
    // Two fingers 100 px apart, one lifts and another lands 20 px from the first.
    const state = beginPinch(
      [
        { x: 150, y: 200 },
        { x: 170, y: 200 },
      ],
      view.zoom,
    )!;
    expect(
      pinchStep(
        state,
        [
          { x: 150, y: 200 },
          { x: 170, y: 200 },
        ],
        view,
      ),
    ).toEqual(view);
  });

  it('dedos en el mismo punto no dan zoom infinito ni NaN', () => {
    const state = beginPinch(
      [
        { x: 150, y: 200 },
        { x: 150, y: 200 },
      ],
      view.zoom,
    )!;
    const next = pinchStep(
      state,
      [
        { x: 100, y: 200 },
        { x: 300, y: 200 },
      ],
      view,
    )!;
    expect(Number.isFinite(next.zoom) && Number.isFinite(next.x) && Number.isFinite(next.y)).toBe(true);
    expect(next.zoom).toBe(64);
  });
});
