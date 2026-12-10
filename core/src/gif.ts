import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import type { Cel } from './model';
import { createCel } from './pixels';

/** Pixels with alpha at or below this become transparent in the GIF (GIF has 1-bit alpha). */
export const DEFAULT_ALPHA_THRESHOLD = 127;

export interface GifFrame {
  cel: Cel;
  /** Milliseconds. GIF stores hundredths of a second, so it is rounded to 10 ms. */
  delay: number;
}

export interface GifEncodeOptions {
  /** 0 = loop forever, -1 = play once, n = repeat n more times. */
  repeat: number;
  alphaThreshold?: number;
}

/**
 * Animated GIF from frames of the same size. Pixel art usually has few
 * colors: up to 255 distinct opaque colors are kept exactly (index 0 is
 * transparent); with more, gifenc reduces them to 255.
 */
export function encodeGif(frames: readonly GifFrame[], options: GifEncodeOptions): Uint8Array {
  const first = frames[0];
  if (!first) throw new RangeError('No hay frames para el GIF');
  const { width, height } = first.cel;
  if (frames.some((f) => f.cel.width !== width || f.cel.height !== height)) {
    throw new RangeError('Todos los frames del GIF deben tener el mismo tamaño');
  }
  const threshold = options.alphaThreshold ?? DEFAULT_ALPHA_THRESHOLD;

  // Distinct opaque colors as 0xRRGGBB.
  const colors = new Map<number, number>();
  for (const { cel } of frames) {
    const d = cel.data;
    for (let i = 0; i < d.length && colors.size <= 255; i += 4) {
      if ((d[i + 3] ?? 0) <= threshold) continue;
      const rgb = ((d[i] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0);
      if (!colors.has(rgb)) colors.set(rgb, colors.size + 1);
    }
  }

  let palette: number[][];
  let indexOf: (cel: Cel) => Uint8Array;
  if (colors.size <= 255) {
    palette = [[0, 0, 0], ...[...colors.keys()].map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255])];
    indexOf = (cel) => {
      const out = new Uint8Array(width * height);
      const d = cel.data;
      for (let p = 0; p < out.length; p++) {
        const i = p * 4;
        if ((d[i + 3] ?? 0) <= threshold) continue;
        out[p] = colors.get(((d[i] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0)) ?? 0;
      }
      return out;
    };
  } else {
    // Too many colors: quantize all frames together to 255, keep index 0 transparent.
    const all = new Uint8Array(frames.length * width * height * 4);
    frames.forEach(({ cel }, k) => all.set(cel.data, k * width * height * 4));
    const reduced = quantize(all, 255, { format: 'rgb565' });
    palette = [[0, 0, 0], ...reduced];
    indexOf = (cel) => {
      const mapped = applyPalette(new Uint8Array(cel.data), reduced, 'rgb565');
      const out = new Uint8Array(width * height);
      for (let p = 0; p < out.length; p++) {
        if ((cel.data[p * 4 + 3] ?? 0) > threshold) out[p] = (mapped[p] ?? 0) + 1;
      }
      return out;
    };
  }

  const gif = GIFEncoder();
  frames.forEach(({ cel, delay }, k) => {
    gif.writeFrame(indexOf(cel), width, height, {
      ...(k === 0 ? { palette, repeat: options.repeat } : {}),
      delay,
      transparent: true,
      transparentIndex: 0,
      // 2 = clear to transparent before the next frame, so transparent areas do not keep old pixels.
      dispose: 2,
    });
  });
  gif.finish();
  return gif.bytes();
}

// --- Decoder --------------------------------------------------------------------

export class GifFormatError extends Error {
  constructor(message: string) {
    super(`GIF inválido: ${message}`);
    this.name = 'GifFormatError';
  }
}

export interface DecodedGif {
  width: number;
  height: number;
  /** Each frame fully composited (what is seen at that moment). */
  frames: GifFrame[];
}

/** Limits so a small hostile file cannot ask for huge memory. */
export const MAX_GIF_SIDE = 2048;
export const MAX_GIF_FRAMES = 1000;

/** LZW decompression of GIF image data into `pixelCount` palette indices. */
function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): Uint8Array {
  if (minCodeSize < 2 || minCodeSize > 8) throw new GifFormatError('tamaño de código LZW fuera de rango');
  const out = new Uint8Array(pixelCount);
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const prefix = new Int16Array(4096).fill(-1);
  const suffix = new Uint8Array(4096);
  for (let i = 0; i < clear; i++) suffix[i] = i;
  const stack = new Uint8Array(4097);
  let codeSize = minCodeSize + 1;
  let next = end + 1;
  let previous = -1;
  let bits = 0;
  let bitCount = 0;
  let written = 0;

  /** Writes the string of `code` and returns its first symbol. */
  const emit = (code: number): number => {
    let top = 0;
    for (let c = code; c >= 0 && top < stack.length; c = prefix[c] ?? -1) stack[top++] = suffix[c] ?? 0;
    for (let k = top - 1; k >= 0 && written < pixelCount; k--) out[written++] = stack[k] ?? 0;
    return stack[top - 1] ?? 0;
  };

  for (let pos = 0; written < pixelCount;) {
    while (bitCount < codeSize && pos < data.length) {
      bits |= (data[pos++] ?? 0) << bitCount;
      bitCount += 8;
    }
    if (bitCount < codeSize) break;
    const code = bits & ((1 << codeSize) - 1);
    bits >>>= codeSize;
    bitCount -= codeSize;

    if (code === clear) {
      codeSize = minCodeSize + 1;
      next = end + 1;
      previous = -1;
      continue;
    }
    if (code === end) break;
    if (previous < 0) {
      if (code >= clear) throw new GifFormatError('código LZW inválido');
      emit(code);
      previous = code;
      continue;
    }
    let first: number;
    if (code < next) {
      first = emit(code);
    } else if (code === next) {
      // The code being defined right now: previous string + its own first symbol.
      first = emit(previous);
      if (written < pixelCount) out[written++] = first;
    } else {
      throw new GifFormatError('código LZW inválido');
    }
    if (next < 4096) {
      prefix[next] = previous;
      suffix[next] = first;
      next++;
      if (next === 1 << codeSize && codeSize < 12) codeSize++;
    }
    previous = code;
  }
  return out;
}

