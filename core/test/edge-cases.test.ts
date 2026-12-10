// Edge cases (Phase 8): extreme sizes, long histories, frames and tags at the
// borders, and damaged input. Each test names the situation it protects.
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  addFrame,
  addLayer,
  addTag,
  buildSpritesheet,
  colorRamp,
  compositeFrame,
  createCel,
  createProject,
  decodeGif,
  decodePng,
  duplicateFrame,
  encodeGif,
  encodePng,
  extractPalette,
  floodFillIndices,
  fullRange,
  gridCells,
  History,
  makeCommand,
  moveFrame,
  moveLayer,
  nextPosition,
  parseGpl,
  parseHexPalette,
  playSequence,
  plotEllipse,
  plotLine,
  plotRect,
  projectFromFiles,
  projectFromZip,
  projectToFiles,
  projectToZip,
  purePngCodec,
  readPacked,
  removeFrame,
  removeLayer,
  removeTag,
  renderFrame,
  resizeCanvas,
  scaleImage,
  setFrameDuration,
  setLayerProps,
  setPixel,
  sliceSpritesheet,
  tagsAfterInsert,
  tagsAfterRemove,
  writePacked,
  type Cel,
  type Project,
} from '../src';

const RED = { r: 255, g: 0, b: 0, a: 255 };
const RED_PACKED = 0xff0000ff;

function fillCel(cel: Cel, color: number): Cel {
  for (let i = 0; i < cel.width * cel.height; i++) writePacked(cel, i, color);
  return cel;
}

/** Project with `frames` frames, each with its index painted at (0, 0) so frames can be told apart. */
function numberedProject(frames: number, width = 4, height = 4): Project {
  const project = createProject({ name: 'n', width, height });
  for (let i = 1; i < frames; i++) addFrame(project, i).command.redo();
  project.frames.forEach((frame, i) => {
    const cel = createCel(width, height);
    writePacked(cel, 0, ((i + 1) << 8) | 0xff);
    frame.cels['l1'] = cel;
  });
  return project;
}

const marker = (project: Project, index: number): number =>
  (readPacked(project.frames[index]!.cels['l1']!, 0) >>> 8) - 1;

describe('tamaños extremos del lienzo', () => {
  it('1x1 se guarda, abre, compone y exporta', () => {
    const project = createProject({ name: 'uno', width: 1, height: 1 });
    setPixel(project.frames[0]!.cels['l1']!, 0, 0, RED);
    const back = projectFromZip(projectToZip(project, purePngCodec), purePngCodec);
    expect(readPacked(back.frames[0]!.cels['l1']!, 0)).toBe(RED_PACKED);
    expect(compositeFrame(back, 0).width).toBe(1);
    expect(renderFrame(back, 0, { scale: 16, background: null }).width).toBe(16);
    const gif = decodeGif(encodeGif([{ cel: compositeFrame(back, 0), delay: 100 }], { repeat: 0 }));
    expect(gif.frames).toHaveLength(1);
  });

  it('512x512 (el máximo) da la vuelta completa por .zip sin perder píxeles', () => {
    const project = createProject({ name: 'grande', width: 512, height: 512 });
    const cel = project.frames[0]!.cels['l1']!;
    setPixel(cel, 0, 0, RED);
    setPixel(cel, 511, 511, { r: 1, g: 2, b: 3, a: 4 });
    const back = projectFromZip(projectToZip(project, purePngCodec), purePngCodec);
    const out = back.frames[0]!.cels['l1']!;
    expect(readPacked(out, 0)).toBe(RED_PACKED);
    expect(readPacked(out, 512 * 512 - 1)).toBe(0x01020304);
  });

  it('rechaza crear lienzos de 0 o de más de 512', () => {
    expect(() => createProject({ name: 'x', width: 0, height: 4 })).toThrow(RangeError);
    expect(() => createProject({ name: 'x', width: 513, height: 4 })).toThrow(RangeError);
    expect(() => createProject({ name: 'x', width: 4.5, height: 4 })).toThrow(RangeError);
  });

  it('fps inválidos no crean un proyecto que luego no se puede guardar', () => {
    for (const fps of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createProject({ name: 'x', width: 4, height: 4, fps }), `fps ${fps}`).toThrow(RangeError);
    }
  });

  it('resizeCanvas a 1x1 y de vuelta, y escalar sin pasar de 512', () => {
    const project = numberedProject(2, 8, 8);
    resizeCanvas(project, 1, 1, { x: 0, y: 0 })?.redo();
    expect([project.width, project.height]).toEqual([1, 1]);
    expect(project.frames[0]!.cels['l1']!.width).toBe(1);
    expect(() => projectToFiles(project, purePngCodec)).not.toThrow();
    const big = createProject({ name: 'b', width: 300, height: 300 });
    expect(() => scaleImage(big, 2)?.redo()).toThrow();
    expect(big.width).toBe(300);
  });
});

