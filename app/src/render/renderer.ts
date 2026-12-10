import { compositeFrame, type BlendMode, type Cel, type FloatingImage, type Selection } from '@pixelforge/core';
import type { ChangeKind, Editor } from '../editor';
import { GRID_MIN_ZOOM } from '../viewport';

const BACKGROUND = '#1b1d23';
const CHECKER_LIGHT = '#5a5d66';
const CHECKER_DARK = '#44464e';
/** Checkerboard square size in screen pixels, independent of zoom. */
const CHECKER_SIZE = 8;
const ONION_BEFORE_TINT = 'rgba(255, 60, 60, 0.55)';
const ONION_AFTER_TINT = 'rgba(60, 120, 255, 0.55)';
const SYMMETRY_COLOR = 'rgba(255, 170, 40, 0.85)';

/**
 * Canvas equivalents of the layer blend modes. They follow the same W3C
 * formulas as compositeFrame in /core; "add" uses "lighter", which matches it
 * on opaque pixels.
 */
const COMPOSITE: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  lighten: 'lighten',
  darken: 'darken',
  add: 'lighter',
  difference: 'difference',
};

/**
 * Outline of a selection mask as unit segments between selected and
 * unselected pixels: x1, y1, x2, y2 in image pixels, four numbers each.
 */
export function selectionEdges(selection: Selection): Float32Array {
  const { width, height, mask } = selection;
  const out: number[] = [];
  const at = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) out.push(x, y, x + 1, y);
      if (!at(x, y + 1)) out.push(x, y + 1, x + 1, y + 1);
      if (!at(x - 1, y)) out.push(x, y, x, y + 1);
      if (!at(x + 1, y)) out.push(x + 1, y, x + 1, y + 1);
    }
  }
  return Float32Array.from(out);
}

/** A project-sized canvas kept in sync with a cel, reusing one ImageData. */
export class CelSurface {
  readonly canvas = document.createElement('canvas');
  readonly context: CanvasRenderingContext2D;
  private readonly image: ImageData;

  constructor(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.context = ctx;
    this.image = ctx.createImageData(width, height);
  }

  /** Copies the cel's pixels; null clears the surface (empty cel). */
  upload(cel: Cel | null): void {
    if (cel) this.image.data.set(cel.data);
    else this.image.data.fill(0);
    this.context.putImageData(this.image, 0, 0);
  }

