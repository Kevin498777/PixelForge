import { describe, expect, it } from 'vitest';
import {
  blendOver,
  brushFromPixels,
  createPainter,
  DEFAULT_PAINT_OPTIONS,
  FONT_CHARACTERS,
  FONT_HEIGHT,
  renderText,
  stampCustomBrush,
  createCel,
  createProject,
  FORMAT_VERSION,
  getPixel,
  gradientT,
  gradientUsesSecond,
  hexToPacked,
  outlineIndices,
  parseProjectJson,
  PRESET_PALETTES,
  readPacked,
  resizeCanvas,
  scale2x,
  scaleImage,
  scaleNearest,
  selectPolygon,
  setPixel,
  shadeColor,
  transformFloating,
  writePacked,
  type BlendMode,
  type FloatingImage,
  type Gradient,
} from '../src';

const A = 0xaa0000ff;
const B = 0x00bb00ff;

function one(r: number, g: number, b: number, a = 255) {
  const cel = createCel(1, 1);
  setPixel(cel, 0, 0, { r, g, b, a });
  return cel;
}

describe('modos de fusión', () => {
  const blend = (mode: BlendMode, below: [number, number, number], above: [number, number, number]) => {
    const target = one(...below);
    blendOver(target, one(...above), 1, mode);
    return getPixel(target, 0, 0);
  };

  it('calcula cada modo sobre un fondo opaco', () => {
    const below: [number, number, number] = [200, 100, 50];
    const above: [number, number, number] = [100, 200, 255];
    expect(blend('normal', below, above)).toEqual({ r: 100, g: 200, b: 255, a: 255 });
    expect(blend('multiply', below, above)).toEqual({ r: 78, g: 78, b: 50, a: 255 });
    expect(blend('screen', below, above)).toEqual({ r: 222, g: 222, b: 255, a: 255 });
    expect(blend('lighten', below, above)).toEqual({ r: 200, g: 200, b: 255, a: 255 });
    expect(blend('darken', below, above)).toEqual({ r: 100, g: 100, b: 50, a: 255 });
    expect(blend('add', below, above)).toEqual({ r: 255, g: 255, b: 255, a: 255 });
    expect(blend('difference', below, above)).toEqual({ r: 100, g: 100, b: 205, a: 255 });
    expect(blend('overlay', below, above)).toEqual({ r: 188, g: 157, b: 100, a: 255 });
  });

  it('sobre transparente el color queda igual en cualquier modo', () => {
    const target = createCel(1, 1);
    blendOver(target, one(10, 20, 30, 128), 1, 'multiply');
    expect(getPixel(target, 0, 0)).toEqual({ r: 10, g: 20, b: 30, a: 128 });
  });
});

describe('formato versión 2', () => {
  const v1 = {
    version: 1,
    name: 'viejo',
    width: 2,
    height: 2,
    fps: 12,
    palette: [],
    layers: [{ id: 'l1', name: 'Capa 1', visible: true, opacity: 1, locked: false }],
    frames: [{ id: 0, duration: 83, cels: {} }],
    tags: [],
    metadata: {},
  };

  it('migra los proyectos de la versión 1 con modo normal', () => {
    const file = parseProjectJson(JSON.stringify(v1));
    expect(FORMAT_VERSION).toBe(2);
    expect(file.version).toBe(2);
    expect(file.layers[0]?.blendMode).toBe('normal');
  });

  it('lee el modo en la versión 2 y rechaza modos desconocidos', () => {
    const v2 = { ...v1, version: 2, layers: [{ ...v1.layers[0], blendMode: 'screen' }] };
    expect(parseProjectJson(JSON.stringify(v2)).layers[0]?.blendMode).toBe('screen');
    const bad = { ...v2, layers: [{ ...v1.layers[0], blendMode: 'brillo' }] };
    expect(() => parseProjectJson(JSON.stringify(bad))).toThrow(/modo de fusión/);
  });
});

