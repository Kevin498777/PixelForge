// Palettes the person saved, kept in this browser (localStorage).
import type { Palette } from '@pixelforge/core';

const KEY = 'pixelforge.palettes';
const HEX = /^#[0-9A-F]{8}$/;

/** Saved palettes. Ignores anything in storage that is not a valid palette. */
export function loadSavedPalettes(): Palette[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(
      (p): p is Palette =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as Palette).name === 'string' &&
        Array.isArray((p as Palette).colors) &&
        (p as Palette).colors.every((c) => typeof c === 'string' && HEX.test(c)),
    );
  } catch {
    return [];
  }
}

/** Saves (or replaces, by name) a palette. */
export function savePalette(palette: Palette): Palette[] {
  const list = loadSavedPalettes().filter((p) => p.name !== palette.name);
  list.push({ name: palette.name, colors: [...palette.colors] });
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

export function deleteSavedPalette(name: string): Palette[] {
  const list = loadSavedPalettes().filter((p) => p.name !== name);
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}
