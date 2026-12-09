import { describe, expect, it } from 'vitest';
import {
  createCel,
  floodFillIndices,
  hexToPacked,
  plotEllipse,
  plotLine,
  plotRect,
  readPacked,
  shiftCel,
  stampBrush,
  withBrush,
  writePacked,
  type Cel,
} from '../src';

function collect(draw: (plot: (x: number, y: number) => void) => void): string[] {
  const points: string[] = [];
  draw((x, y) => points.push(`${x},${y}`));
  return points;
}

/** Draws a cel from rows of characters: "." transparent, any other letter a color. */
function celFrom(rows: string[], colors: Record<string, string>): Cel {
  const cel = createCel(rows[0]?.length ?? 0, rows.length);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== '.') writePacked(cel, y * cel.width + x, hexToPacked(colors[ch] ?? '#000000FF'));
    }),
  );
  return cel;
}

/** Renders a set of pixel indices back into rows, for readable assertions. */
function mask(width: number, height: number, indices: number[]): string[] {
  const set = new Set(indices);
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => (set.has(y * width + x) ? '#' : '.')).join(''),
  );
}

function maskOf(width: number, height: number, draw: (plot: (x: number, y: number) => void) => void): string[] {
  const indices: number[] = [];
  draw((x, y) => indices.push(y * width + x));
  return mask(width, height, indices);
}

describe('plotLine', () => {
  it('dibuja un punto cuando inicio y fin coinciden', () => {
    expect(collect((p) => plotLine(2, 3, 2, 3, p))).toEqual(['2,3']);
  });

  it('dibuja líneas horizontales, verticales y diagonales sin huecos', () => {
    expect(collect((p) => plotLine(0, 0, 3, 0, p))).toEqual(['0,0', '1,0', '2,0', '3,0']);
    expect(collect((p) => plotLine(0, 2, 0, 0, p))).toEqual(['0,2', '0,1', '0,0']);
    expect(collect((p) => plotLine(0, 0, 2, 2, p))).toEqual(['0,0', '1,1', '2,2']);
  });

  it('cada paso avanza como mucho un píxel en cada eje', () => {
    const points = collect((p) => plotLine(-3, 7, 12, -2, p)).map((s) => s.split(',').map(Number));
    expect(points[0]).toEqual([-3, 7]);
    expect(points[points.length - 1]).toEqual([12, -2]);
    for (let i = 1; i < points.length; i++) {
      const [ax = 0, ay = 0] = points[i - 1] ?? [];
      const [bx = 0, by = 0] = points[i] ?? [];
      expect(Math.max(Math.abs(bx - ax), Math.abs(by - ay))).toBe(1);
    }
  });

  it('es simétrica: invertir los extremos da los mismos píxeles', () => {
    const forward = collect((p) => plotLine(1, 1, 9, 4, p)).sort();
    const backward = collect((p) => plotLine(9, 4, 1, 1, p)).sort();
    expect(backward).toEqual(forward);
  });
});

describe('pincel', () => {
  it('tamaño 1 es un píxel y tamaño 3 un cuadrado centrado', () => {
    expect(collect((p) => stampBrush(5, 5, 1, p))).toEqual(['5,5']);
    expect(maskOf(5, 5, (p) => stampBrush(2, 2, 3, p))).toEqual(['.....', '.###.', '.###.', '.###.', '.....']);
  });

  it('tamaño par crece hacia la derecha y hacia abajo', () => {
    expect(maskOf(4, 4, (p) => stampBrush(1, 1, 2, p))).toEqual(['....', '.##.', '.##.', '....']);
  });

  it('withBrush aplica el pincel a cada punto', () => {
    expect(maskOf(6, 3, (p) => plotLine(1, 0, 3, 0, withBrush(2, p)))).toEqual(['.####.', '.####.', '......']);
  });
});

