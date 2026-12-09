// Editor state shared by tools, rendering and UI. Holds no DOM.
import {
  createCel,
  hexToPacked,
  History,
  type Cel,
  type Command,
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

/** What changed, so each view redraws only what it shows. */
export type ChangeKind = 'pixels' | 'view' | 'colors' | 'tool' | 'history' | 'project';

export type ColorSlot = 'primary' | 'secondary';

export class Editor {
  project: Project;
  /** The only cel edited in Phase 1: first frame, first layer. */
  cel: Cel;
  readonly history = new History();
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
  showGrid = true;
  viewport: Viewport = { zoom: 8, x: 0, y: 0 };

  private savedMarker: Command | null = null;
  private readonly listeners = new Set<(kind: ChangeKind) => void>();

  constructor(project: Project) {
    this.project = project;
    this.cel = Editor.mainCel(project);
    this.overlay = createCel(project.width, project.height);
  }

  /** Phase 1 edits a single cel. An empty (omitted) cel is created so there is something to draw on. */
  private static mainCel(project: Project): Cel {
    const frame = project.frames[0];
    const layer = project.layers[0];
    if (!frame || !layer) throw new Error('El proyecto no tiene frames o capas');
    const existing = frame.cels[layer.id];
    if (existing) return existing;
    const cel = createCel(project.width, project.height);
    frame.cels[layer.id] = cel;
    return cel;
  }

  subscribe(listener: (kind: ChangeKind) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(kind: ChangeKind): void {
    for (const listener of this.listeners) listener(kind);
  }

  /** Replaces the whole project (new or opened). Clears the history. */
  setProject(project: Project): void {
    this.project = project;
    this.cel = Editor.mainCel(project);
    this.overlay = createCel(project.width, project.height);
    this.history.clear();
    this.savedMarker = null;
    this.emit('project');
  }

  /** Records an applied change (or nothing, if the tool changed no pixel). */
  commit(command: Command | null): void {
    if (!command) return;
    this.history.push(command);
    this.emit('history');
  }

  undo(): void {
    if (this.history.undo()) {
      this.emit('pixels');
      this.emit('history');
    }
  }

  redo(): void {
    if (this.history.redo()) {
      this.emit('pixels');
      this.emit('history');
    }
  }

  get dirty(): boolean {
    return this.history.current !== this.savedMarker;
  }

  markSaved(): void {
    this.savedMarker = this.history.current;
    this.emit('history');
  }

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

  setViewport(viewport: Viewport): void {
    this.viewport = viewport;
    this.emit('view');
  }
}