describe('muchos frames y capas', () => {
  it('100 frames con tags: guardar y abrir conserva orden, duraciones y tags', () => {
    const project = numberedProject(100);
    project.frames.forEach((f, i) => (f.duration = 10 + i));
    addTag(project, { name: 'a', from: 0, to: 49, direction: 'forward' }).redo();
    addTag(project, { name: 'b', from: 50, to: 99, direction: 'pingpong' }).redo();
    const back = projectFromZip(projectToZip(project, purePngCodec), purePngCodec);
    expect(back.frames).toHaveLength(100);
    expect(back.frames.map((_, i) => marker(back, i))).toEqual([...Array(100).keys()]);
    expect(back.frames[99]!.duration).toBe(109);
    expect(back.tags).toEqual(project.tags);
  });

  it('frames con ids salteados (tras borrar) se guardan y abren', () => {
    const project = numberedProject(5);
    removeFrame(project, 1).redo();
    removeFrame(project, 2).redo();
    const ids = project.frames.map((f) => f.id);
    const back = projectFromFiles(projectToFiles(project, purePngCodec), purePngCodec);
    expect(back.frames.map((f) => f.id)).toEqual(ids);
    addFrame(back, 3).command.redo();
    expect(new Set(back.frames.map((f) => f.id)).size).toBe(back.frames.length);
  });

  it('32 capas: composición respeta orden, ocultas y opacidad 0', () => {
    const project = createProject({ name: 'c', width: 2, height: 1 });
    for (let i = 1; i < 32; i++) addLayer(project, i).command.redo();
    project.layers.forEach((layer, i) => {
      const cel = createCel(2, 1);
      writePacked(cel, 0, (((i + 1) << 24) | 0xff) >>> 0);
      project.frames[0]!.cels[layer.id] = cel;
    });
    // Top layer wins.
    expect(readPacked(compositeFrame(project, 0), 0)).toBe(((32 << 24) | 0xff) >>> 0);
    const top = project.layers[31]!.id;
    setLayerProps(project, top, { visible: false })?.redo();
    expect(readPacked(compositeFrame(project, 0), 0)).toBe(((31 << 24) | 0xff) >>> 0);
    setLayerProps(project, top, { visible: true, opacity: 0 })?.redo();
    expect(readPacked(compositeFrame(project, 0), 0)).toBe(((31 << 24) | 0xff) >>> 0);
    expect(readPacked(compositeFrame(project, 0), 1)).toBe(0);
  });

  it('no deja borrar la última capa ni el último frame', () => {
    const project = createProject({ name: 'u', width: 2, height: 2 });
    expect(() => removeLayer(project, 'l1')).toThrow();
    expect(() => removeFrame(project, 0)).toThrow();
    expect(project.layers).toHaveLength(1);
    expect(project.frames).toHaveLength(1);
  });

  it('índices fuera de rango dan RangeError y no cambian nada', () => {
    const project = numberedProject(3);
    expect(() => removeFrame(project, 3)).toThrow(RangeError);
    expect(() => removeFrame(project, -1)).toThrow(RangeError);
    expect(() => moveFrame(project, 0, 3)).toThrow(RangeError);
    expect(() => duplicateFrame(project, 7)).toThrow(RangeError);
    expect(() => setFrameDuration(project, 0, Number.NaN)).toThrow(RangeError);
    expect(() => setFrameDuration(project, 0, 0)).toThrow(RangeError);
    expect(() => moveLayer(project, 0, 5)).toThrow(RangeError);
    expect(project.frames.map((_, i) => marker(project, i))).toEqual([0, 1, 2]);
  });
});

