import { unzipSync, zipSync, zlibSync } from 'fflate';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { decodePng, encodePng, pngChunk, projectFromZip, projectToZip, purePngCodec, type Cel } from '../src';
import { nodePngCodec } from '../src/node';
import { sampleProject } from './helpers';

function randomCel(width: number, height: number, seed: number): Cel {
  const data = new Uint8ClampedArray(width * height * 4);
  let s = seed;
  for (let i = 0; i < data.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    data[i] = s & 255;
  }
  return { width, height, data };
}

describe('códec PNG puro', () => {
  it('ida y vuelta sin pérdida, incluso con alfa parcial', () => {
    const cel = randomCel(17, 9, 42);
    expect(decodePng(encodePng(cel))).toEqual(cel);
  });

  it('pngjs lee lo que escribe el códec puro y viceversa', () => {
    const cel = randomCel(8, 5, 7);
    expect(nodePngCodec.decode(encodePng(cel))).toEqual(cel);
    expect(decodePng(nodePngCodec.encode(cel))).toEqual(cel);
  });

  it('lee PNG RGB y en escala de grises', () => {
    const png = new PNG({ width: 2, height: 1, colorType: 2 });
    png.data = Buffer.from([10, 20, 30, 255, 40, 50, 60, 255]);
    const rgb = decodePng(new Uint8Array(PNG.sync.write(png, { colorType: 2, inputColorType: 6 })));
    expect([...rgb.data]).toEqual([10, 20, 30, 255, 40, 50, 60, 255]);

    const gray = new PNG({ width: 1, height: 1, colorType: 0 });
    gray.data = Buffer.from([90, 90, 90, 255]);
    const decoded = decodePng(new Uint8Array(PNG.sync.write(gray, { colorType: 0, inputColorType: 6 })));
    expect([...decoded.data]).toEqual([90, 90, 90, 255]);
  });

  it('lee PNG con paleta de 2 bits y transparencia', () => {
    const header = new Uint8Array([0, 0, 0, 3, 0, 0, 0, 1, 2, 3, 0, 0, 0]); // 3x1, 2 bits, paleta
    const raw = new Uint8Array([0, 0b00011000]); // filtro 0; índices 0, 1, 2
    const png = new Uint8Array([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      ...pngChunk('IHDR', header),
      ...pngChunk('PLTE', new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255])),
      ...pngChunk('tRNS', new Uint8Array([255, 128])),
      ...pngChunk('IDAT', zlibSync(raw)),
      ...pngChunk('IEND', new Uint8Array(0)),
    ]);
    expect([...decodePng(png).data]).toEqual([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255]);
  });

  it('rechaza datos que no son PNG o están dañados', () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3]))).toThrow(/firma PNG/);
    const bytes = encodePng(randomCel(2, 2, 1));
    bytes[20] = (bytes[20] ?? 0) ^ 255; // dentro de IHDR
    expect(() => decodePng(bytes)).toThrow(/CRC incorrecto/);
  });
});

describe('zip', () => {
  it('ida y vuelta de un proyecto', () => {
    const project = sampleProject();
    expect(projectFromZip(projectToZip(project, purePngCodec), purePngCodec)).toEqual(project);
  });

  it('acepta un zip con el proyecto dentro de una carpeta', () => {
    const project = sampleProject();
    const flat = unzipSync(projectToZip(project, purePngCodec));
    const nested = zipSync(
      Object.fromEntries(Object.entries(flat).map(([path, bytes]) => [`MiSprite/${path}`, bytes])),
    );
    expect(projectFromZip(nested, purePngCodec)).toEqual(project);
  });

  it('rechaza archivos que no son zip o no tienen project.json', () => {
    expect(() => projectFromZip(new Uint8Array([1, 2, 3, 4]), purePngCodec)).toThrow(/no es un \.zip válido/);
    const empty = zipSync({ 'otro.txt': new Uint8Array([1]) });
    expect(() => projectFromZip(empty, purePngCodec)).toThrow(/no contiene project\.json/);
  });
});
