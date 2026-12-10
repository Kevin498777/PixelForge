import { describe, expect, it } from 'vitest';
import { readVint, setWebmDuration } from '../src/export/webmDuration';

// EBML header (empty), Segment of unknown size, Info with TimecodeScale = 1 000 000, then a Cluster marker.
const header = [0x1a, 0x45, 0xdf, 0xa3, 0x80];
const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const timecodeScale = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40];
const info = [0x15, 0x49, 0xa9, 0x66, 0x80 | timecodeScale.length, ...timecodeScale];
const cluster = [0x1f, 0x43, 0xb6, 0x75, 0x81, 0x00];
const file = Uint8Array.from([...header, ...segment, ...info, ...cluster]);

describe('duración del WebM', () => {
  it('lee tamaños EBML de largo variable', () => {
    expect(readVint(Uint8Array.from([0x81]), 0)).toEqual({ value: 1, length: 1 });
    expect(readVint(Uint8Array.from([0x40, 0x02]), 0)).toEqual({ value: 2, length: 2 });
  });

  it('agrega Duration dentro de Info y deja el resto igual', () => {
    const out = setWebmDuration(file, 1234.5);
    expect(out.length).toBe(file.length + 11);
    const infoAt = header.length + segment.length;
    expect(readVint(out, infoAt + 4)).toEqual({ value: timecodeScale.length + 11, length: 1 });
    const durationAt = infoAt + 5 + timecodeScale.length;
    expect([out[durationAt], out[durationAt + 1], out[durationAt + 2]]).toEqual([0x44, 0x89, 0x88]);
    expect(new DataView(out.buffer, durationAt + 3, 8).getFloat64(0)).toBe(1234.5);
    expect(Array.from(out.subarray(out.length - cluster.length))).toEqual(cluster);
  });

  it('no cambia un archivo que ya tiene duración ni uno sin Info', () => {
    const once = setWebmDuration(file, 1000);
    expect(setWebmDuration(once, 2000)).toBe(once);
    const noInfo = Uint8Array.from([...header, ...cluster]);
    expect(setWebmDuration(noInfo, 1000)).toBe(noInfo);
  });
});
