import type { Cel } from '../model';
import { readPacked, writePacked, type PackedColor } from '../pixels';
import type { Command } from './history';

/** Undoable change of some pixels of one cel. Stores only those pixels, never a full copy. */
export class PixelCommand implements Command {
  constructor(
    readonly label: string,
    private readonly cel: Cel,
    private readonly indices: Uint32Array,
    private readonly before: Uint32Array,
    private readonly after: Uint32Array,
  ) {}

  get pixelCount(): number {
    return this.indices.length;
  }

  undo(): void {
    this.write(this.before);
  }

  redo(): void {
    this.write(this.after);
  }

  private write(colors: Uint32Array): void {
    for (let k = 0; k < this.indices.length; k++) {
      writePacked(this.cel, this.indices[k] ?? 0, colors[k] ?? 0);
    }
  }
}

/**
 * Paints into a cel while remembering the original color of every pixel it
 * touches, so the whole stroke becomes one PixelCommand when it ends.
 */
export class PixelRecorder {
  private readonly before = new Map<number, PackedColor>();

  constructor(readonly cel: Cel) {}

  /** Paints (x, y). Points outside the cel are ignored. */
  set(x: number, y: number, color: PackedColor): void {
    const { width, height } = this.cel;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    this.setIndex(y * width + x, color);
  }

  setIndex(index: number, color: PackedColor): void {
    if (!this.before.has(index)) this.before.set(index, readPacked(this.cel, index));
    writePacked(this.cel, index, color);
  }

  /** Color the pixel had before this stroke touched it. */
  original(index: number): PackedColor {
    return this.before.get(index) ?? readPacked(this.cel, index);
  }

  /** Puts one pixel back to its color before the stroke (pixel perfect removes corners this way). */
  restore(index: number): void {
    const color = this.before.get(index);
    if (color !== undefined) writePacked(this.cel, index, color);
  }

  /** Restores every touched pixel, e.g. when a stroke turns into a two-finger gesture. */
  cancel(): void {
    for (const [index, color] of this.before) writePacked(this.cel, index, color);
    this.before.clear();
  }

  /** Ends the stroke. Returns null if no pixel actually changed. */
  commit(label: string): PixelCommand | null {
    const indices: number[] = [];
    const before: number[] = [];
    const after: number[] = [];
    for (const [index, color] of this.before) {
      const now = readPacked(this.cel, index);
      if (now === color) continue;
      indices.push(index);
      before.push(color);
      after.push(now);
    }
    this.before.clear();
    if (indices.length === 0) return null;
    return new PixelCommand(
      label,
      this.cel,
      Uint32Array.from(indices),
      Uint32Array.from(before),
      Uint32Array.from(after),
    );
  }
}
