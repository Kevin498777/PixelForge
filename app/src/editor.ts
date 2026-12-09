// Editor state shared by tools, rendering and UI. Holds no DOM.
import {
  createCel,
  hexToPacked,
  History,
  type Cel,
  type Command,
  type Frame,
  type Layer,
  type PackedColor,
  type Project,
} from '@pixelforge/core';
import type { Viewport } from './viewport';

export type ToolId = 'pencil' | 'eraser' | 'fill' | 'eyedropper' | 'line' | 'rect' | 'ellipse' | 'move';

export interface ToolOptions {
  /** Brush size 1-8 (pencil, eraser, line and shape outlines). */
  size: number;
  /** Rectangle and ellipse: filled or outline. */
  filled: boolean;
  /** Paint bucket: 0-255. */
  tolerance: number;
  contiguous: boolean;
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
  options: ToolOptions = { size: 1, filled: false, tolerance: 0, contiguous: true };
  onion: OnionSkin = { enabled: false, before: 1, after: 1, opacity: 0.35 };
  showGrid = true;
  /** True while the animation plays (set by Player). Onion skin is hidden meanwhile. */
  playing = false;
  viewport: Viewport = { zoom: 8, x: 0, y: 0 };
  /** Last message for the status bar. */
  statusMessage = '';

  private savedMarker: Command | null = null;
  private readonly listeners = new Set<(kind: ChangeKind) => void>();

  constructor(project: Project) {
    this.project = project;
    this.activeLayerId = Editor.topLayerId(project);
    this.overlay = createCel(project.width, project.height);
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
    const clamped = Math.max(0, Math.min(index, this.project.frames.length - 1));
    this.frameRange = extendRange
      ? { from: Math.min(this.frameIndex, clamped), to: Math.max(this.frameIndex, clamped) }
      : null;
    if (!extendRange) this.frameIndex = clamped;
    this.emit('selection');
  }

  selectLayer(layerId: string): void {
    if (!this.project.layers.some((l) => l.id === layerId)) return;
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
    this.history.push(command);
    this.emit('history');
  }

  /** Applies a structural command (layers, frames, tags) and records it. */
  run(command: Command | null): void {
    if (!command) return;
    command.redo();
    this.history.push(command);
    this.afterStructureChange();
  }

  undo(): void {
    if (this.history.undo()) this.afterStructureChange();
  }

  redo(): void {
    if (this.history.redo()) this.afterStructureChange();
  }

  private afterStructureChange(): void {
    this.clampSelection();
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

  setViewport(viewport: Viewport): void {
    this.viewport = viewport;
    this.emit('view');
  }
}