describe('tags al insertar, borrar y mover frames', () => {
  const tag = (from: number, to: number) => ({ name: 't', from, to, direction: 'forward' as const });

  it('insertar dentro de un tag lo agranda; antes lo desplaza; después no lo toca', () => {
    expect(tagsAfterInsert([tag(2, 4)], 3)).toEqual([tag(2, 5)]);
    expect(tagsAfterInsert([tag(2, 4)], 0)).toEqual([tag(3, 5)]);
    expect(tagsAfterInsert([tag(2, 4)], 5)).toEqual([tag(2, 4)]);
  });

  it('borrar el único frame de un tag lo elimina; borrar sus bordes lo achica', () => {
    expect(tagsAfterRemove([tag(2, 2)], 2)).toEqual([]);
    expect(tagsAfterRemove([tag(2, 4)], 2)).toEqual([tag(2, 3)]);
    expect(tagsAfterRemove([tag(2, 4)], 4)).toEqual([tag(2, 3)]);
    expect(tagsAfterRemove([tag(2, 4)], 0)).toEqual([tag(1, 3)]);
  });

  it('tras cualquier serie de borrados los tags siguen dentro del proyecto', () => {
    const project = numberedProject(10);
    addTag(project, tag(0, 9)).redo();
    addTag(project, tag(7, 9)).redo();
    for (const index of [9, 8, 7, 0, 3]) removeFrame(project, index).redo();
    for (const t of project.tags) {
      expect(t.from).toBeGreaterThanOrEqual(0);
      expect(t.to).toBeLessThan(project.frames.length);
      expect(t.from).toBeLessThanOrEqual(t.to);
    }
    expect(() => projectToFiles(project, purePngCodec)).not.toThrow();
  });

  it('duplicar el último frame de un tag deja la copia dentro del tag', () => {
    const project = numberedProject(3);
    addTag(project, tag(0, 1)).redo();
    duplicateFrame(project, 1).command.redo();
    expect(project.tags[0]).toMatchObject({ from: 0, to: 2 });
  });

  it('removeTag con índice inexistente no rompe los demás', () => {
    const project = numberedProject(3);
    addTag(project, tag(0, 1)).redo();
    expect(() => removeTag(project, 5)).toThrow();
    expect(project.tags).toHaveLength(1);
  });
});

describe('historial largo', () => {
  it('500 cambios: deshacer todo vuelve exactamente al inicio y rehacer todo al final', () => {
    const project = numberedProject(2);
    const history = new History();
    const start = JSON.stringify(projectToFiles(project, purePngCodec).get('project.json'));
    const snapshot = (p: Project) =>
      p.frames.map((f) => [f.id, f.duration, f.cels['l1'] ? readPacked(f.cels['l1'], 0) : null]);
    for (let i = 0; i < 500; i++) {
      const op = i % 4;
      let command;
      if (op === 0) command = addFrame(project, i % (project.frames.length + 1)).command;
      else if (op === 1 && project.frames.length > 1) command = removeFrame(project, i % project.frames.length);
      else if (op === 2) command = setFrameDuration(project, i % project.frames.length, 20 + i);
      else command = duplicateFrame(project, i % project.frames.length).command;
      if (!command) continue;
      command.redo();
      history.push(command);
    }
    const end = snapshot(project);
    while (history.undo());
    expect(JSON.stringify(projectToFiles(project, purePngCodec).get('project.json'))).toBe(start);
    while (history.redo());
    expect(snapshot(project)).toEqual(end);
  });

  it('un cambio nuevo después de deshacer borra lo que se podía rehacer', () => {
    const history = new History();
    let value = 0;
    const set = (to: number) => {
      const from = value;
      return makeCommand(
        `=${to}`,
        () => (value = to),
        () => (value = from),
      );
    };
    for (const n of [1, 2, 3]) {
      const c = set(n);
      c.redo();
      history.push(c);
    }
    history.undo();
    history.undo();
    const c = set(9);
    c.redo();
    history.push(c);
    expect(history.canRedo).toBe(false);
    expect(history.redo()).toBeNull();
    history.undo();
    expect(value).toBe(1);
  });
});

