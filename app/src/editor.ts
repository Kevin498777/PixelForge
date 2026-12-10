// Editor state shared by tools, rendering and UI. Holds no DOM.
import {
  createCel,
  extractSelection,
  floatingSelection,
  floatingWrites,
  hexToPacked,
  History,
  isSelectionEmpty,
  PixelRecorder,
  type Cel,
  type Command,
  type CustomBrush,
  type DitherPattern,
  type FloatingImage,
  type GradientKind,
  type Frame,
  type Layer,
  type PackedColor,
  type PaintOptions,
  type Project,
  type Selection,
  type Symmetry,
} from '@pixelforge/core';
import type { Viewport } from './viewport';

export type ToolId =
  | 'pencil'
  | 'eraser'
  | 'fill'
  | 'eyedropper'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'gradient'
  | 'shade'
  | 'text'
  | 'move'
  | 'select'
  | 'lasso'
  | 'wand';

/** Tools that keep floating pixels alive (they can move them). */
const KEEPS_FLOATING: readonly ToolId[] = ['select', 'lasso', 'wand', 'move', 'text'];

export interface ToolOptions {
  /** Brush size 1-8 (pencil, eraser, line and shape outlines). */
  size: number;
  /** Rectangle and ellipse: filled or outline. */
  filled: boolean;
  /** Paint bucket: 0-255. */
  tolerance: number;
  contiguous: boolean;
  /** Pencil at size 1: removes L-shaped corners. */
  pixelPerfect: boolean;
  /** Stylus pressure scales the square brush from 1 px up to `size`. */
  pressure: boolean;
  dither: DitherPattern;
  /** 0-1, for Bayer patterns. */
  ditherDensity: number;
  alphaLock: boolean;
  onlyExisting: boolean;
  gradientKind: GradientKind;
  /** Lasso: freehand path or polygon corners clicked one by one. */
  lassoMode: 'free' | 'polygon';
  /** Text tool: integer scale of the pixel font. */
  textScale: number;
}

/** Image shown over or under the canvas to draw from. Only on screen: never saved nor exported. */
export interface ReferenceImage {
  image: CanvasImageSource & { width: number; height: number };
  name: string;
  opacity: number;
  above: boolean;
  visible: boolean;
}

/**
 * Pixels lifted from the active cel (moved selection, paste, transform).
 * They float over the layer until dropped; the recorder holds the lift so
 * lift + drop become one undo step.
 */
export interface Floating {
  image: FloatingImage;
  recorder: PixelRecorder;
  label: string;
}

export interface OnionSkin {
  enabled: boolean;
  before: number;
  after: number;
  /** Opacity of the nearest frame; farther frames fade out. */
  opacity: number;
}

/**
 * What changed, so each view redraws only what it shows.
 * - pixels: pixels of the active cel (live drawing, previews).
 * - structure: layers, frames, tags or their properties.
 * - selection: active layer or frame.
 */
export type ChangeKind =
  | 'pixels'
  | 'structure'
  | 'selection'
  | 'view'
  | 'colors'
  | 'tool'
  | 'history'
  | 'project'
  | 'onion'
  | 'playback'
  | 'region'
  | 'status';

export type ColorSlot = 'primary' | 'secondary';

export class Editor {
  project: Project;
  readonly history = new History();
  /** Index into project.frames. */
  frameIndex = 0;
  activeLayerId: string;
  /** Inclusive range of frames picked with Shift+click, used to create tags. */
  frameRange: { from: number; to: number } | null = null;
  /** Transient layer for previews (line and shapes while dragging). */
  overlay: Cel;
  overlayActive = false;
  /** Offset shown while the move tool is dragging. */
  moveOffset: { dx: number; dy: number } | null = null;