describe('degradado', () => {
  const linear: Gradient = { kind: 'linear', x0: 0, y0: 0, x1: 10, y1: 0, dither: 'none' };

  it('lineal y radial de 0 a 1', () => {
    expect(gradientT(linear, 0, 5)).toBe(0);
    expect(gradientT(linear, 5, 3)).toBe(0.5);
    expect(gradientT(linear, 20, 0)).toBe(1);
    const radial: Gradient = { ...linear, kind: 'radial', x0: 5, y0: 5, x1: 5, y1: 9 };
    expect(gradientT(radial, 5, 7)).toBe(0.5);
  });

  it('solo usa los dos colores y la trama mezcla en el medio', () => {
    expect(gradientUsesSecond(linear, 2, 0)).toBe(false);
    expect(gradientUsesSecond(linear, 8, 0)).toBe(true);
    const bayer = { ...linear, x1: 64, dither: 'bayer4' as const };
    let second = 0;
    for (let y = 0; y < 4; y++) for (let x = 30; x < 34; x++) if (gradientUsesSecond(bayer, x, y)) second++;
    expect(second).toBeGreaterThan(4);
    expect(second).toBeLessThan(12);
  });
});

describe('sombreado sobre la paleta', () => {
  const blues = ['#10204AFF', '#2040A0FF', '#5080F0FF'].map(hexToPacked);
  const reds = ['#500000FF', '#C02020FF'].map(hexToPacked);
  const palette = [...reds, ...blues, hexToPacked('#000000FF'), hexToPacked('#FFFFFFFF')];

  it('sube y baja dentro de la rampa del mismo matiz', () => {
    expect(shadeColor(blues[1]!, palette, 1)).toBe(blues[2]);
    expect(shadeColor(blues[1]!, palette, -1)).toBe(blues[0]);
    expect(shadeColor(reds[0]!, palette, 1)).toBe(reds[1]);
  });

  it('en el extremo de la rampa usa toda la paleta y conserva el alfa', () => {
    // The lightest blue has no lighter blue: the next brighter color of the whole palette is white.
    expect(shadeColor(blues[2]!, palette, 1)).toBe(hexToPacked('#FFFFFFFF'));
    expect(shadeColor(hexToPacked('#FFFFFFFF'), palette, 1)).toBeNull();
    expect(shadeColor(hexToPacked('#2040A080'), palette, 1)).toBe(hexToPacked('#5080F080'));
  });

  it('con PICO-8 sigue la rampa púrpura, rojo, rosa y no salta a los grises', () => {
    const pico = PRESET_PALETTES.find((p) => p.name === 'PICO-8')!.colors.map(hexToPacked);
    const red = hexToPacked('#FF004DFF');
    expect(shadeColor(red, pico, 1)).toBe(hexToPacked('#FF77A8FF'));
    expect(shadeColor(red, pico, -1)).toBe(hexToPacked('#7E2553FF'));
    expect(shadeColor(hexToPacked('#1D2B53FF'), pico, 1)).toBe(hexToPacked('#29ADFFFF'));
  });

  it('no toca colores fuera de la paleta ni transparentes', () => {
    expect(shadeColor(hexToPacked('#123456FF'), palette, 1)).toBeNull();
    expect(shadeColor(0, palette, 1)).toBeNull();
  });
});

describe('contorno', () => {
  // 4x4 with a 2x2 block in the middle.
  const cel = createCel(4, 4);
  for (const [x, y] of [
    [1, 1],
    [2, 1],
    [1, 2],
    [2, 2],
  ] as const) {
    writePacked(cel, y * 4 + x, A);
  }

  it('por fuera en 4 y en 8 direcciones', () => {
    expect(outlineIndices(cel, { outside: true, diagonal: false })).toHaveLength(8);
    expect(outlineIndices(cel, { outside: true, diagonal: true })).toHaveLength(12);
  });

  it('por dentro marca el borde de la forma', () => {
    expect(outlineIndices(cel, { outside: false, diagonal: false })).toHaveLength(4);
  });

  it('limitado a una selección', () => {
    const mask = new Uint8Array(16);
    mask[1 * 4 + 1] = 1; // only the top-left pixel of the block counts as shape
    expect(outlineIndices(cel, { outside: true, diagonal: false }, mask).sort((a, b) => a - b)).toEqual([1, 4]);
  });
});