/** Reads an animated (or still) GIF into fully composited RGBA frames. */
export function decodeGif(bytes: Uint8Array): DecodedGif {
  let pos = 0;
  const need = (n: number): void => {
    if (pos + n > bytes.length) throw new GifFormatError('el archivo está cortado');
  };
  const u8 = (): number => {
    need(1);
    return bytes[pos++] ?? 0;
  };
  const u16 = (): number => u8() | (u8() << 8);
  const readTable = (size: number): Uint8Array => {
    need(size * 3);
    const table = bytes.subarray(pos, pos + size * 3);
    pos += size * 3;
    return table;
  };
  const readSubBlocks = (): Uint8Array => {
    const parts: Uint8Array[] = [];
    let total = 0;
    for (let size = u8(); size > 0; size = u8()) {
      need(size);
      parts.push(bytes.subarray(pos, pos + size));
      pos += size;
      total += size;
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };

  need(6);
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  if (signature !== 'GIF87a' && signature !== 'GIF89a') throw new GifFormatError('no empieza con GIF87a ni GIF89a');
  pos = 6;
  const width = u16();
  const height = u16();
  if (width < 1 || height < 1 || width > MAX_GIF_SIDE || height > MAX_GIF_SIDE) {
    throw new GifFormatError(`tamaño ${width}x${height} fuera de 1..${MAX_GIF_SIDE}`);
  }
  const flags = u8();
  u8(); // background color index (ignored: browsers show transparency there)
  u8(); // aspect ratio
  const globalTable = flags & 0x80 ? readTable(1 << ((flags & 7) + 1)) : null;

  const frames: GifFrame[] = [];
  const canvas = createCel(width, height);
  let gce = { disposal: 0, delay: 0, transparent: -1 };

  for (;;) {
    const block = u8();
    if (block === 0x3b) break; // trailer
    if (block === 0x21) {
      const label = u8();
      if (label === 0xf9) {
        const size = u8();
        need(size);
        const packed = bytes[pos] ?? 0;
        const delay = (bytes[pos + 1] ?? 0) | ((bytes[pos + 2] ?? 0) << 8);
        const transparentIndex = bytes[pos + 3] ?? 0;
        pos += size;
        readSubBlocks();
        gce = { disposal: (packed >> 2) & 7, delay: delay * 10, transparent: packed & 1 ? transparentIndex : -1 };
      } else {
        readSubBlocks();
      }
      continue;
    }
    if (block !== 0x2c) throw new GifFormatError(`bloque desconocido 0x${block.toString(16)}`);
    if (frames.length >= MAX_GIF_FRAMES) throw new GifFormatError(`más de ${MAX_GIF_FRAMES} frames`);

    const left = u16();
    const top = u16();
    const w = u16();
    const h = u16();
    const imageFlags = u8();
    const table = imageFlags & 0x80 ? readTable(1 << ((imageFlags & 7) + 1)) : globalTable;
    if (!table) throw new GifFormatError('un frame no tiene tabla de colores');
    const interlaced = (imageFlags & 0x40) !== 0;
    const minCode = u8();
    const indices = lzwDecode(readSubBlocks(), minCode, w * h);

    const before = gce.disposal === 3 ? new Uint8ClampedArray(canvas.data) : null;
    // Interlaced rows come in 4 passes: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1.
    const rowOrder: number[] = [];
    if (interlaced) {
      for (const [start, step] of [
        [0, 8],
        [4, 8],
        [2, 4],
        [1, 2],
      ] as const) {
        for (let r = start; r < h; r += step) rowOrder.push(r);
      }
    }
    for (let row = 0; row < h; row++) {
      const y = top + (interlaced ? (rowOrder[row] ?? row) : row);
      if (y >= height) continue;
      for (let x = 0; x < w; x++) {
        const cx = left + x;
        if (cx >= width) continue;
        const index = indices[row * w + x] ?? 0;
        if (index === gce.transparent || index * 3 + 2 >= table.length) continue;
        const o = (y * width + cx) * 4;
        canvas.data[o] = table[index * 3] ?? 0;
        canvas.data[o + 1] = table[index * 3 + 1] ?? 0;
        canvas.data[o + 2] = table[index * 3 + 2] ?? 0;
        canvas.data[o + 3] = 255;
      }
    }
    frames.push({
      cel: { width, height, data: new Uint8ClampedArray(canvas.data) },
      // Many GIFs say 0 (or 10 ms); browsers play those at 100 ms.
      delay: gce.delay <= 10 ? 100 : gce.delay,
    });

    if (gce.disposal === 2) {
      for (let y = top; y < Math.min(height, top + h); y++) {
        canvas.data.fill(0, (y * width + left) * 4, (y * width + Math.min(width, left + w)) * 4);
      }
    } else if (gce.disposal === 3 && before) {
      canvas.data.set(before);
    }
    gce = { disposal: 0, delay: 0, transparent: -1 };
  }
  if (frames.length === 0) throw new GifFormatError('no tiene imágenes');
  return { width, height, frames };
}
