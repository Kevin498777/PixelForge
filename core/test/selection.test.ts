import { describe, expect, it } from 'vitest';
import {
  combineSelections,
  createCel,
  extractSelection,
  flipFloating,
  floatingSelection,
  floatingWrites,
  isSelectionEmpty,
  readPacked,
  rotateFloating,
  selectAll,
  selectionBounds,
  selectMagicWand,
  selectRect,
  writePacked,
  type FloatingImage,
} from '../src';

const A = 0xaa0000ff;
const B = 0x00bb00ff;
const C = 0x0000ccff;

/** Floating image from rows of colors (0 = not selected). */
function floating(rows: number[][], x = 0, y = 0): FloatingImage {
  const height = rows.length;
  const width = rows[0]!.length;
  const image = createCel(width, height);
  const mask = new Uint8Array(width * height);
  rows.forEach((row, ry) =>
    row.forEach((color, rx) => {
      if (color) {
        writePacked(image, ry * width + rx, color);
        mask[ry * width + rx] = 1;
      }
    }),
  );
  return { image, mask, x, y };
}

function rowsOf(f: FloatingImage): number[][] {
  const rows: number[][] = [];
  for (let y = 0; y < f.image.height; y++) {
    const row: number[] = [];
    for (let x = 0; x < f.image.width; x++)
      row.push(f.mask[y * f.image.width + x] ? readPacked(f.image, y * f.image.width + x) : 0);
    rows.push(row);
  }
  return rows;
}

describe('selección', () => {
  it('rectángulo en cualquier orden y recortado al lienzo', () => {
    const sel = selectRect(4, 4, 3, 5, 1, 2);
    expect(selectionBounds(sel)).toEqual({ x: 1, y: 2, width: 3, height: 2 });
  });

  it('sumar y restar', () => {
    const a = selectRect(4, 4, 0, 0, 1, 1);
    const sum = combineSelections(a, selectRect(4, 4, 2, 2, 3, 3), 'add');
    expect(selectionBounds(sum)).toEqual({ x: 0, y: 0, width: 4, height: 4 });
    expect(sum.mask.reduce((n, v) => n + v, 0)).toBe(8);
    const diff = combineSelections(sum, selectRect(4, 4, 0, 0, 3, 1), 'subtract');
    expect(selectionBounds(diff)).toEqual({ x: 2, y: 2, width: 2, height: 2 });
    expect(isSelectionEmpty(combineSelections(null, a, 'subtract'))).toBe(true);
  });

  it('varita mágica: área conectada o todos los del mismo color', () => {
    const cel = createCel(3, 1);
    writePacked(cel, 0, A);
    writePacked(cel, 2, A);
    expect(selectMagicWand(cel, 0, 0, { tolerance: 0, contiguous: true }).mask).toEqual(Uint8Array.from([1, 0, 0]));
    expect(selectMagicWand(cel, 0, 0, { tolerance: 0, contiguous: false }).mask).toEqual(Uint8Array.from([1, 0, 1]));
  });

  it('extraer copia solo lo seleccionado y escribir no borra con lo transparente', () => {
    const cel = createCel(3, 2);
    writePacked(cel, 0, A);
    writePacked(cel, 1, B);
    writePacked(cel, 4, C);
    const sel = combineSelections(selectRect(3, 2, 0, 0, 1, 0), selectRect(3, 2, 1, 1, 2, 1), 'add');
    const f = extractSelection(cel, sel)!;
    expect(f.x).toBe(0);
    expect(f.y).toBe(0);
    expect(rowsOf(f)).toEqual([
      [A, B, 0],
      [0, C, 0], // (2,1) is selected but transparent
    ]);
    expect(floatingWrites({ ...f, x: 1 }, 3, 2)).toEqual([
      [1, A],
      [2, B],
      [5, C],
    ]);
    expect(selectionBounds(floatingSelection({ ...f, x: 1 }, 3, 2))).toEqual({ x: 1, y: 0, width: 2, height: 2 });
  });

  it('nada seleccionado devuelve null', () => {
    expect(extractSelection(createCel(2, 2), selectRect(2, 2, 5, 5, 6, 6))).toBeNull();
    expect(selectionBounds(selectAll(2, 2))).toEqual({ x: 0, y: 0, width: 2, height: 2 });
  });
});

describe('transformaciones', () => {
  const f = floating([
    [A, B, C],
    [0, 0, A],
  ]);

  it('voltear horizontal y vertical', () => {
    expect(rowsOf(flipFloating(f, 'x'))).toEqual([
      [C, B, A],
      [A, 0, 0],
    ]);
    expect(rowsOf(flipFloating(f, 'y'))).toEqual([
      [0, 0, A],
      [A, B, C],
    ]);
  });

  it('rotar 90 grados en ambos sentidos', () => {
    expect(rowsOf(rotateFloating(f, 1))).toEqual([
      [0, A],
      [0, B],
      [A, C],
    ]);
    expect(rowsOf(rotateFloating(f, -1))).toEqual([
      [C, A],
      [B, 0],
      [A, 0],
    ]);
  });

  it('cuatro giros vuelven al original y el centro no se mueve', () => {
    const moved = floating([[A, B, C, A]], 10, 10);
    const once = rotateFloating(moved, 1);
    expect([once.x, once.y, once.image.width, once.image.height]).toEqual([11, 9, 1, 4]);
    const back = rotateFloating(once, -1);
    expect([back.x, back.y]).toEqual([10, 10]);
    let r = moved;
    for (let i = 0; i < 4; i++) r = rotateFloating(r, 1);
    expect(rowsOf(r)).toEqual(rowsOf(moved));
    expect([r.x, r.y]).toEqual([10, 10]);
  });
});
