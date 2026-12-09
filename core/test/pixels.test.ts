import { describe, expect, it } from 'vitest';
import { createCel, getPixel, hexToRgba, rgbaToHex, setPixel } from '../src';

describe('colores', () => {
  it('convierte hex <-> rgba en ambos sentidos', () => {
    const color = hexToRgba('#12ab34cd');
    expect(color).toEqual({ r: 0x12, g: 0xab, b: 0x34, a: 0xcd });
    expect(rgbaToHex(color)).toBe('#12AB34CD');
  });

  it('rechaza hex sin canal alfa', () => {
    expect(() => hexToRgba('#FF0000')).toThrow(/#RRGGBBAA/);
  });
});

describe('píxeles', () => {
  it('escribe y lee un píxel', () => {
    const cel = createCel(2, 2);
    expect(setPixel(cel, 1, 0, { r: 1, g: 2, b: 3, a: 4 })).toBe(true);
    expect(getPixel(cel, 1, 0)).toEqual({ r: 1, g: 2, b: 3, a: 4 });
    expect(getPixel(cel, 0, 0)).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it('ignora coordenadas fuera del lienzo', () => {
    const cel = createCel(2, 2);
    expect(setPixel(cel, 2, 0, { r: 1, g: 1, b: 1, a: 1 })).toBe(false);
    expect(getPixel(cel, -1, 0)).toBeNull();
    expect(cel.data.every((v) => v === 0)).toBe(true);
  });
});
