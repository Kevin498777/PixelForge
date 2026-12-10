import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildSpritesheet,
  compositeFrame,
  createCel,
  createProject,
  decodeGif,
  decodePng,
  encodeGif,
  exportFramePng,
  exportPngSequence,
  gridCells,
  importAsLayer,
  layoutSheet,
  projectFromFrames,
  readPacked,
  scaleCel,
  sequenceFileNames,
  sliceSpritesheet,
  writePacked,
  type Project,
  type SheetLayout,
} from '../src';

const RED = 0xff0000ff;
const GREEN = 0x00ff00ff;
const HALF = 0x0000ff80;

/** 4x3 project, 3 frames with different pixels, a tag over frames 1-2. */
function animated(): Project {
  const p = createProject({ name: 'Héroe', width: 4, height: 3 });
  p.frames = [0, 1, 2].map((id) => {
    const cel = createCel(4, 3);
    writePacked(cel, id, RED);
    writePacked(cel, 11 - id, GREEN);
    writePacked(cel, 5, HALF);
    return { id, duration: 100 + id * 50, cels: { l1: cel } };
  });
  p.tags = [{ name: 'correr rápido', from: 1, to: 2, direction: 'pingpong' }];
  return p;
}

const pixels = (cel: { width: number; height: number; data: Uint8ClampedArray }) => Array.from(cel.data);

describe('exportar PNG', () => {
  it('escala por enteros y pone fondo', () => {
    const p = animated();
    const png = decodePng(exportFramePng(p, 0, { scale: 3, background: null }));
    expect([png.width, png.height]).toEqual([12, 9]);
    expect(readPacked(png, 0)).toBe(RED);
    expect(readPacked(png, 2)).toBe(RED);
    const white = decodePng(exportFramePng(p, 0, { scale: 1, background: 0xffffffff }));
    expect(readPacked(white, 1)).toBe(0xffffffff);
    expect(() => exportFramePng(p, 0, { scale: 17, background: null })).toThrow(RangeError);
  });
});

describe('spritesheet', () => {
  it('ubica las celdas en horizontal, vertical y cuadrícula con separación', () => {
    expect(layoutSheet(3, 4, 3, { layout: 'horizontal', columns: 0, padding: 1 })).toMatchObject({
      width: 14,
      height: 3,
    });
    expect(layoutSheet(3, 4, 3, { layout: 'vertical', columns: 0, padding: 0 })).toMatchObject({ width: 4, height: 9 });
    const grid = layoutSheet(5, 4, 3, { layout: 'grid', columns: 2, padding: 2 });
    expect([grid.width, grid.height]).toEqual([10, 13]);
    expect(grid.positions[3]).toEqual({ x: 6, y: 5 });
  });

  for (const [layout, padding] of [
    ['horizontal', 0],
    ['vertical', 2],
    ['grid', 1],
  ] as [SheetLayout, number][]) {
    it(`exportar e importar (${layout}, separación ${padding}) devuelve los mismos píxeles`, () => {
      const p = animated();
      const { image, json } = buildSpritesheet(
        p,
        [0, 1, 2],
        { layout, columns: 2, padding, scale: 1, background: null },
        'heroe.png',
      );
      const back = sliceSpritesheet(
        decodePng(encodePngRoundTrip(image)),
        { cellWidth: 4, cellHeight: 3, margin: 0, spacing: padding },
        true,
      );
      expect(back).toHaveLength(3);
      back.forEach((cel, i) => expect(pixels(cel)).toEqual(pixels(compositeFrame(p, i))));
      expect(json.meta.size).toEqual({ w: image.width, h: image.height });
      expect(json.frames.map((f) => f.duration)).toEqual([100, 150, 200]);
    });
  }

  it('el JSON sigue el formato de Aseprite, con tags y capas', () => {
    const p = animated();
    const { json } = buildSpritesheet(
      p,
      [0, 1, 2],
      { layout: 'horizontal', columns: 1, padding: 0, scale: 2, background: null },
      'x.png',
    );
    expect(json.frames[1]?.frame).toEqual({ x: 8, y: 0, w: 8, h: 6 });
    expect(json.meta.frameTags).toEqual([{ name: 'correr rápido', from: 1, to: 2, direction: 'pingpong' }]);
    expect(json.meta).toMatchObject({ app: 'PixelForge', format: 'RGBA8888', image: 'x.png', scale: '2' });
    expect(json.meta.layers[0]).toEqual({ name: 'Capa 1', opacity: 255, blendMode: 'normal' });
    // Exporting only the tag renumbers it from 0.
    const onlyTag = buildSpritesheet(
      p,
      [1, 2],
      { layout: 'horizontal', columns: 1, padding: 0, scale: 1, background: null },
      'x.png',
    );
    expect(onlyTag.json.meta.frameTags[0]).toMatchObject({ from: 0, to: 1 });
  });

  it('salta celdas vacías y respeta el margen', () => {
    const sheet = createCel(10, 4);
    writePacked(sheet, 1 * 10 + 1, RED); // cell 0 (margin 1, cells 4x2, spacing 0)
    expect(gridCells(10, 4, { cellWidth: 4, cellHeight: 2, margin: 1, spacing: 0 })).toEqual([
      { x: 1, y: 1 },
      { x: 5, y: 1 },
    ]);
    expect(sliceSpritesheet(sheet, { cellWidth: 4, cellHeight: 2, margin: 1, spacing: 0 }, true)).toHaveLength(1);
  });
});