describe('dibujo en los bordes', () => {
  it('líneas, rectángulos y elipses de un punto o invertidos no fallan', () => {
    const points: string[] = [];
    const plot = (x: number, y: number) => points.push(`${x},${y}`);
    plotLine(3, 3, 3, 3, plot);
    expect(points).toEqual(['3,3']);
    points.length = 0;
    plotRect(5, 5, 2, 2, false, plot);
    expect(points.length).toBe(12);
    points.length = 0;
    plotEllipse(4, 4, 4, 4, true, plot);
    expect(points.length).toBeGreaterThan(0);
    points.length = 0;
    plotEllipse(0, 0, 1, 0, false, plot);
    expect(points.length).toBeGreaterThan(0);
  });

  it('balde sobre un 512x512 vacío llena todo sin desbordar la pila', () => {
    const cel = createCel(512, 512);
    const filled = floodFillIndices(cel, 256, 256, { tolerance: 0, contiguous: true });
    expect(filled.length).toBe(512 * 512);
  });

  it('balde con coordenadas fuera del lienzo no hace nada', () => {
    const cel = createCel(4, 4);
    expect(floodFillIndices(cel, -1, 0, { tolerance: 0, contiguous: true })).toEqual([]);
    expect(floodFillIndices(cel, 4, 4, { tolerance: 0, contiguous: true })).toEqual([]);
  });
});

describe('reproducción', () => {
  it('secuencias de 1 y 2 frames en ping-pong no repiten ni se cuelgan', () => {
    expect(playSequence({ from: 0, to: 0, direction: 'pingpong' })).toEqual([0]);
    expect(playSequence({ from: 0, to: 1, direction: 'pingpong' })).toEqual([0, 1]);
    expect(playSequence({ from: 2, to: 4, direction: 'pingpong' })).toEqual([2, 3, 4, 3]);
    expect(nextPosition(0, 1, true)).toBe(0);
    expect(nextPosition(0, 1, false)).toBeNull();
  });

  it('fullRange de un proyecto de 1 frame', () => {
    expect(playSequence(fullRange(createProject({ name: 'x', width: 1, height: 1 })))).toEqual([0]);
  });
});

