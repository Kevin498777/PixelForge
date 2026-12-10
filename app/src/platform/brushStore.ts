// Custom brushes the person made, kept in this browser (localStorage).
import { MAX_CUSTOM_BRUSH, type CustomBrush } from '@pixelforge/core';

const KEY = 'pixelforge.brushes';
export const MAX_SAVED_BRUSHES = 24;

export interface SavedBrush extends CustomBrush {
  id: string;
}

interface StoredBrush {
  id: string;
  width: number;
  height: number;
  /** One character per pixel, "1" paints. */
  mask: string;
}

function valid(b: unknown): b is StoredBrush {
  if (typeof b !== 'object' || b === null) return false;
  const { id, width, height, mask } = b as StoredBrush;
  const side = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_CUSTOM_BRUSH;
  return (
    typeof id === 'string' &&
    side(width) &&
    side(height) &&
    typeof mask === 'string' &&
    mask.length === width * height &&
    /^[01]+$/.test(mask)
  );
}

/** Saved brushes, oldest first. Ignores anything in storage that is not a valid brush. */
export function loadBrushes(): SavedBrush[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(valid).map((b) => ({
      id: b.id,
      width: b.width,
      height: b.height,
      mask: Uint8Array.from(b.mask, (c) => (c === '1' ? 1 : 0)),
    }));
  } catch {
    return [];
  }
}

function store(list: SavedBrush[]): void {
  const stored: StoredBrush[] = list.map((b) => ({
    id: b.id,
    width: b.width,
    height: b.height,
    mask: Array.from(b.mask, (v) => (v ? '1' : '0')).join(''),
  }));
  localStorage.setItem(KEY, JSON.stringify(stored));
}

/** Saves a new brush (dropping the oldest past the limit) and returns it. */
export function saveBrush(brush: CustomBrush): SavedBrush {
  const saved: SavedBrush = { ...brush, id: `b${Date.now().toString(36)}` };
  store([...loadBrushes(), saved].slice(-MAX_SAVED_BRUSHES));
  return saved;
}

export function deleteBrush(id: string): void {
  store(loadBrushes().filter((b) => b.id !== id));
}
