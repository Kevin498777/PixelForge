// Lossless PNG codec in plain TypeScript (zlib from fflate). Works the same in
// the browser and in Node. The browser's own canvas encoder is not used because
// it premultiplies alpha and changes the RGB of semi-transparent pixels.
import { unzlibSync, zlibSync } from 'fflate';
import type { Cel } from './model';
import type { PngCodec } from './serialize';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** Largest image accepted when decoding (pixels), to avoid huge allocations from hostile files. */
export const MAX_PNG_PIXELS = 4096 * 4096;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 255] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writeU32(out: Uint8Array, offset: number, value: number): void {
  out[offset] = (value >>> 24) & 255;
  out[offset + 1] = (value >>> 16) & 255;
  out[offset + 2] = (value >>> 8) & 255;
  out[offset + 3] = value & 255;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

/** Builds one PNG chunk: length, type, data and CRC. */
export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeU32(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  writeU32(out, 8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Encodes a cel as an 8-bit RGBA PNG. */
export function encodePng(cel: Cel): Uint8Array {
  const { width, height, data } = cel;
  const header = new Uint8Array(13);
  writeU32(header, 0, width);
  writeU32(header, 4, height);
  header[8] = 8; // bit depth
  header[9] = 6; // color type RGBA
  // compression, filter and interlace stay 0

  // Filter type 1 (Sub) on every row: cheap and compresses flat pixel art well.
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 1;
    for (let i = 0; i < stride; i++) {
      const value = data[y * stride + i] ?? 0;
      const left = i >= 4 ? (data[y * stride + i - 4] ?? 0) : 0;
      raw[row + 1 + i] = (value - left) & 255;
    }
  }
  return concat([
    Uint8Array.from(SIGNATURE),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlibSync(raw, { level: 9 })),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

interface Header {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  interlace: number;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const VALID_DEPTHS: Record<number, number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Reverses the per-row filters in place and returns the unfiltered rows without filter bytes. */
function unfilter(raw: Uint8Array, height: number, stride: number, bpp: number): Uint8Array {
  if (raw.length < height * (stride + 1)) throw new Error('datos de imagen incompletos');
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i] ?? 0;
      const a = i >= bpp ? (out[dst + i - bpp] ?? 0) : 0;
      const b = y > 0 ? (out[dst - stride + i] ?? 0) : 0;
      const c = y > 0 && i >= bpp ? (out[dst - stride + i - bpp] ?? 0) : 0;
      let value: number;
      switch (filter) {
        case 0:
          value = x;
          break;
        case 1:
          value = x + a;
          break;
        case 2:
          value = x + b;
          break;
        case 3:
          value = x + ((a + b) >> 1);
          break;
        case 4:
          value = x + paeth(a, b, c);
          break;
        default:
          throw new Error(`filtro de fila desconocido ${String(filter)}`);
      }
      out[dst + i] = value & 255;
    }
  }
  return out;
}

/** Reads sample number `index` of a row (bit depths 1, 2, 4, 8 or 16) scaled to 0-255. */
function sample(row: Uint8Array, offset: number, index: number, depth: number): number {
  if (depth === 8) return row[offset + index] ?? 0;
  if (depth === 16) return row[offset + index * 2] ?? 0; // high byte
  const perByte = 8 / depth;
  const byte = row[offset + Math.floor(index / perByte)] ?? 0;
  const shift = 8 - depth * ((index % perByte) + 1);
  return (byte >> shift) & ((1 << depth) - 1);
}

/** Decodes any non-interlaced PNG into 8-bit RGBA. Throws with a clear reason if it cannot. */
export function decodePng(bytes: Uint8Array): Cel {
  if (bytes.length < 8 || SIGNATURE.some((v, i) => bytes[i] !== v)) throw new Error('falta la firma PNG');
  let header: Header | null = null;
  let palette: Uint8Array | null = null;
  let transparency: Uint8Array | null = null;
  const idat: Uint8Array[] = [];

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const end = offset + 8 + length;
    if (end + 4 > bytes.length) throw new Error(`el bloque ${type} está cortado`);
    if (crc32(bytes, offset + 4, end) !== readU32(bytes, end)) throw new Error(`CRC incorrecto en el bloque ${type}`);
    const data = bytes.subarray(offset + 8, end);
    if (type === 'IHDR') {
      header = {
        width: readU32(data, 0),
        height: readU32(data, 4),
        bitDepth: data[8] ?? 0,
        colorType: data[9] ?? 0,
        interlace: data[12] ?? 0,
      };
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset = end + 4;
  }

  if (!header) throw new Error('falta el bloque IHDR');
  const { width, height, bitDepth, colorType, interlace } = header;
  const channels = CHANNELS[colorType];
  if (channels === undefined || !(VALID_DEPTHS[colorType] ?? []).includes(bitDepth)) {
    throw new Error(`combinación no válida: tipo de color ${colorType}, ${bitDepth} bits`);
  }
  if (interlace !== 0) throw new Error('los PNG entrelazados no están soportados');
  if (width === 0 || height === 0 || width * height > MAX_PNG_PIXELS) {
    throw new Error(`tamaño no soportado ${width}x${height}`);
  }
  if (colorType === 3 && !palette) throw new Error('falta la paleta (PLTE)');
  if (idat.length === 0) throw new Error('falta el bloque IDAT');

  const bitsPerPixel = channels * bitDepth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const rows = unfilter(unzlibSync(concat(idat)), height, stride, Math.max(1, bitsPerPixel / 8));

  const out = new Uint8ClampedArray(width * height * 4);
  const scale = bitDepth < 8 ? 255 / ((1 << bitDepth) - 1) : 1;
  // tRNS for gray/RGB names one fully transparent color, compared at the file's own bit depth.
  const transparentKey = (i: number): number =>
    bitDepth === 16 ? ((transparency?.[i] ?? 0) << 8) | (transparency?.[i + 1] ?? 0) : (transparency?.[i + 1] ?? 0);
  const rawSample = (row: number, index: number): number =>
    bitDepth === 16
      ? ((rows[row + index * 2] ?? 0) << 8) | (rows[row + index * 2 + 1] ?? 0)
      : sample(rows, row, index, bitDepth);

  for (let y = 0; y < height; y++) {
    const row = y * stride;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const s = x * channels;
      if (colorType === 3) {
        const entry = sample(rows, row, x, bitDepth);
        out[o] = palette?.[entry * 3] ?? 0;
        out[o + 1] = palette?.[entry * 3 + 1] ?? 0;
        out[o + 2] = palette?.[entry * 3 + 2] ?? 0;
        out[o + 3] = transparency?.[entry] ?? 255;
      } else if (colorType === 0 || colorType === 4) {
        const gray = sample(rows, row, s, bitDepth) * scale;
        out[o] = gray;
        out[o + 1] = gray;
        out[o + 2] = gray;
        if (colorType === 4) out[o + 3] = sample(rows, row, s + 1, bitDepth);
        else out[o + 3] = transparency && rawSample(row, s) === transparentKey(0) ? 0 : 255;
      } else {
        out[o] = sample(rows, row, s, bitDepth);
        out[o + 1] = sample(rows, row, s + 1, bitDepth);
        out[o + 2] = sample(rows, row, s + 2, bitDepth);
        if (colorType === 6) out[o + 3] = sample(rows, row, s + 3, bitDepth);
        else {
          const isKey =
            transparency !== null &&
            rawSample(row, s) === transparentKey(0) &&
            rawSample(row, s + 1) === transparentKey(2) &&
            rawSample(row, s + 2) === transparentKey(4);
          out[o + 3] = isKey ? 0 : 255;
        }
      }
    }
  }
  return { width, height, data: out };
}

/** PngCodec that runs anywhere (browser, Node, workers). */
export const purePngCodec: PngCodec = { encode: encodePng, decode: decodePng };

/** Two independent 32-bit hashes of the pixels (64 bits together), to notice changed cels cheaply. */
function pixelHash(data: Uint8ClampedArray): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  if (data.byteOffset % 4 === 0) {
    const words = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
    for (let i = 0; i < words.length; i++) {
      const w = words[i] ?? 0;
      a = Math.imul(a ^ w, 0x01000193);
      b = Math.imul(b + w, 0x85ebca6b) ^ (b >>> 13);
    }
  } else {
    for (let i = 0; i < data.length; i++) {
      const v = data[i] ?? 0;
      a = Math.imul(a ^ v, 0x01000193);
      b = Math.imul(b + v, 0x85ebca6b) ^ (b >>> 13);
    }
  }
  return `${data.length}:${a >>> 0}:${b >>> 0}`;
}

/**
 * A codec that remembers the PNG of each cel and encodes again only cels whose
 * pixels changed. For repeated saves of the same project (autosave): after a
 * stroke only the painted cel is compressed.
 */
export function createCachingPngCodec(base: PngCodec = purePngCodec): PngCodec {
  const cache = new WeakMap<Cel, { hash: string; bytes: Uint8Array }>();
  return {
    encode(cel) {
      const hash = `${cel.width}x${cel.height}:${pixelHash(cel.data)}`;
      const hit = cache.get(cel);
      if (hit?.hash === hash) return hit.bytes;
      const bytes = base.encode(cel);
      cache.set(cel, { hash, bytes });
      return bytes;
    },
    decode: (bytes) => base.decode(bytes),
  };
}