  primary: PackedColor = hexToPacked('#000000FF');
  secondary: PackedColor = hexToPacked('#FFFFFFFF');
  /** Slot edited by the color panel. */
  activeSlot: ColorSlot = 'primary';
  tool: ToolId = 'pencil';
  options: ToolOptions = {
    size: 1,
    filled: false,
    tolerance: 0,
    contiguous: true,
    pixelPerfect: false,
    pressure: false,
    dither: 'none',
    ditherDensity: 0.5,
    alphaLock: false,
    onlyExisting: false,
    gradientKind: 'linear',
    lassoMode: 'free',
    textScale: 1,
  };
  /** Bounding box [x0, y0, x1, y1] (inclusive) of active-cel pixels written since the last 'pixels' event was handled. */
  private dirtyBox: [number, number, number, number] | null = null;
  /** Pressure of the pointer that is painting, 0-1 (1 for mouse and touch). Set by the canvas input. */
  pointerPressure = 1;
  /** Custom brush for pencil, eraser and line; null = the square brush of `options.size`. */
  customBrush: CustomBrush | null = null;
  /** Tile mode: the canvas is shown 3x3 and painting wraps around the edges. */
  tileMode = false;
  reference: ReferenceImage | null = null;
  /** Set by the app: asks the person for text to place at image pixel (x, y) (text tool). */
  requestText: ((x: number, y: number) => void) | null = null;
  symmetry: Symmetry;
  /** Selected pixels of the canvas (marquee), or null when nothing is selected. */
  selection: Selection | null = null;
  /** Selection shown while a rectangle is being dragged, before it is applied. */
  selectionPreview: Selection | null = null;
  floating: Floating | null = null;
  onion: OnionSkin = { enabled: false, before: 1, after: 1, opacity: 0.35 };
  showGrid = true;
  /** True while the animation plays (set by Player). Onion skin is hidden meanwhile. */
  playing = false;
  viewport: Viewport = { zoom: 8, x: 0, y: 0 };
  /** Last message for the status bar. */
  statusMessage = '';

  /** History position of the last save; a fresh object means "never saved" (no position matches it). */
  private savedMarker: unknown = null;
  private readonly listeners = new Set<(kind: ChangeKind) => void>();

  constructor(project: Project) {
    this.project = project;
    this.activeLayerId = Editor.topLayerId(project);
    this.overlay = createCel(project.width, project.height);
    this.symmetry = { mode: 'none', axisX2: project.width, axisY2: project.height };
  }

  private static topLayerId(project: Project): string {
    const layer = project.layers[project.layers.length - 1];
    if (!layer) throw new Error('El proyecto no tiene capas');
    return layer.id;
  }