describe('formas', () => {
  it('rectángulo de contorno y relleno, con esquinas en cualquier orden', () => {
    expect(maskOf(5, 4, (p) => plotRect(4, 3, 1, 0, false, p))).toEqual(['.####', '.#..#', '.#..#', '.####']);
    expect(maskOf(4, 3, (p) => plotRect(0, 0, 2, 1, true, p))).toEqual(['###.', '###.', '....']);
  });

  it('el contorno no repite píxeles', () => {
    const points = collect((p) => plotRect(0, 0, 3, 3, false, p));
    expect(new Set(points).size).toBe(points.length);
  });

  it('elipse de contorno 7x5', () => {
    expect(maskOf(7, 5, (p) => plotEllipse(0, 0, 6, 4, false, p))).toEqual([
      '..###..',
      '.#...#.',
      '#.....#',
      '.#...#.',
      '..###..',
    ]);
  });

  it('elipse rellena 4x4 (tamaño par) y sin píxeles repetidos', () => {
    const points = collect((p) => plotEllipse(0, 0, 3, 3, true, p));
    expect(new Set(points).size).toBe(points.length);
    expect(maskOf(4, 4, (p) => plotEllipse(0, 0, 3, 3, true, p))).toEqual(['.##.', '####', '####', '.##.']);
  });

  it('elipse de 1 píxel y elipses planas', () => {
    expect(collect((p) => plotEllipse(2, 2, 2, 2, false, p))).toEqual(['2,2']);
    expect(maskOf(5, 1, (p) => plotEllipse(0, 0, 4, 0, false, p))).toEqual(['#####']);
  });
});

describe('balde de relleno', () => {
  const colors = { r: '#FF0000FF', b: '#0000FFFF', s: '#F00000FF' };

  it('modo contiguo rellena solo el área conectada', () => {
    const cel = celFrom(['..r..', '..r..', 'rrr..', '.....'], colors);
    expect(mask(5, 4, floodFillIndices(cel, 0, 0, { tolerance: 0, contiguous: true }))).toEqual([
      '##...',
      '##...',
      '.....',
      '.....',
    ]);
  });

  it('no cruza diagonales', () => {
    const cel = celFrom(['.r', 'r.'], colors);
    expect(floodFillIndices(cel, 0, 0, { tolerance: 0, contiguous: true })).toEqual([0]);
  });

  it('modo global rellena todos los píxeles del mismo color', () => {
    const cel = celFrom(['r.r', '.b.', 'r.r'], colors);
    expect(mask(3, 3, floodFillIndices(cel, 0, 0, { tolerance: 0, contiguous: false }))).toEqual(['#.#', '...', '#.#']);
  });

  it('la tolerancia incluye colores parecidos', () => {
    const cel = celFrom(['rs'], colors); // canal rojo 255 y 240
    expect(floodFillIndices(cel, 0, 0, { tolerance: 0, contiguous: true })).toEqual([0]);
    expect(floodFillIndices(cel, 0, 0, { tolerance: 15, contiguous: true }).sort()).toEqual([0, 1]);
  });

  it('trata como iguales todos los píxeles totalmente transparentes', () => {
    const cel = createCel(2, 1);
    writePacked(cel, 1, hexToPacked('#12345600'));
    expect(floodFillIndices(cel, 0, 0, { tolerance: 0, contiguous: true }).sort()).toEqual([0, 1]);
  });

  it('fuera del lienzo no hace nada', () => {
    expect(floodFillIndices(createCel(2, 2), 5, 0, { tolerance: 0, contiguous: true })).toEqual([]);
  });

  it('aguanta un área grande sin desbordar la pila', () => {
    expect(floodFillIndices(createCel(512, 512), 0, 0, { tolerance: 0, contiguous: true })).toHaveLength(512 * 512);
  });
});

describe('shiftCel', () => {
  it('mueve el contenido y deja transparente lo descubierto', () => {
    const cel = celFrom(['r..', '.b.', '...'], { r: '#FF0000FF', b: '#0000FFFF' });
    const moved = shiftCel(cel, 1, 1);
    expect(readPacked(moved, 1 * 3 + 1)).toBe(hexToPacked('#FF0000FF'));
    expect(readPacked(moved, 2 * 3 + 2)).toBe(hexToPacked('#0000FFFF'));
    expect(readPacked(moved, 0)).toBe(0);
  });

  it('lo que sale del lienzo se pierde', () => {
    const cel = celFrom(['r.'], { r: '#FF0000FF' });
    expect(shiftCel(cel, -1, 0).data.every((v) => v === 0)).toBe(true);
    expect(shiftCel(cel, 5, 0).data.every((v) => v === 0)).toBe(true);
  });
});
