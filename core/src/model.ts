/** Version of the pixproj format written by this library. */
export const FORMAT_VERSION = 2;

export const MIN_CANVAS_SIZE = 1;
export const MAX_CANVAS_SIZE = 512;

/** Pixel data of one cel: RGBA, 4 bytes per pixel, row by row. */
export interface Cel {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** How a layer mixes with the layers below it. Version 2 of the format. */
export const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'lighten',
  'darken',
  'add',
  'difference',
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

export interface Layer {
  /** Short, stable id such as "l1". Used in PNG file names. */
  id: string;
  name: string;
  visible: boolean;
  /** 0 to 1. */
  opacity: number;
  locked: boolean;
  blendMode: BlendMode;
}

export interface Frame {
  /** Non-negative integer, unique within the project. */
  id: number;
  /** Milliseconds. */
  duration: number;
  /** layerId -> pixels. A missing layer means an empty (transparent) cel. */
  cels: Record<string, Cel>;
}

export type TagDirection = 'forward' | 'pingpong';

export interface Tag {
  name: string;
  /** Index of the first frame (inclusive). */
  from: number;
  /** Index of the last frame (inclusive). */
  to: number;
  direction: TagDirection;
}

/** A project in memory, with the pixels of every cel already decoded. */
export interface Project {
  version: typeof FORMAT_VERSION;
  name: string;
  width: number;
  height: number;
  fps: number;
  /** Colors as "#RRGGBBAA". */
  palette: string[];
  layers: Layer[];
  frames: Frame[];
  tags: Tag[];
  metadata: Record<string, unknown>;
}