  subscribe(listener: (kind: ChangeKind) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(kind: ChangeKind): void {
    for (const listener of this.listeners) listener(kind);
  }

  // --- Selection ------------------------------------------------------------

  get frame(): Frame {
    const frame = this.project.frames[this.frameIndex];
    if (!frame) throw new Error('Frame activo fuera de rango');
    return frame;
  }

  get layer(): Layer {
    const layer = this.project.layers.find((l) => l.id === this.activeLayerId);
    if (!layer) throw new Error('Capa activa inexistente');
    return layer;
  }

  /** Pixels of the active cel, or null if it is empty (never painted). */
  get activeCel(): Cel | null {
    return this.frame.cels[this.activeLayerId] ?? null;
  }

  /**
   * The cel tools may paint on. Null (with a status message) if the layer is
   * hidden or locked. Creates the cel if it is empty: an empty cel and a
   * missing one are the same thing for the file format, so this needs no undo.
   */
  editableCel(): Cel | null {
    const layer = this.layer;
    if (!layer.visible) {
      this.notify(`La capa "${layer.name}" está oculta`);
      return null;
    }
    if (layer.locked) {
      this.notify(`La capa "${layer.name}" está bloqueada`);
      return null;
    }
    const existing = this.frame.cels[layer.id];
    if (existing) return existing;
    const cel = createCel(this.project.width, this.project.height);
    this.frame.cels[layer.id] = cel;
    return cel;
  }

  selectFrame(index: number, extendRange = false): void {
    this.dropFloating();
    const clamped = Math.max(0, Math.min(index, this.project.frames.length - 1));
    this.frameRange = extendRange
      ? { from: Math.min(this.frameIndex, clamped), to: Math.max(this.frameIndex, clamped) }
      : null;
    if (!extendRange) this.frameIndex = clamped;
    this.emit('selection');
  }

  selectLayer(layerId: string): void {
    if (!this.project.layers.some((l) => l.id === layerId)) return;
    this.dropFloating();
    this.activeLayerId = layerId;
    this.emit('selection');
  }

  /** Keeps the active frame and layer valid after layers or frames change (including undo). */
  private clampSelection(): void {
    if (this.frameIndex >= this.project.frames.length) this.frameIndex = this.project.frames.length - 1;
    if (!this.project.layers.some((l) => l.id === this.activeLayerId)) {
      this.activeLayerId = Editor.topLayerId(this.project);
    }
    const range = this.frameRange;
    if (range && range.to >= this.project.frames.length) this.frameRange = null;
  }

  // --- Project and history ----------------------------------------------------

  /** Replaces the whole project (new or opened). Clears the history. */
  setProject(project: Project): void {
    this.floating = null;
    this.selection = null;
    this.selectionPreview = null;
    this.symmetry = { ...this.symmetry, axisX2: project.width, axisY2: project.height };
    this.project = project;
    this.frameIndex = 0;
    this.frameRange = null;
    this.activeLayerId = Editor.topLayerId(project);
    this.overlay = createCel(project.width, project.height);
    this.history.clear();
    this.savedMarker = null;
    this.emit('project');
  }

  /** Records a change that is already applied (pixel strokes). */
  commit(command: Command | null): void {
    if (!command) return;
    this.dropFloating();
    this.history.push(command);
    this.emit('history');
  }

  /** Applies a structural command (layers, frames, tags) and records it. */
  run(command: Command | null): void {
    if (!command) return;
    this.dropFloating();
    command.redo();
    this.history.push(command);
    this.afterStructureChange();
  }

  undo(): void {
    // Undoing while pixels float first drops them, so undo cancels the move/paste.
    this.dropFloating();
    if (this.history.undo()) this.afterStructureChange();
  }

  redo(): void {
    this.dropFloating();
    if (this.history.redo()) this.afterStructureChange();
  }

  private afterStructureChange(): void {
    this.clampSelection();
    // Canvas resized or image scaled (or undone): size-bound state starts over.
    if (this.overlay.width !== this.project.width || this.overlay.height !== this.project.height) {
      this.overlay = createCel(this.project.width, this.project.height);
      this.selection = null;
      this.selectionPreview = null;
      this.symmetry = { ...this.symmetry, axisX2: this.project.width, axisY2: this.project.height };
      this.emit('project');
    }
    this.emit('structure');
    this.emit('pixels');
    this.emit('history');
  }

  get dirty(): boolean {
    return this.history.current !== this.savedMarker;
  }

  markSaved(): void {
    this.savedMarker = this.history.current;
    this.emit('history');
  }

  /** A tool wrote this pixel of the active cel: the renderer uploads only the changed area. */
  touchPixel(index: number): void {
    const width = this.project.width;
    const x = index % width;
    const y = (index - x) / width;
    const box = this.dirtyBox;
    if (!box) this.dirtyBox = [x, y, x, y];
    else {
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
  }

  /** The area written since the last call, or null if pixels changed some other way (then all may have changed). */
  takeDirtyBox(): [number, number, number, number] | null {
    const box = this.dirtyBox;
    this.dirtyBox = null;
    return box;
  }

  /** Marks the project as having changes not saved to a file (e.g. recovered from the autosave). */
  markUnsaved(): void {
    this.savedMarker = {};
    this.emit('history');
  }

  notify(message: string): void {
    this.statusMessage = message;
    this.emit('status');
  }

  // --- Colors, tools, view ----------------------------------------------------

  colorFor(slot: ColorSlot): PackedColor {
    return slot === 'primary' ? this.primary : this.secondary;
  }

  setColor(slot: ColorSlot, color: PackedColor): void {
    if (slot === 'primary') this.primary = color;
    else this.secondary = color;
    this.emit('colors');
  }

  swapColors(): void {
    [this.primary, this.secondary] = [this.secondary, this.primary];
    this.emit('colors');
  }

  setTool(tool: ToolId): void {
    // Selection tools keep floating pixels so they can still be moved.
    if (!KEEPS_FLOATING.includes(tool)) this.dropFloating();
    if (this.tool !== tool) {
      this.selectionPreview = null;
      this.emit('region');
    }
    this.tool = tool;
    this.emit('tool');
  }

  setOptions(changes: Partial<ToolOptions>): void {
    this.options = { ...this.options, ...changes };
    this.emit('tool');
  }

  setOnion(changes: Partial<OnionSkin>): void {
    this.onion = { ...this.onion, ...changes };
    this.emit('onion');
  }

  setSymmetry(changes: Partial<Symmetry>): void {
    this.symmetry = { ...this.symmetry, ...changes };
    this.emit('view');
    this.emit('tool');
  }

  /** Painting filters for the current tool. The eraser ignores the alpha masks. */
  paintOptions(erase = false): PaintOptions {
    const { dither, ditherDensity, alphaLock, onlyExisting } = this.options;
    return {
      symmetry: this.symmetry,
      dither,
      ditherDensity,
      alphaLock: erase ? false : alphaLock,
      onlyExisting: erase ? false : onlyExisting,
      wrap: this.tileMode,
    };
  }

  // --- Selection and floating pixels -------------------------------------------

  /** True if canvas pixel (x, y) is selected, or there is no selection (everything is paintable). */
  inSelection(index: number): boolean {
    return !this.selection || this.selection.mask[index] === 1;
  }

  setSelection(selection: Selection | null): void {
    this.dropFloating();
    this.selection = selection && !isSelectionEmpty(selection) ? selection : null;
    this.selectionPreview = null;
    this.emit('region');
  }

  /** The selection outline to show: the floating pixels' shape, a rectangle being dragged, or the selection. */
  get visibleSelection(): Selection | null {
    if (this.floating) return floatingSelection(this.floating.image, this.project.width, this.project.height);
    return this.selectionPreview ?? this.selection;
  }

  /**
   * Lifts the selected pixels of the active cel into floating pixels,
   * clearing them underneath. Returns false if there is nothing to lift.
   */
  liftSelection(label: string): boolean {
    if (this.floating) return true;
    if (!this.selection) return false;
    const cel = this.editableCel();
    if (!cel) return false;
    const image = extractSelection(cel, this.selection);
    if (!image) return false;
    const recorder = new PixelRecorder(cel);
    this.selection.mask.forEach((selected, index) => {
      if (selected) recorder.setIndex(index, 0);
    });
    this.floating = { image, recorder, label };
    this.emit('pixels');
    this.emit('region');
    return true;
  }

  /** Starts floating pixels that were not lifted from this cel (paste). */
  startFloating(image: FloatingImage, label: string): boolean {
    this.dropFloating();
    const cel = this.editableCel();
    if (!cel) return false;
    this.floating = { image, recorder: new PixelRecorder(cel), label };
    this.emit('pixels');
    this.emit('region');
    return true;
  }

  /** Replaces the floating image (move, flip, rotate). */
  updateFloating(image: FloatingImage): void {
    if (!this.floating) return;
    this.floating = { ...this.floating, image };
    this.emit('pixels');
    this.emit('region');
  }

  /**
   * Writes floating pixels into their cel and records lift + drop as one undo
   * step. With `discard`, the pixels are thrown away (cut, delete).
   */
  dropFloating(discard = false): void {
    const floating = this.floating;
    if (!floating) return;
    this.floating = null;
    const { cel } = floating.recorder;
    if (!discard) {
      for (const [index, color] of floatingWrites(floating.image, cel.width, cel.height)) {
        floating.recorder.setIndex(index, color);
      }
      this.selection = floatingSelection(floating.image, cel.width, cel.height);
      if (isSelectionEmpty(this.selection)) this.selection = null;
    }
    const command = floating.recorder.commit(floating.label);
    if (command) {
      this.history.push(command);
      this.emit('history');
    }
    this.emit('pixels');
    this.emit('region');
  }

  setViewport(viewport: Viewport): void {
    this.viewport = viewport;
    this.emit('view');
  }
}
