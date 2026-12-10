import { describe, expect, it } from 'vitest';
import {
  colorRamp,
  createProject,
  extractPalette,
  hexToPacked,
  parseGpl,
  parseHexPalette,
  PaletteFormatError,
  PRESET_PALETTES,
  readPacked,
  replaceColor,
  setPalette,
  toGpl,
  toHexPalette,
  unpackRgba,
  writePacked,
  createCel,
} from '../src';

describe('paletas predefinidas', () => {
  it('tienen la cantidad correcta de colores y formato válido', () => {
    expect(PRESET_PALETTES.map((p) => [p.name, p.colors.length])).toEqual([
      ['PICO-8', 16],
      ['Sweetie 16', 16],
      ['Endesga 32', 32],
      ['ARNE 16', 16],
    ]);
    for (const p of PRESET_PALETTES) for (const c of p.colors) expect(c).toMatch(/^#[0-9A-F]{6}FF$/);
    expect(PRESET_PALETTES[0]!.colors[8]).toBe('#FF004DFF');
  });
});

describe('archivos de paleta', () => {
  it('.gpl ida y vuelta', () => {
    const palette = { name: 'Prueba', colors: ['#FF0000FF', '#0A0B0CFF'] };
    const text = toGpl(palette);
    expect(text.startsWith('GIMP Palette\nName: Prueba\n')).toBe(true);
    expect(parseGpl(text)).toEqual(palette);
  });

  it('.gpl de GIMP con comentarios, columnas y nombres de color', () => {
    const text =
      'GIMP Palette\r\nName: Mi paleta\r\nColumns: 4\r\n# comentario\r\n255 128   0\tNaranja\r\n  0   0   0\r\n';
    expect(parseGpl(text)).toEqual({ name: 'Mi paleta', colors: ['#FF8000FF', '#000000FF'] });
  });

  it('.gpl inválido da un error claro', () => {
    expect(() => parseGpl('hola')).toThrow(PaletteFormatError);
    expect(() => parseGpl('GIMP Palette\n300 0 0\n')).toThrow(/Línea 2/);
    expect(() => parseGpl('GIMP Palette\nName: x\n')).toThrow(/no tiene colores/);
  });

  it('.hex de Lospec ida y vuelta, con y sin #, y alfa opcional', () => {
    expect(parseHexPalette('ff004d\r\n#29ADFF\n\n11223380\n', 'L')).toEqual({
      name: 'L',
      colors: ['#FF004DFF', '#29ADFFFF', '#11223380'],
    });
    expect(toHexPalette({ name: 'x', colors: ['#FF004DFF', '#11223380'] })).toBe('ff004d\n11223380\n');
    expect(() => parseHexPalette('zzzzzz')).toThrow(/Línea 1/);
  });
});

describe('extraer paleta', () => {
  it('colores distintos no transparentes, los más usados primero', () => {
    const project = createProject({ name: 'p', width: 3, height: 1 });
    project.layers.push({ id: 'l2', name: 'b', visible: true, opacity: 1, locked: false, blendMode: 'normal' });
    const cel = project.frames[0]!.cels['l1']!;
    writePacked(cel, 0, hexToPacked('#112233FF'));
    writePacked(cel, 1, hexToPacked('#445566FF'));
    const top = createCel(3, 1);
    writePacked(top, 2, hexToPacked('#445566FF'));
    project.frames[0]!.cels['l2'] = top;
    expect(extractPalette(project)).toEqual(['#445566FF', '#112233FF']);
    expect(extractPalette(project, { layerId: 'l2' })).toEqual(['#445566FF']);
    expect(extractPalette(project, { limit: 1 })).toHaveLength(1);
  });
});

describe('reemplazo de color y paleta del proyecto', () => {
  it('reemplaza en todos los frames y capas, y se deshace', () => {
    const project = createProject({ name: 'p', width: 2, height: 1 });
    project.frames.push({ id: 1, duration: 100, cels: { l1: createCel(2, 1) } });
    const from = hexToPacked('#FF0000FF');
    const to = hexToPacked('#00FF00FF');
    writePacked(project.frames[0]!.cels['l1']!, 0, from);
    writePacked(project.frames[1]!.cels['l1']!, 1, from);
    const command = replaceColor(project, from, to)!;
    expect(readPacked(project.frames[0]!.cels['l1']!, 0)).toBe(to);
    expect(readPacked(project.frames[1]!.cels['l1']!, 1)).toBe(to);
    command.undo();
    expect(readPacked(project.frames[1]!.cels['l1']!, 1)).toBe(from);
    expect(replaceColor(project, to, from)).toBeNull();
    expect(replaceColor(project, from, to, 'otra')).toBeNull();
  });

  it('setPalette con deshacer', () => {
    const project = createProject({ name: 'p', width: 1, height: 1 });
    const command = setPalette(project, ['#ff0000ff'])!;
    command.redo();
    expect(project.palette).toEqual(['#FF0000FF']);
    command.undo();
    expect(project.palette).toEqual([]);
    expect(setPalette(project, [])).toBeNull();
  });
});

describe('rampas', () => {
  const brightness = (hex: string): number => {
    const { r, g, b } = unpackRgba(hexToPacked(hex));
    return r * 0.299 + g * 0.587 + b * 0.114;
  };

  it('va de oscuro a claro con el color original en el medio', () => {
    for (const hueShift of [false, true]) {
      const ramp = colorRamp('#3B5DC9FF', 3, hueShift);
      expect(ramp).toHaveLength(7);
      expect(ramp[3]).toBe('#3B5DC9FF');
      for (let i = 1; i < ramp.length; i++) expect(brightness(ramp[i]!)).toBeGreaterThan(brightness(ramp[i - 1]!));
    }
  });

  it('conserva el alfa', () => {
    expect(colorRamp('#80808080', 1).every((c) => c.endsWith('80'))).toBe(true);
  });
});