describe('lazo', () => {
  it('rellena un triángulo e incluye sus bordes', () => {
    const sel = selectPolygon(10, 10, [
      [0, 0],
      [8, 0],
      [0, 8],
    ]);
    const at = (x: number, y: number) => sel.mask[y * 10 + x];
    expect(at(0, 0)).toBe(1);
    expect(at(8, 0)).toBe(1);
    expect(at(0, 8)).toBe(1);
    expect(at(2, 2)).toBe(1);
    expect(at(6, 6)).toBe(0);
    expect(at(9, 9)).toBe(0);
  });

  it('una línea a mano alzada sin área selecciona al menos su trazo', () => {
    const sel = selectPolygon(5, 5, [
      [0, 2],
      [4, 2],
    ]);
    expect(sel.mask.reduce((n, v) => n + v, 0)).toBe(5);
  });
});

describe('escalar y rotar', () => {
  const floating = (w: number, h: number, colors: number[]): FloatingImage => {
    const image = createCel(w, h);
    colors.forEach((c, i) => writePacked(image, i, c));
    return { image, mask: new Uint8Array(w * h).fill(1), x: 10, y: 10 };
  };
  const colorsOf = (f: FloatingImage) =>
    Array.from({ length: f.image.width * f.image.height }, (_, i) => readPacked(f.image, i));

  it('vecino más cercano duplica sin crear colores', () => {
    const big = scaleNearest(floating(2, 1, [A, B]).image, 4, 2);
    expect(Array.from({ length: 8 }, (_, i) => readPacked(big, i))).toEqual([A, A, B, B, A, A, B, B]);
  });

  it('Scale2x conserva bloques de un color y redondea diagonales', () => {
    const solid = scale2x(floating(2, 2, [A, A, A, A]).image);
    expect(new Set(Array.from({ length: 16 }, (_, i) => readPacked(solid, i)))).toEqual(new Set([A]));
    const diag = scale2x(floating(2, 2, [A, 0, 0, A]).image);
    expect(diag.width).toBe(4);
  });

  it('rotar 90° con transformFloating equivale a girar la imagen', () => {
    for (const algorithm of ['nearest', 'rotsprite'] as const) {
      const f = transformFloating(floating(3, 1, [A, B, A]), { angle: 90, scaleX: 1, scaleY: 1, algorithm });
      expect([f.image.width, f.image.height]).toEqual([1, 3]);
      expect(colorsOf(f)).toEqual([A, B, A]);
      expect([f.x, f.y]).toEqual([11, 9]);
    }
  });

  it('escala 2x y gira 45° sin colores nuevos', () => {
    const f = transformFloating(floating(4, 4, Array(16).fill(A)), {
      angle: 45,
      scaleX: 2,
      scaleY: 2,
      algorithm: 'rotsprite',
    });
    expect(f.image.width).toBeGreaterThan(8);
    const used = new Set(colorsOf(f).filter((c) => c !== 0));
    expect(used).toEqual(new Set([A]));
  });

  it('escala negativa voltea', () => {
    const f = transformFloating(floating(2, 1, [A, B]), { angle: 0, scaleX: -1, scaleY: 1, algorithm: 'nearest' });
    expect(colorsOf(f)).toEqual([B, A]);
  });
});

describe('tamaño del lienzo y de la imagen', () => {
  function project() {
    const p = createProject({ name: 'p', width: 4, height: 2 });
    p.frames.push({ id: 1, duration: 100, cels: { l1: createCel(4, 2) } });
    writePacked(p.frames[0]!.cels['l1']!, 0, A); // top-left
    writePacked(p.frames[1]!.cels['l1']!, 7, B); // bottom-right
    return p;
  }

  it('crecer con ancla al centro mueve la imagen y se deshace', () => {
    const p = project();
    const original = p.frames[0]!.cels['l1'];
    const command = resizeCanvas(p, 6, 4, { x: 0.5, y: 0.5 })!;
    command.redo();
    expect([p.width, p.height]).toEqual([6, 4]);
    expect(readPacked(p.frames[0]!.cels['l1']!, 1 * 6 + 1)).toBe(A);
    expect(readPacked(p.frames[1]!.cels['l1']!, 2 * 6 + 4)).toBe(B);
    command.undo();
    expect([p.width, p.height]).toEqual([4, 2]);
    expect(p.frames[0]!.cels['l1']).toBe(original);
  });

  it('achicar con ancla abajo a la derecha recorta lo de arriba a la izquierda', () => {
    const p = project();
    resizeCanvas(p, 2, 1, { x: 1, y: 1 })!.redo();
    expect(readPacked(p.frames[1]!.cels['l1']!, 1)).toBe(B);
    expect(readPacked(p.frames[0]!.cels['l1']!, 0)).toBe(0);
    expect(() => resizeCanvas(p, 0, 1, { x: 0, y: 0 })).toThrow(RangeError);
    expect(resizeCanvas(p, 2, 1, { x: 0, y: 0 })).toBeNull();
  });

  it('escalar la imagen x2 y volver a reducir a 1/2 da lo mismo', () => {
    const p = project();
    const before = Array.from(p.frames[0]!.cels['l1']!.data);
    scaleImage(p, 2)!.redo();
    expect([p.width, p.height]).toEqual([8, 4]);
    expect(readPacked(p.frames[0]!.cels['l1']!, 8 + 1)).toBe(A);
    scaleImage(p, -2)!.redo();
    expect(Array.from(p.frames[0]!.cels['l1']!.data)).toEqual(before);
    expect(() => scaleImage(createProject({ name: 'x', width: 3, height: 3 }), -2)).toThrow(/múltiplos/);
    expect(() => scaleImage(createProject({ name: 'x', width: 300, height: 3 }), 2)).toThrow(RangeError);
  });
});

