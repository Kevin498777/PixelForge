import type { Cel } from '@pixelforge/core';
import type { Editor } from '../editor';
import { GRID_MIN_ZOOM } from '../viewport';

const BACKGROUND = '#1b1d23';
const CHECKER_LIGHT = '#5a5d66';
const CHECKER_DARK = '#44464e';
/** Checkerboard square size in screen pixels, independent of zoom. */
const CHECKER_SIZE = 8;

/** Keeps a project-sized canvas in sync with a cel, reusing one ImageData. */
class CelSurface {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private image: ImageData;

  constructor(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;
    this.image = ctx.createImageData(width, height);
  }

  upload(cel: Cel): void {
    this.image.data.set(cel.data);
    this.ctx.putImageData(this.image, 0, 0);
  }
}

/**
 * Draws the editor on the main canvas: checkerboard, cel, previews and grid.
 * Redraws at most once per animation frame, and uploads pixels only when they changed.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private celSurface: CelSurface;
  private overlaySurface: CelSurface;
  private checker: CanvasPattern | null = null;
  private pixelsDirty = true;
  private frameRequested = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly editor: Editor,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;
    this.celSurface = new CelSurface(editor.project.width, editor.project.height);
    this.overlaySurface = new CelSurface(editor.project.width, editor.project.height);

    editor.subscribe((kind) => {
      if (kind === 'project') {
        this.celSurface = new CelSurface(editor.project.width, editor.project.height);
        this.overlaySurface = new CelSurface(editor.project.width, editor.project.height);
      }
      if (kind === 'pixels' || kind === 'project') this.pixelsDirty = true;
      if (kind === 'pixels' || kind === 'project' || kind === 'view') this.requestRender();
    });
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  /** Matches the canvas backing store to its CSS size and the device pixel ratio. */
  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.requestRender();
  }

  requestRender(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.render();
    });
  }

  private checkerPattern(): CanvasPattern | null {
    if (this.checker) return this.checker;
    const tile = document.createElement('canvas');
    tile.width = CHECKER_SIZE * 2;
    tile.height = CHECKER_SIZE * 2;
    const t = tile.getContext('2d');
    if (!t) return null;
    t.fillStyle = CHECKER_LIGHT;
    t.fillRect(0, 0, tile.width, tile.height);
    t.fillStyle = CHECKER_DARK;
    t.fillRect(0, 0, CHECKER_SIZE, CHECKER_SIZE);
    t.fillRect(CHECKER_SIZE, CHECKER_SIZE, CHECKER_SIZE, CHECKER_SIZE);
    this.checker = this.ctx.createPattern(tile, 'repeat');
    return this.checker;
  }

  private render(): void {
    const { ctx, editor } = this;
    const dpr = window.devicePixelRatio || 1;
    const { zoom } = editor.viewport;
    const x = Math.round(editor.viewport.x);
    const y = Math.round(editor.viewport.y);
    const width = editor.project.width * zoom;
    const height = editor.project.height * zoom;

    if (this.pixelsDirty) {
      this.celSurface.upload(editor.cel);
      if (editor.overlayActive) this.overlaySurface.upload(editor.overlay);
      this.pixelsDirty = false;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, this.canvas.width / dpr, this.canvas.height / dpr);

    // Checkerboard anchored to the image so it does not slide while panning.
    const pattern = this.checkerPattern();
    if (pattern) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    const offset = editor.moveOffset;
    ctx.drawImage(this.celSurface.canvas, x + (offset?.dx ?? 0) * zoom, y + (offset?.dy ?? 0) * zoom, width, height);
    if (editor.overlayActive) ctx.drawImage(this.overlaySurface.canvas, x, y, width, height);
    ctx.restore();

    if (editor.showGrid && zoom >= GRID_MIN_ZOOM) this.drawGrid(x, y, width, height, zoom);

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 0.5, y - 0.5, width + 1, height + 1);
  }

  private drawGrid(x: number, y: number, width: number, height: number, zoom: number): void {
    const { ctx } = this;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < this.editor.project.width; i++) {
      const gx = x + i * zoom + 0.5;
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + height);
    }
    for (let j = 1; j < this.editor.project.height; j++) {
      const gy = y + j * zoom + 0.5;
      ctx.moveTo(x, gy);
      ctx.lineTo(x + width, gy);
    }
    ctx.stroke();
  }
}
