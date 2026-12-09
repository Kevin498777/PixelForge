import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, projectFromFiles, projectToFiles } from '../src';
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
    const project = createProject({ name: 'Vacío', width: 8, height: 8 });
    await saveProject(dir, project);
    const loaded = await loadProject(dir);
    await saveProject(dir, loaded);
    expect(await loadProject(dir)).toEqual(project);
  });
});
