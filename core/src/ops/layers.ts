import type { Command } from '../history/history';
import type { Cel, Layer, Project } from '../model';
import { cloneCel } from '../pixels';
import { makeCommand } from './command';

/** Next layer id ("l1", "l2"…): one more than the largest in use, so existing ids never change. */
export function nextLayerId(project: Project): string {
  const max = project.layers.reduce((m, layer) => Math.max(m, Number(layer.id.slice(1)) || 0), 0);
  return `l${max + 1}`;
}

function layerIndex(project: Project, layerId: string): number {
  const index = project.layers.findIndex((layer) => layer.id === layerId);
  if (index < 0) throw new RangeError(`La capa "${layerId}" no existe`);
  return index;
}

function insertLayer(project: Project, index: number, layer: Layer, cels: Map<number, Cel>): void {
  project.layers.splice(index, 0, layer);
  for (const frame of project.frames) {
    const cel = cels.get(frame.id);
    if (cel) frame.cels[layer.id] = cel;
  }
}

/**
 * Removes a layer and returns its cels as they are now. Commands keep these
 * very objects to put back, because cels painted after the command ran (and
 * the pixel commands pointing at them) must survive undo and redo.
 */
function takeLayer(project: Project, layerId: string): Map<number, Cel> {
  project.layers.splice(layerIndex(project, layerId), 1);
  const cels = new Map<number, Cel>();
  for (const frame of project.frames) {
    const cel = frame.cels[layerId];
    if (cel) cels.set(frame.id, cel);
    frame.cels = Object.fromEntries(Object.entries(frame.cels).filter(([id]) => id !== layerId));
  }
  return cels;
}

/** Adds an empty layer at `index` (0 = bottom). Returns the command and the new layer. */
export function addLayer(project: Project, index: number, name?: string): { command: Command; layer: Layer } {
  const id = nextLayerId(project);
  const layer: Layer = {
    id,
    name: name ?? `Capa ${id.slice(1)}`,
    visible: true,
    opacity: 1,
    locked: false,
    blendMode: 'normal',
  };
  const at = Math.max(0, Math.min(index, project.layers.length));
  let cels = new Map<number, Cel>();
  const command = makeCommand(
    'Nueva capa',
    () => insertLayer(project, at, layer, cels),
    () => {
      cels = takeLayer(project, id);
    },
  );
  return { command, layer };
}

/** Removes a layer and its cels. The project must keep at least one layer. */
export function removeLayer(project: Project, layerId: string): Command {
  if (project.layers.length <= 1) throw new RangeError('El proyecto necesita al menos una capa');
  const index = layerIndex(project, layerId);
  const layer = project.layers[index] as Layer;
  let cels = new Map<number, Cel>();
  return makeCommand(
    'Borrar capa',
    () => {
      cels = takeLayer(project, layerId);
    },
    () => insertLayer(project, index, layer, cels),
  );
}

/** Copies a layer (properties and pixels of every frame) right above it. */
export function duplicateLayer(project: Project, layerId: string): { command: Command; layer: Layer } {
  const index = layerIndex(project, layerId);
  const source = project.layers[index] as Layer;
  const id = nextLayerId(project);
  const layer: Layer = { ...source, id, name: `${source.name} copia` };
  let cels = new Map<number, Cel>();
  for (const frame of project.frames) {
    const cel = frame.cels[layerId];
    if (cel) cels.set(frame.id, cloneCel(cel));
  }
  const command = makeCommand(
    'Duplicar capa',
    () => insertLayer(project, index + 1, layer, cels),
    () => {
      cels = takeLayer(project, id);
    },
  );
  return { command, layer };
}

/** Moves the layer at position `from` to position `to` (0 = bottom). */
export function moveLayer(project: Project, from: number, to: number): Command {
  const count = project.layers.length;
  if (from < 0 || from >= count || to < 0 || to >= count) throw new RangeError('Posición de capa fuera de rango');
  const move = (a: number, b: number) => () => {
    const [layer] = project.layers.splice(a, 1);
    if (layer) project.layers.splice(b, 0, layer);
  };
  return makeCommand('Mover capa', move(from, to), move(to, from));
}

export type LayerChanges = Partial<Omit<Layer, 'id'>>;

/** Changes name, visibility, opacity or lock. Returns null if nothing would change. */
export function setLayerProps(project: Project, layerId: string, changes: LayerChanges): Command | null {
  const layer = project.layers[layerIndex(project, layerId)] as Layer;
  if (changes.opacity !== undefined && !(changes.opacity >= 0 && changes.opacity <= 1)) {
    throw new RangeError('La opacidad va de 0 a 1');
  }
  const keys = (Object.keys(changes) as (keyof LayerChanges)[]).filter((k) => changes[k] !== layer[k]);
  if (keys.length === 0) return null;
  const before: LayerChanges = {};
  const after: LayerChanges = {};
  for (const key of keys) {
    Object.assign(before, { [key]: layer[key] });
    Object.assign(after, { [key]: changes[key] });
  }
  const label =
    keys.length === 1 && keys[0] === 'visible'
      ? 'Visibilidad de capa'
      : keys[0] === 'locked'
        ? 'Bloqueo de capa'
        : keys[0] === 'opacity'
          ? 'Opacidad de capa'
          : 'Propiedades de capa';
  return makeCommand(
    label,
    () => Object.assign(layer, after),
    () => Object.assign(layer, before),
  );
}
