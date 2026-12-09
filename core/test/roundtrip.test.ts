import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addFrame,
  addLayer,
  addTag,
  createCel,
  createProject,
  duplicateFrame,
  projectFromFiles,
  projectToFiles,
  setPixel,
} from '../src';
import { loadProject, nodePngCodec, saveProject } from '../src/node';
import { sampleProject } from './helpers';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'pixproj-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('ida y vuelta en memoria', () => {
  it('produce un proyecto idéntico', () => {
    const project = sampleProject();
    const files = projectToFiles(project, nodePngCodec);
    expect(projectFromFiles(files, nodePngCodec)).toEqual(project);
  });

  it('solo escribe PNG para las celdas presentes', () => {
    const files = projectToFiles(sampleProject(), nodePngCodec);
    expect([...files.keys()].sort()).toEqual([
      'frames/frame000_layerl1.png',
      'frames/frame000_layerl2.png',
      'frames/frame001_layerl1.png',
      'project.json',
    ]);
  });
});

describe('ida y vuelta en disco', () => {
  it('guarda y carga un proyecto idéntico', async () => {
    const dir = await tempDir();
    const project = sampleProject();
    await saveProject(dir, project);
    expect(await loadProject(dir)).toEqual(project);
    expect((await readdir(join(dir, 'frames'))).sort()).toEqual([
      'frame000_layerl1.png',
      'frame000_layerl2.png',
      'frame001_layerl1.png',
    ]);
  });

  it('guardar dos veces da el mismo resultado', async () => {
    const dir = await tempDir();
    await saveProject(dir, sampleProject());
    const loaded = await loadProject(dir);
    await saveProject(dir, loaded);
    expect(await loadProject(dir)).toEqual(loaded);
  });

  it('no guarda las celdas vacías', async () => {
    const dir = await tempDir();
    const project = createProject({ name: 'Vacío', width: 8, height: 8 });
    await saveProject(dir, project);
    expect(await readdir(join(dir, 'frames')).catch(() => [])).toEqual([]);
    const loaded = await loadProject(dir);
    expect(loaded.frames[0]?.cels).toEqual({});
    expect({ ...loaded, frames: [] }).toEqual({ ...project, frames: [] });
  });
});

describe('varias capas y frames', () => {
  it('ida y vuelta de 3 capas y 4 frames hechos con las operaciones', async () => {
    const project = createProject({ name: 'Animación', width: 6, height: 5, fps: 10 });
    const run = (command: { redo(): void }): void => command.redo();
    run(addLayer(project, 1).command);
    run(addLayer(project, 2, 'Arriba').command);
    run(addFrame(project, 1).command);
    run(duplicateFrame(project, 1).command);
    run(addFrame(project, 3).command);
    run(addTag(project, { name: 'caminar', from: 1, to: 3, direction: 'pingpong' }));
    // Paint a different pixel per frame and layer; frame 3 / layer l2 stays empty.
    project.frames.forEach((frame, f) =>
      project.layers.forEach((layer, l) => {
        if (f === 3 && layer.id === 'l2') return;
        const cel = createCel(6, 5);
        setPixel(cel, f, l, { r: 40 * f, g: 60 * l, b: 200, a: 255 });
        frame.cels[layer.id] = cel;
      }),
    );

    const dir = await tempDir();
    await saveProject(dir, project);
    const loaded = await loadProject(dir);
    expect(loaded).toEqual(project);
    expect(loaded.layers.map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
    expect(loaded.frames.map((f) => f.id)).toEqual([0, 1, 2, 3]);
    expect((await readdir(join(dir, 'frames'))).length).toBe(11);
  });
});