  /** Draws the composite and paints a translucent tint over its opaque pixels (onion skin). */
  uploadTinted(cel: Cel, tint: string): void {
    this.upload(cel);
    this.context.save();
    this.context.globalCompositeOperation = 'source-atop';
    this.context.fillStyle = tint;
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.restore();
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
  /** Layers composited at image size on a transparent canvas, so blend modes never mix with the checkerboard. */
  private stack: CelSurface;
  /** Tinted composites of neighbor frames, keyed "index:before|after". */
  private onionCache = new Map<string, CelSurface>();
  private checker: CanvasPattern | null = null;
  /** Floating pixels uploaded once per image (they change only on move/flip/rotate). */
  private floatingCache: { image: FloatingImage; surface: CelSurface } | null = null;
  /** Outline segments per selection or floating image. */
  private edgeCache = new WeakMap<object, Float32Array>();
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
    this.stack = new CelSurface(editor.project.width, editor.project.height);
    editor.subscribe((kind) => this.onChange(kind));
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private onChange(kind: ChangeKind): void {
    if (kind === 'project') {
      this.layers.clear();
      this.onionCache.clear();
      this.overlaySurface = new CelSurface(this.editor.project.width, this.editor.project.height);
      this.stack = new CelSurface(this.editor.project.width, this.editor.project.height);
    }
    if (kind === 'pixels') this.dirtyActive = true;
    if (kind === 'project' || kind === 'structure' || kind === 'selection') this.dirtyAll = true;
    // Any committed change may alter a frame shown as onion skin.
    if (kind === 'structure' || kind === 'history') this.onionCache.clear();
    const redraws: ChangeKind[] = [
      'pixels',
      'project',
      'structure',
      'selection',
      'view',
      'onion',
      'playback',
      'region',
    ];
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

    // Tile mode repeats the image 3x3 around the real one (in the middle).
    const tiles: [number, number][] = editor.tileMode
      ? [-1, 0, 1].flatMap((ty) => [-1, 0, 1].map((tx): [number, number] => [x + tx * width, y + ty * height]))
      : [[x, y]];
    const area = editor.tileMode
      ? { x: x - width, y: y - height, w: width * 3, h: height * 3 }
      : { x, y, w: width, h: height };

    // Checkerboard anchored to the image so it does not slide while panning.
    const pattern = this.checkerPattern();
    if (pattern) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = pattern;
      ctx.fillRect(area.x - x, area.y - y, area.w, area.h);
      ctx.restore();
    }

    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    if (!editor.reference?.above) this.drawReference(x, y, width, height);
    this.drawOnion(x, y, width, height);
    this.composeStack();
    ctx.globalAlpha = 1;
    for (const [tx, ty] of tiles) {
      ctx.drawImage(this.stack.canvas, tx, ty, width, height);
      if (editor.overlayActive) ctx.drawImage(this.overlaySurface.canvas, tx, ty, width, height);
    }
    if (editor.reference?.above) this.drawReference(x, y, width, height);
    if (editor.tileMode) {
      // A light veil on the copies so the real canvas stands out.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      for (const [tx, ty] of tiles) if (tx !== x || ty !== y) ctx.fillRect(tx, ty, width, height);
    }
    ctx.restore();

    if (editor.showGrid && zoom >= GRID_MIN_ZOOM) this.drawGrid(x, y, width, height, zoom);
    this.drawSymmetryAxes(x, y, width, height, zoom);
    this.drawSelectionOutline(x, y, zoom);

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 0.5, y - 0.5, width + 1, height + 1);
  }

  /** Reference image fitted inside the canvas (keeping its proportions), with its opacity. */
  private drawReference(x: number, y: number, width: number, height: number): void {
    const ref = this.editor.reference;
    if (!ref?.visible) return;
    const { ctx } = this;
    const scale = Math.min(width / ref.image.width, height / ref.image.height);
    const w = ref.image.width * scale;
    const h = ref.image.height * scale;
    ctx.save();
    ctx.globalAlpha = ref.opacity;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(ref.image, x + (width - w) / 2, y + (height - h) / 2, w, h);
    ctx.restore();
  }

  /** Visible layers, bottom to top, with opacity and blend mode, at image size. */
  private composeStack(): void {
    const { editor } = this;
    const sctx = this.stack.context;
    sctx.save();
    sctx.clearRect(0, 0, editor.project.width, editor.project.height);
    for (const layer of editor.project.layers) {
      if (!layer.visible) continue;
      const surface = this.layers.get(layer.id);
      if (!surface) continue;
      sctx.globalAlpha = layer.opacity;
      sctx.globalCompositeOperation = COMPOSITE[layer.blendMode];
      if (layer.id === editor.activeLayerId) {
        const offset = editor.moveOffset;
        sctx.drawImage(surface.canvas, offset?.dx ?? 0, offset?.dy ?? 0);
        this.drawFloating(sctx);
      } else {
        sctx.drawImage(surface.canvas, 0, 0);
      }
    }
    sctx.restore();
  }

  /** Floating pixels (moved selection, paste) over the active layer, with its opacity and mode. */
  private drawFloating(target: CanvasRenderingContext2D): void {
    const floating = this.editor.floating?.image;
    if (!floating) return;
    if (this.floatingCache?.image !== floating) {
      const surface = new CelSurface(floating.image.width, floating.image.height);
      // Only masked pixels show; the rest of the bounds stays transparent.
      const masked = { ...floating.image, data: new Uint8ClampedArray(floating.image.data) };
      floating.mask.forEach((m, i) => {
        if (!m) masked.data.fill(0, i * 4, i * 4 + 4);
      });
      surface.upload(masked);
      this.floatingCache = { image: floating, surface };
    }
    target.drawImage(this.floatingCache.surface.canvas, floating.x, floating.y);
  }

  /** Dashed black-and-white outline ("marching ants", static) around the selection. */
  private drawSelectionOutline(x: number, y: number, zoom: number): void {
    const { editor, ctx } = this;
    const key: object | null = editor.floating?.image ?? editor.selectionPreview ?? editor.selection;
    const selection = editor.visibleSelection;
    if (!key || !selection) return;
    let edges = this.edgeCache.get(key);
    if (!edges) {
      edges = selectionEdges(selection);
      this.edgeCache.set(key, edges);
    }
    ctx.beginPath();
    for (let i = 0; i < edges.length; i += 4) {
      ctx.moveTo(x + (edges[i] ?? 0) * zoom + 0.5, y + (edges[i + 1] ?? 0) * zoom + 0.5);
      ctx.lineTo(x + (edges[i + 2] ?? 0) * zoom + 0.5, y + (edges[i + 3] ?? 0) * zoom + 0.5);
    }
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Symmetry axes as thin orange lines while symmetry is on. */
  private drawSymmetryAxes(x: number, y: number, width: number, height: number, zoom: number): void {
    const { mode, axisX2, axisY2 } = this.editor.symmetry;
    if (mode === 'none') return;
    const { ctx } = this;
    ctx.strokeStyle = SYMMETRY_COLOR;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (mode === 'x' || mode === 'both') {
      const ax = Math.round(x + (axisX2 / 2) * zoom) + 0.5;
      ctx.moveTo(ax, y);
      ctx.lineTo(ax, y + height);
    }
    if (mode === 'y' || mode === 'both') {
      const ay = Math.round(y + (axisY2 / 2) * zoom) + 0.5;
      ctx.moveTo(x, ay);
      ctx.lineTo(x + width, ay);
    }
    ctx.stroke();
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