/** PNG encode + decode, like a real file on disk. */
function encodePngRoundTrip(cel: ReturnType<typeof createCel>): Uint8Array {
  return exportFramePng(projectFromFrames('x', [{ cel }]), 0, { scale: 1, background: null });
}

describe('secuencia de PNG', () => {
  it('nombra por tag y numera el resto', () => {
    const p = animated();
    expect(sequenceFileNames(p, [0, 1, 2, 1])).toEqual([
      'frame_000.png',
      'correr_rapido_00.png',
      'correr_rapido_01.png',
      'correr_rapido_00_2.png',
    ]);
    const files = unzipSync(exportPngSequence(p, [0, 1, 2], { scale: 2, background: null }));
    expect(Object.keys(files).sort()).toEqual(['correr_rapido_00.png', 'correr_rapido_01.png', 'frame_000.png']);
    expect(decodePng(files['frame_000.png']!).width).toBe(8);
  });
});

describe('GIF', () => {
  it('exportar y leer devuelve los mismos colores, transparencia y duraciones', () => {
    const p = animated();
    const frames = [0, 1, 2].map((i) => ({ cel: scaleCel(compositeFrame(p, i), 2), delay: p.frames[i]!.duration }));
    const gif = decodeGif(encodeGif(frames, { repeat: 0 }));
    expect([gif.width, gif.height, gif.frames.length]).toEqual([8, 6, 3]);
    gif.frames.forEach((f, i) => {
      const source = frames[i]!.cel;
      for (let k = 0; k < 48; k++) {
        const expected = readPacked(source, k);
        // Semi-transparent blue (alpha 128) becomes opaque blue: GIF has 1-bit alpha.
        const want = expected === HALF ? 0x0000ffff : expected;
        expect(readPacked(f.cel, k)).toBe(want);
      }
    });
    expect(gif.frames.map((f) => f.delay)).toEqual([100, 150, 200]);
  });

  it('con más de 255 colores reduce la paleta sin fallar', () => {
    const cel = createCel(32, 32);
    for (let i = 0; i < 1024; i++) writePacked(cel, i, ((i * 2654435761) | 255) >>> 0);
    const gif = decodeGif(encodeGif([{ cel, delay: 100 }], { repeat: -1 }));
    expect(gif.frames).toHaveLength(1);
    expect(gif.frames[0]!.cel.data[3]).toBe(255);
  });

  it('rechaza archivos que no son GIF o están cortados', () => {
    expect(() => decodeGif(new TextEncoder().encode('hola'))).toThrow(/GIF inválido/);
    const ok = encodeGif([{ cel: createCel(2, 2), delay: 100 }], { repeat: 0 });
    expect(() => decodeGif(ok.slice(0, 20))).toThrow(/GIF inválido/);
  });
});

describe('importar', () => {
  it('proyecto desde frames y como capa (recortada al lienzo, se deshace)', () => {
    const big = createCel(6, 6);
    writePacked(big, 0, RED);
    const p = projectFromFrames('nuevo', [
      { cel: createCel(4, 4), duration: 80 },
      { cel: big.width === 6 ? createCel(4, 4) : big },
    ]);
    expect([p.width, p.frames.length, p.frames[0]!.duration]).toEqual([4, 2, 80]);
    const { command, layerId, cropped } = importAsLayer(p, big, 1, 1, 'Importada');
    command.redo();
    expect(cropped).toBe(true);
    expect(p.layers.map((l) => l.id)).toContain(layerId);
    expect(p.frames[1]!.cels[layerId]!.width).toBe(4);
    expect(readPacked(p.frames[1]!.cels[layerId]!, 0)).toBe(RED);
    command.undo();
    expect(p.layers.map((l) => l.id)).not.toContain(layerId);
  });
});

describe('códec PNG con caché', () => {
  it('codifica de nuevo solo las celdas que cambiaron', async () => {
    const { createCachingPngCodec, encodePng: encode } = await import('../src');
    let calls = 0;
    const codec = createCachingPngCodec({
      encode: (cel) => {
        calls++;
        return encode(cel);
      },
      decode: decodePng,
    });
    const cel = createCel(4, 4);
    const first = codec.encode(cel);
    expect(codec.encode(cel)).toBe(first);
    expect(calls).toBe(1);
    writePacked(cel, 5, RED);
    const second = codec.encode(cel);
    expect(calls).toBe(2);
    expect(readPacked(decodePng(second), 5)).toBe(RED);
  });
});
