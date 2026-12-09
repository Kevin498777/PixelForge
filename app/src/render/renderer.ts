import { compositeFrame, type Cel } from '@pixelforge/core';
import type { ChangeKind, Editor } from '../editor';
import { GRID_MIN_ZOOM } from '../viewport';

const BACKGROUND = '#1b1d23';
const CHECKER_LIGHT = '#5a5d66';
const CHECKER_DARK = '#44464e';
/** Checkerboard square size in screen pixels, independent of zoom. */
const CHECKER_SIZE = 8;
const ONION_BEFORE_TINT = 'rgba(255, 60, 60, 0.55)';
const ONION_AFTER_TINT = 'rgba(60, 120, 255, 0.55)';

/** A project-sized canvas kept in sync with a cel, reusing one ImageData. */
export class CelSurface {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;

  constructor(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;
    this.image = ctx.createImageData(width, height);
  }

  /** Copies the cel's pixels; null clears the surface (empty cel). */
  upload(cel: Cel | null): void {
    if (cel) this.image.data.set(cel.data);
    else this.image.data.fill(0);
    this.ctx.putImageData(this.image, 0, 0);
  }

  /** Draws the composite and paints a translucent tint over its opaque pixels (onion skin). */
  uploadTinted(cel: Cel, tint: string): void {
    this.upload(cel);
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'source-atop';
    this.ctx.fillStyle = tint;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }
}

/**
 * Draws the editor on the main canvas: checkerboard, onion skin, visible
 * layers with their opacity, previews and grid. Redraws at most once per
 * animation frame and uploads only the layers whose pixels changed.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private layers = new Map<string, CelSurface>();
  private overlaySurface: CelSurface;
  /** Tinted composites of neighbor frames, keyed "index:before|after". */
  private onionCache = new Map<string, CelSurface>();
  private checker: CanvasPattern | null = null;
  private dirtyActive = true;
  private dirtyAll = true;
  private frameRequested = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly editor: Editor,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;
    this.overlaySurface = new CelSurface(editor.project.width, editor.project.height);
    editor.subscribe((kind) => this.onChange(kind));
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private onChange(kind: ChangeKind): void {
    if (kind === 'project') {
      this.layers.clear();
      this.onionCache.clear();
      this.overlaySurface = new CelSurface(this.editor.project.width, this.editor.project.height);
    }
    if (kind === 'pixels') this.dirtyActive = true;
    if (kind === 'project' || kind === 'structure' || kind === 'selection') this.dirtyAll = true;
    // Any committed change may alter a frame shown as onion skin.
    if (kind === 'structure' || kind === 'history') this.onionCache.clear();
    const redraws: ChangeKind[] = ['pixels', 'project', 'structure', 'selection', 'view', 'onion', 'playback'];
    if (redraws.includes(kind)) this.requestRender();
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

  private surfaceFor(layerId: string): CelSurface {
    let surface = this.layers.get(layerId);
    if (!surface) {
      surface = new CelSurface(this.editor.project.width, this.editor.project.height);
      this.layers.set(layerId, surface);
    }
    return surface;
  }

  private syncSurfaces(): void {
    const { editor } = this;
    const frame = editor.frame;
    if (this.dirtyAll) {
      for (const id of this.layers.keys()) {
        if (!editor.project.layers.some((l) => l.id === id)) this.layers.delete(id);
      }
      for (const layer of editor.project.layers) this.surfaceFor(layer.id).upload(frame.cels[layer.id] ?? null);
    } else if (this.dirtyActive) {
      this.surfaceFor(editor.activeLayerId).upload(editor.activeCel);
    }
    if ((this.dirtyAll || this.dirtyActive) && editor.overlayActive) this.overlaySurface.upload(editor.overlay);
    this.dirtyAll = false;
    this.dirtyActive = false;
  }

  private onionSurface(index: number, before: boolean): CelSurface {
    const key = `${index}:${before ? 'before' : 'after'}`;
    let surface = this.onionCache.get(key);
    if (!surface) {
      surface = new CelSurface(this.editor.project.width, this.editor.project.height);
      surface.uploadTinted(compositeFrame(this.editor.project, index), before ? ONION_BEFORE_TINT : ONION_AFTER_TINT);
      this.onionCache.set(key, surface);
    }
    return surface;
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
    this.syncSurfaces();
    const dpr = window.devicePixelRatio || 1;
    const { zoom } = editor.viewport;
    const x = Math.round(editor.viewport.x);
    const y = Math.round(editor.viewport.y);
    const width = editor.project.width * zoom;
    const height = editor.project.height * zoom;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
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
    this.drawOnion(x, y, width, height);
    for (const layer of editor.project.layers) {
      if (!layer.visible) continue;
      const surface = this.layers.get(layer.id);
      if (!surface) continue;
      const offset = layer.id === editor.activeLayerId ? editor.moveOffset : null;
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(surface.canvas, x + (offset?.dx ?? 0) * zoom, y + (offset?.dy ?? 0) * zoom, width, height);
    }
    ctx.globalAlpha = 1;
    if (editor.overlayActive) ctx.drawImage(this.overlaySurface.canvas, x, y, width, height);
    ctx.restore();

    if (editor.showGrid && zoom >= GRID_MIN_ZOOM) this.drawGrid(x, y, width, height, zoom);

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 0.5, y - 0.5, width + 1, height + 1);
  }

  /** Neighbor frames tinted red (before) and blue (after); farther frames are fainter. */
  private drawOnion(x: number, y: number, width: number, height: number): void {
    const { editor, ctx } = this;
    const { enabled, before, after, opacity } = editor.onion;
    if (!enabled || editor.playing) return;
    const count = editor.project.frames.length;
    const draw = (distance: number, isBefore: boolean): void => {
      const index = editor.frameIndex + (isBefore ? -distance : distance);
      if (index < 0 || index >= count) return;
      ctx.globalAlpha = opacity / distance;
      ctx.drawImage(this.onionSurface(index, isBefore).canvas, x, y, width, height);
    };
    for (let d = Math.max(before, after); d >= 1; d--) {
      if (d <= before) draw(d, true);
      if (d <= after) draw(d, false);
    }
    ctx.globalAlpha = 1;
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
