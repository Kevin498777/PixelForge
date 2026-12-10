// MediaRecorder writes WebM without a duration (it streams), so players show
// no length and cannot seek. This adds the Duration element to the Segment
// Info, the usual fix, without any library.

const INFO_ID = [0x15, 0x49, 0xa9, 0x66];
const DURATION_ID = [0x44, 0x89];
/** Only the start of the file is searched: Info comes right after the EBML header. */
const SEARCH_LIMIT = 4096;

/** Reads an EBML variable-length size at `offset`: its value and how many bytes it takes. */
export function readVint(bytes: Uint8Array, offset: number): { value: number; length: number } | null {
  const first = bytes[offset];
  if (first === undefined || first === 0) return null;
  let length = 1;
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
  if (length > 8 || offset + length > bytes.length) return null;
  let value = first & (0xff >> length);
  for (let i = 1; i < length; i++) value = value * 256 + (bytes[offset + i] ?? 0);
  return { value, length };
}

/** Writes `value` as an EBML size of exactly `length` bytes. */
function writeVint(value: number, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let v = value;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  out[0] = (out[0] ?? 0) | (0x80 >> (length - 1));
  return out;
}

function indexOf(bytes: Uint8Array, pattern: number[], limit: number): number {
  const end = Math.min(bytes.length - pattern.length, limit);
  for (let i = 0; i <= end; i++) {
    if (pattern.every((b, k) => bytes[i + k] === b)) return i;
  }
  return -1;
}

const SEGMENT_ID = [0x18, 0x53, 0x80, 0x67];

/** A Segment with a known size (MediaRecorder writes "unknown") must grow with the inserted bytes. */
function fixSegmentSize(out: Uint8Array, before: number, delta: number): void {
  const segmentAt = indexOf(out, SEGMENT_ID, before);
  if (segmentAt < 0) return;
  const size = readVint(out, segmentAt + SEGMENT_ID.length);
  if (!size) return;
  const unknown = 2 ** (7 * size.length) - 1;
  if (size.value === unknown || size.value + delta >= unknown) return;
  out.set(writeVint(size.value + delta, size.length), segmentAt + SEGMENT_ID.length);
}

/**
 * Returns a copy of the WebM with its duration (in milliseconds, with the
 * default timecode scale of 1 ms) written in Segment > Info. If the file
 * already has one or its layout is not the expected one, it comes back
 * unchanged.
 */
export function setWebmDuration(bytes: Uint8Array, durationMs: number): Uint8Array {
  const infoAt = indexOf(bytes, INFO_ID, SEARCH_LIMIT);
  if (infoAt < 0) return bytes;
  const size = readVint(bytes, infoAt + INFO_ID.length);
  if (!size) return bytes;
  const contentStart = infoAt + INFO_ID.length + size.length;
  const contentEnd = contentStart + size.value;
  if (contentEnd > bytes.length) return bytes;
  if (indexOf(bytes.subarray(contentStart, contentEnd), DURATION_ID, size.value) >= 0) return bytes;

  // Duration: ID, size 8, 64-bit float.
  const duration = new Uint8Array(DURATION_ID.length + 1 + 8);
  duration.set(DURATION_ID, 0);
  duration[DURATION_ID.length] = 0x88;
  new DataView(duration.buffer).setFloat64(DURATION_ID.length + 1, durationMs);

  const newSize = size.value + duration.length;
  // Keep the size field as long as before when it fits; otherwise use 8 bytes.
  const sizeLength = newSize < 2 ** (7 * size.length) - 1 ? size.length : 8;
  const header = writeVint(newSize, sizeLength);
  const out = new Uint8Array(bytes.length + duration.length + (sizeLength - size.length));
  let at = 0;
  const put = (part: Uint8Array): void => {
    out.set(part, at);
    at += part.length;
  };
  put(bytes.subarray(0, infoAt + INFO_ID.length));
  fixSegmentSize(out, infoAt, out.length - bytes.length);
  put(header);
  put(bytes.subarray(contentStart, contentEnd));
  put(duration);
  put(bytes.subarray(contentEnd));
  return out;
}