describe('paletas y colores', () => {
  it('rampas de 0 pasos y colores extremos', () => {
    expect(colorRamp('#000000FF', 0)).toEqual(['#000000FF']);
    const white = colorRamp('#FFFFFFFF', 3);
    expect(white).toHaveLength(7);
    expect(white.every((c) => /^#[0-9A-F]{8}$/.test(c))).toBe(true);
    expect(colorRamp('#FF000080', 2, true).every((c) => c.endsWith('80'))).toBe(true);
  });

  it('extractPalette de un proyecto vacío y con límite', () => {
    const project = createProject({ name: 'v', width: 4, height: 4 });
    expect(extractPalette(project)).toEqual([]);
    fillCel(project.frames[0]!.cels['l1']!, RED_PACKED);
    expect(extractPalette(project, { limit: 0 })).toEqual([]);
  });

  it('archivos de paleta con BOM, CRLF y espacios', () => {
    expect(parseHexPalette('﻿ff0000\r\n  00ff00  \r\n').colors).toEqual(['#FF0000FF', '#00FF00FF']);
    expect(parseGpl('﻿GIMP Palette\r\nName: x\r\n255 0 0\tRojo\r\n').colors).toEqual(['#FF0000FF']);
  });
});

describe('importar y exportar en los límites', () => {
  it('cuadrícula más grande que la imagen no da celdas', () => {
    expect(gridCells(8, 8, { cellWidth: 16, cellHeight: 16, margin: 0, spacing: 0 })).toEqual([]);
    expect(sliceSpritesheet(createCel(8, 8), { cellWidth: 16, cellHeight: 16, margin: 0, spacing: 0 }, false)).toEqual(
      [],
    );
  });

  it('spritesheet de un solo frame y de 100 frames en cuadrícula', () => {
    const project = numberedProject(100, 2, 2);
    const frames = [...Array(100).keys()];
    const { image, json } = buildSpritesheet(
      project,
      frames,
      { scale: 1, background: null, layout: 'grid', columns: 10, padding: 0 },
      's.png',
    );
    expect([image.width, image.height]).toEqual([20, 20]);
    expect(Object.keys(json.frames)).toHaveLength(100);
  });
});

describe('archivos dañados dan errores claros, nunca cuelgues', () => {
  const png = encodePng(fillCel(createCel(4, 4), RED_PACKED));

  it('PNG cortado antes del bloque final (IEND)', () => {
    // Without IEND every pixel is still there, so like most decoders it is accepted.
    for (let cut = 0; cut < png.length - 12; cut += 3) {
      expect(() => decodePng(png.subarray(0, cut)), `cortado en ${cut}`).toThrow();
    }
  });

  it('PNG con un byte cambiado falla por CRC o da una imagen del tamaño declarado', () => {
    for (let i = 8; i < png.length; i++) {
      const copy = png.slice();
      copy[i] = (copy[i] ?? 0) ^ 0xff;
      try {
        const cel = decodePng(copy);
        expect(cel.data.length).toBe(cel.width * cel.height * 4);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
  });

  it('una celda PNG de otro tamaño que el proyecto se rechaza al abrir', () => {
    const project = createProject({ name: 'x', width: 4, height: 4 });
    setPixel(project.frames[0]!.cels['l1']!, 0, 0, RED);
    const files = projectToFiles(project, purePngCodec);
    const path = [...files.keys()].find((k) => k.endsWith('.png'))!;
    files.set(path, encodePng(createCel(5, 4)));
    expect(() => projectFromFiles(files, purePngCodec)).toThrow(/tamaño|5x4|4x4/);
  });

  it('project.json que no es JSON, vacío o con tipos equivocados', () => {
    const base = projectToFiles(createProject({ name: 'x', width: 4, height: 4 }), purePngCodec);
    for (const text of ['', '{', 'null', '[]', '{"version": 2}', '{"version":"2"}', '"hola"']) {
      const files = new Map(base);
      files.set('project.json', new TextEncoder().encode(text));
      expect(() => projectFromFiles(files, purePngCodec), text).toThrow();
    }
  });

  it('.zip vacío, con basura, o sin project.json', () => {
    expect(() => projectFromZip(new Uint8Array(), purePngCodec)).toThrow();
    expect(() => projectFromZip(new Uint8Array([1, 2, 3, 4, 5]), purePngCodec)).toThrow();
    expect(() => projectFromZip(zipSync({ 'otro.txt': new Uint8Array([1]) }), purePngCodec)).toThrow(/project\.json/);
  });

  it('.zip con rutas peligrosas no escribe fuera ni las usa', () => {
    const files = projectToFiles(createProject({ name: 'x', width: 2, height: 2 }), purePngCodec);
    const entries: Record<string, Uint8Array> = { '../../evil.png': new Uint8Array([1]) };
    for (const [path, bytes] of files) entries[path] = bytes;
    expect(projectFromZip(zipSync(entries), purePngCodec).width).toBe(2);
  });

  it('GIF cortado o con basura', () => {
    const gif = encodeGif([{ cel: fillCel(createCel(4, 4), RED_PACKED), delay: 100 }], { repeat: 0 });
    for (let cut = 0; cut < gif.length; cut += 2) {
      try {
        decodeGif(gif.subarray(0, cut));
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
    expect(() => decodeGif(new Uint8Array([0x47, 0x49, 0x46]))).toThrow();
  });
});
