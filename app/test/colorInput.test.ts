import { describe, expect, it } from 'vitest';
import { hexToPacked } from '@pixelforge/core';
import { parseHexInput } from '../src/colorInput';

describe('parseHexInput', () => {
  it('acepta #RRGGBBAA, #RRGGBB y #RGB', () => {
    expect(parseHexInput('#11223344', 255)).toBe(hexToPacked('#11223344'));
    expect(parseHexInput('aabbcc', 128)).toBe(hexToPacked('#AABBCC80'));
    expect(parseHexInput(' #f0a ', 255)).toBe(hexToPacked('#FF00AAFF'));
  });

  it('rechaza lo que no es un color', () => {
    expect(parseHexInput('', 255)).toBeNull();
    expect(parseHexInput('#12345', 255)).toBeNull();
    expect(parseHexInput('verde', 255)).toBeNull();
  });
});
