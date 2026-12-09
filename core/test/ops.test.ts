import { describe, expect, it } from 'vitest';
import {
  addFrame,
  addLayer,
  addTag,
  createCel,
  createProject,
  duplicateFrame,
  duplicateLayer,
  History,
  moveFrame,
  moveLayer,
  PixelRecorder,
  readPacked,
  removeFrame,
  removeLayer,
  removeTag,
  setFrameDuration,
  setLayerProps,
  setProjectFps,
  updateTag,
  type Command,
  type Project,
} from '../src';

function setup(): { project: Project; history: History; run: (command: Command | null) => void } {
  const project = createProject({ name: 'Ops', width: 2, height: 2, fps: 10 });
  const history = new History();
  const run = (command: Command | null): void => {
    if (!command) return;
    command.redo();
    history.push(command);
  };
  return { project, history, run };
}

const snapshot = (project: Project): string =>
  JSON.stringify({
    layers: project.layers,
    frames: project.frames.map((f) => ({ id: f.id, duration: f.duration, cels: Object.keys(f.cels) })),
    tags: project.tags,
    fps: project.fps,
  });

describe('capas', () => {
  it('agrega capas con ids nuevos y las deshace', () => {
    const { project, history, run } = setup();
    const before = snapshot(project);
    run(addLayer(project, 1).command);
    run(addLayer(project, 0, 'Fondo').command);
    expect(project.layers.map((l) => l.id)).toEqual(['l3', 'l1', 'l2']);
    expect(project.layers[0]?.name).toBe('Fondo');
    history.undo();
    history.undo();
    expect(snapshot(project)).toBe(before);
  });

  it('el id nuevo es el siguiente al mayor que existe', () => {
    const { project, run } = setup();
    run(addLayer(project, 1).command);
    run(removeLayer(project, 'l2'));
    expect(addLayer(project, 1).layer.id).toBe('l2'); // l2 is free again: the largest id is l1
    run(addLayer(project, 1).command);
    run(addLayer(project, 2).command);
    expect(project.layers.map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
  });

  it('al deshacer un borrado vuelven los mismos píxeles y los trazos viejos siguen funcionando', () => {
    const { project, history, run } = setup();
    run(addLayer(project, 1).command);
    const cel = createCel(2, 2);
    project.frames[0]!.cels['l2'] = cel;
    const recorder = new PixelRecorder(cel);
    recorder.set(0, 0, 0xff0000ff);
    history.push(recorder.commit('Lápiz')!);

    run(removeLayer(project, 'l2'));
    expect(project.frames[0]!.cels['l2']).toBeUndefined();
    history.undo();
    expect(project.frames[0]!.cels['l2']).toBe(cel);
    history.undo(); // the stroke
    expect(readPacked(cel, 0)).toBe(0);
  });

  it('deshacer y rehacer una capa nueva conserva lo pintado después en ella', () => {
    const { project, history, run } = setup();
    run(addLayer(project, 1).command);
    const cel = createCel(2, 2); // what the editor creates when painting an empty cel
    project.frames[0]!.cels['l2'] = cel;
    const recorder = new PixelRecorder(cel);
    recorder.set(1, 1, 0x00ff00ff);
    history.push(recorder.commit('Lápiz')!);

    history.undo();
    history.undo();
    expect(project.frames[0]!.cels['l2']).toBeUndefined();
    history.redo();
    history.redo();
    expect(project.frames[0]!.cels['l2']).toBe(cel);
    expect(readPacked(cel, 3)).toBe(0x00ff00ff);
  });

  it('no deja borrar la última capa', () => {
    const { project } = setup();
    expect(() => removeLayer(project, 'l1')).toThrow(/al menos una capa/);
  });

  it('duplica con copia independiente de los píxeles', () => {
    const { project, run } = setup();
    project.frames[0]!.cels['l1'] = createCel(2, 2);
    const { command, layer } = duplicateLayer(project, 'l1');
    run(command);
    expect(project.layers.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(layer.name).toBe('Capa 1 copia');
    expect(project.frames[0]!.cels['l2']).not.toBe(project.frames[0]!.cels['l1']);
    expect(project.frames[0]!.cels['l2']).toEqual(project.frames[0]!.cels['l1']);
  });

  it('reordena y cambia propiedades con deshacer', () => {
    const { project, history, run } = setup();
    run(addLayer(project, 1).command);
    run(addLayer(project, 2).command);
    run(moveLayer(project, 0, 2));
    expect(project.layers.map((l) => l.id)).toEqual(['l2', 'l3', 'l1']);
    run(setLayerProps(project, 'l1', { visible: false, opacity: 0.5, name: 'Sombra' }));
    expect(project.layers[2]).toMatchObject({ visible: false, opacity: 0.5, name: 'Sombra' });
    history.undo();
    expect(project.layers[2]).toMatchObject({ visible: true, opacity: 1, name: 'Capa 1' });
    history.undo();
    expect(project.layers.map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
  });

  it('setLayerProps devuelve null si no cambia nada y rechaza opacidades inválidas', () => {
    const { project } = setup();
    expect(setLayerProps(project, 'l1', { visible: true })).toBeNull();
    expect(() => setLayerProps(project, 'l1', { opacity: 2 })).toThrow(RangeError);
  });
});

describe('frames', () => {
  it('agrega, duplica, mueve y borra con deshacer completo', () => {
    const { project, history, run } = setup();
    const before = snapshot(project);
    run(addFrame(project, 1).command);
    run(duplicateFrame(project, 0).command);
    expect(project.frames.map((f) => f.id)).toEqual([0, 2, 1]);
    run(moveFrame(project, 0, 2));
    expect(project.frames.map((f) => f.id)).toEqual([2, 1, 0]);
    run(removeFrame(project, 1));
    expect(project.frames.map((f) => f.id)).toEqual([2, 0]);
    for (let i = 0; i < 4; i++) history.undo();
    expect(snapshot(project)).toBe(before);
  });

  it('el frame duplicado copia píxeles y duración', () => {
    const { project, run } = setup();
    project.frames[0]!.duration = 250;
    project.frames[0]!.cels['l1'] = createCel(2, 2);
    run(duplicateFrame(project, 0).command);
    expect(project.frames[1]!.duration).toBe(250);
    expect(project.frames[1]!.cels['l1']).toEqual(project.frames[0]!.cels['l1']);
    expect(project.frames[1]!.cels['l1']).not.toBe(project.frames[0]!.cels['l1']);
  });

  it('no deja borrar el último frame', () => {
    const { project } = setup();
    expect(() => removeFrame(project, 0)).toThrow(/al menos un frame/);
  });

  it('ajusta los tags al insertar y borrar frames', () => {
    const { project, history, run } = setup();
    for (let i = 0; i < 4; i++) run(addFrame(project, 1).command); // 5 frames
    run(addTag(project, { name: 'a', from: 1, to: 2, direction: 'forward' }));
    run(addTag(project, { name: 'b', from: 3, to: 3, direction: 'forward' }));
    run(addFrame(project, 2).command); // inside "a": it grows; "b" shifts
    expect(project.tags.map((t) => [t.from, t.to])).toEqual([
      [1, 3],
      [4, 4],
    ]);
    run(removeFrame(project, 4)); // the only frame of "b": it disappears
    expect(project.tags.map((t) => t.name)).toEqual(['a']);
    history.undo();
    expect(project.tags.map((t) => [t.name, t.from, t.to])).toEqual([
      ['a', 1, 3],
      ['b', 4, 4],
    ]);
  });

  it('duración por frame y FPS global', () => {
    const { project, history, run } = setup();
    run(addFrame(project, 1).command);
    run(setFrameDuration(project, 1, 300));
    expect(project.frames.map((f) => f.duration)).toEqual([100, 300]);
    run(setProjectFps(project, 20));
    expect(project.fps).toBe(20);
    expect(project.frames.map((f) => f.duration)).toEqual([50, 50]);
    history.undo();
    expect(project.frames.map((f) => f.duration)).toEqual([100, 300]);
    expect(project.fps).toBe(10);
    expect(() => setFrameDuration(project, 0, 0)).toThrow(RangeError);
  });
});

describe('tags', () => {
  it('crea, edita y borra tags validando el rango', () => {
    const { project, history, run } = setup();
    run(addFrame(project, 1).command);
    run(addTag(project, { name: 'saltar', from: 0, to: 1, direction: 'forward' }));
    run(updateTag(project, 0, { direction: 'pingpong', name: 'salto' }));
    expect(project.tags[0]).toEqual({ name: 'salto', from: 0, to: 1, direction: 'pingpong' });
    expect(() => updateTag(project, 0, { to: 5 })).toThrow(/no existe/);
    expect(() => addTag(project, { name: ' ', from: 0, to: 0, direction: 'forward' })).toThrow(/nombre/);
    run(removeTag(project, 0));
    expect(project.tags).toEqual([]);
    history.undo();
    history.undo();
    expect(project.tags[0]).toEqual({ name: 'saltar', from: 0, to: 1, direction: 'forward' });
  });
});
