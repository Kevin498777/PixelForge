import { describe, expect, it } from 'vitest';
import {
  createCel,
  createPainter,
  DEFAULT_PAINT_OPTIONS,
  ditherAllows,
  maskedColor,
  mirrorPoints,
  PixelPerfect,
  PixelRecorder,
  plotLine,
  readPacked,
  writePacked,
  type PaintOptions,
} from '../src';

const RED = 0xff0000ff;
const options = (changes: Partial<PaintOptions>): PaintOptions => ({ ...DEFAULT_PAINT_OPTIONS, ...changes });

describe('simetría', () => {
  const sym = (mode: 'x' | 'y' | 'both') => ({ mode, axisX2: 8, axisY2: 6 }); // 8x6 canvas, axes in the middle

  it('espeja izquierda-derecha, arriba-abajo y ambos', () => {
    expect(mirrorPoints(1, 2, sym('x'))).toEqual([
      [1, 2],
      [6, 2],
    ]);
    expect(mirrorPoints(1, 2, sym('y'))).toEqual([
      [1, 2],
      [1, 3],
    ]);
    expect(mirrorPoints(0, 0, sym('both'))).toHaveLength(4);
  });

  it('un eje impar cae en el centro de un píxel y no duplica ese píxel', () => {
    expect(mirrorPoints(3, 0, { mode: 'x', axisX2: 7, axisY2: 0 })).toEqual([[3, 0]]);
    expect(mirrorPoints(2, 0, { mode: 'x', axisX2: 7, axisY2: 0 })).toEqual([
      [2, 0],
      [4, 0],
    ]);
  });

  it('el pintor dibuja la línea y su espejo', () => {
    const cel = createCel(8, 6);
    const recorder = new PixelRecorder(cel);
    const plot = createPainter(
      { width: 8, height: 6, original: (i) => recorder.original(i), write: (i, c) => recorder.setIndex(i, c) },
      RED,
      options({ symmetry: sym('x') }),
    );
    plotLine(0, 0, 2, 0, plot);
    const painted = [0, 1, 2, 3, 4, 5, 6, 7].filter((x) => readPacked(cel, x) === RED);
    expect(painted).toEqual([0, 1, 2, 5, 6, 7]);
  });
});

describe('dithering', () => {
  it('el tablero pinta la mitad, alternando', () => {
    expect(ditherAllows('checker', 0.5, 0, 0)).toBe(true);
    expect(ditherAllows('checker', 0.5, 1, 0)).toBe(false);
    expect(ditherAllows('checker', 0.5, -1, 0)).toBe(false);
  });

  it('Bayer 4x4 pinta la proporción pedida y queda anclado al lienzo', () => {
    const count = (density: number): number => {
      let n = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (ditherAllows('bayer4', density, x, y)) n++;
      return n;
    };
    expect(count(0.25)).toBe(4);
    expect(count(0.5)).toBe(8);
    expect(count(1)).toBe(16);
    expect(ditherAllows('bayer4', 0.5, 5, 6)).toBe(ditherAllows('bayer4', 0.5, 1, 2));
  });
});

describe('bloqueo de alfa y solo píxeles existentes', () => {
  it('el bloqueo de alfa cambia el color pero conserva el alfa y no toca lo transparente', () => {
    expect(maskedColor(0x00ff0080, RED, options({ alphaLock: true }))).toBe(0xff000080);
    expect(maskedColor(0, RED, options({ alphaLock: true }))).toBeNull();
  });

  it('solo existentes pinta color y alfa completos donde ya hay algo', () => {
    expect(maskedColor(0x00ff0080, RED, options({ onlyExisting: true }))).toBe(RED);
    expect(maskedColor(0, RED, options({ onlyExisting: true }))).toBeNull();
  });

  it('usa el color de antes del trazo, no lo recién pintado', () => {
    const cel = createCel(2, 1);
    writePacked(cel, 0, 0x00ff00ff);
    const recorder = new PixelRecorder(cel);
    const plot = createPainter(
      { width: 2, height: 1, original: (i) => recorder.original(i), write: (i, c) => recorder.setIndex(i, c) },
      RED,
      options({ onlyExisting: true }),
    );
    plot(0, 0);
    plot(1, 0);
    expect([readPacked(cel, 0), readPacked(cel, 1)]).toEqual([RED, 0]);
  });
});

describe('pixel perfect', () => {
  it('quita la esquina de una L y deja la diagonal limpia', () => {
    const pp = new PixelPerfect();
    expect(pp.push(0, 0)).toBeNull();
    expect(pp.push(1, 0)).toBeNull();
    expect(pp.push(1, 1)).toEqual([1, 0]);
  });

  it('no quita nada en líneas rectas ni repite puntos', () => {
    const pp = new PixelPerfect();
    for (let x = 0; x < 5; x++) expect(pp.push(x, 0)).toBeNull();
    expect(pp.push(4, 0)).toBeNull();
  });

  it('PixelRecorder.restore devuelve el píxel quitado a su color original', () => {
    const cel = createCel(2, 1);
    writePacked(cel, 1, 0x123456ff);
    const recorder = new PixelRecorder(cel);
    recorder.setIndex(1, RED);
    recorder.restore(1);
    expect(readPacked(cel, 1)).toBe(0x123456ff);
    expect(recorder.commit('x')).toBeNull();
  });
});