describe('fuente pixel', () => {
  const count = (b: { mask: Uint8Array }) => b.mask.reduce((n, v) => n + v, 0);

  it('mide el texto con espacio de 1 px entre letras', () => {
    const t = renderText('HI');
    expect(t.width).toBe(5 + 1 + 3);
    expect(t.height).toBe(FONT_HEIGHT);
    // H: 7 rows with 2 pixels + the bar of 3 = 17; I: 3 + 5 + 3 = 11.
    expect(count(t)).toBe(17 + 11);
  });

  it('tiene acentos, ñ, ü y signos de apertura distintos de la letra base', () => {
    for (const [accented, base] of [
      ['á', 'a'],
      ['í', 'i'],
      ['ñ', 'n'],
      ['ü', 'u'],
      ['Á', 'A'],
      ['Ñ', 'N'],
    ]) {
      expect(FONT_CHARACTERS).toContain(accented);
      expect(Array.from(renderText(accented!).mask)).not.toEqual(Array.from(renderText(base!).mask));
    }
    expect(FONT_CHARACTERS).toEqual(expect.arrayContaining(['¿', '¡', 'Ü']));
  });

  it('escala por enteros, varias líneas y caracteres desconocidos como ?', () => {
    const one = renderText('a');
    const two = renderText('a', 2);
    expect([two.width, two.height]).toEqual([one.width * 2, one.height * 2]);
    expect(count(two)).toBe(count(one) * 4);
    expect(renderText('a\nb').height).toBe(FONT_HEIGHT * 2 + 1);
    expect(Array.from(renderText('€').mask)).toEqual(Array.from(renderText('?').mask));
  });
});

describe('pinceles personalizados y mosaico', () => {
  it('crea el pincel recortado a los píxeles seleccionados y lo estampa centrado', () => {
    const cel = createCel(4, 4);
    writePacked(cel, 1 * 4 + 1, A);
    writePacked(cel, 2 * 4 + 2, A);
    const brush = brushFromPixels(cel.data, 4, 4, new Uint8Array(16).fill(1))!;
    expect([brush.width, brush.height, Array.from(brush.mask)]).toEqual([2, 2, [1, 0, 0, 1]]);
    const points: [number, number][] = [];
    stampCustomBrush(10, 10, brush, (x, y) => points.push([x, y]));
    expect(points).toEqual([
      [10, 10],
      [11, 11],
    ]);
    expect(brushFromPixels(cel.data, 4, 4, new Uint8Array(16))).toBeNull();
  });

  it('con wrap, lo que sale por un borde entra por el opuesto', () => {
    const cel = createCel(4, 4);
    const target = {
      width: 4,
      height: 4,
      original: (i: number) => readPacked(cel, i),
      write: (i: number, c: number) => writePacked(cel, i, c),
    };
    const paint = createPainter(target, A, { ...DEFAULT_PAINT_OPTIONS, wrap: true });
    paint(-1, 0);
    paint(4, 5);
    expect(readPacked(cel, 3)).toBe(A);
    expect(readPacked(cel, 1 * 4 + 0)).toBe(A);
  });
});
