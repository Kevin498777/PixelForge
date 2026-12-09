import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createCel,
  parseProjectJson,
  projectFromFiles,
  projectToFiles,
  ProjectValidationError,
  toProjectFile,
  validateProject,
  type ProjectFiles,
} from '../src';
import { loadProject, nodePngCodec } from '../src/node';
import { sampleProject } from './helpers';

/** Runs fn and returns the validation issues it threw. Fails if it did not throw one. */
function issuesOf(fn: () => unknown): readonly string[] {
  try {
    fn();
  } catch (error) {
    if (error instanceof ProjectValidationError) return error.issues;
    throw error;
  }
  throw new Error('se esperaba ProjectValidationError');
}

function validJson(): Record<string, unknown> {
  return toProjectFile(sampleProject()) as unknown as Record<string, unknown>;
}

function goodFiles(): ProjectFiles {
  return projectToFiles(sampleProject(), nodePngCodec);
}

describe('validación de project.json', () => {
  it('acepta un proyecto válido', () => {
    expect(() => parseProjectJson(JSON.stringify(validJson()))).not.toThrow();
  });

  it('rechaza JSON mal formado', () => {
    expect(issuesOf(() => parseProjectJson('{"version": 1,'))[0]).toMatch(/^project\.json no es JSON válido/);
  });

  it('rechaza un proyecto sin version', () => {
    const json = validJson();
    delete json['version'];
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))[0]).toMatch(/^version:/);
  });

  it('explica cuando la versión es más nueva que la app', () => {
    const json = { ...validJson(), version: 99 };
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))[0]).toMatch(/versión 99/);
  });

  it('rechaza colores con forma incorrecta', () => {
    const json = { ...validJson(), palette: ['#FF0000'] };
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))).toEqual([
      'palette.0: el color debe tener la forma #RRGGBBAA',
    ]);
  });

  it('rechaza un lienzo más grande que 512', () => {
    const json = { ...validJson(), width: 513 };
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))).toEqual(['width: debe ser como máximo 512']);
  });

  it('rechaza celdas de capas que no existen', () => {
    const json = validJson();
    const frames = json['frames'] as { cels: Record<string, string> }[];
    frames[0]!.cels['l9'] = 'frames/frame000_layerl9.png';
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))).toEqual([
      'frames.0.cels.l9: la capa "l9" no existe en layers',
    ]);
  });

  it('rechaza rutas de PNG que no siguen el patrón', () => {
    const json = validJson();
    const frames = json['frames'] as { cels: Record<string, string> }[];
    frames[0]!.cels['l1'] = '../fuera.png';
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))).toEqual([
      'frames.0.cels.l1: la ruta debe ser "frames/frame000_layerl1.png" y es "../fuera.png"',
    ]);
  });

  it('rechaza tags fuera de rango', () => {
    const json = { ...validJson(), tags: [{ name: 'x', from: 0, to: 5, direction: 'forward' }] };
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))).toEqual([
      'tags.0.to: el frame 5 no existe (hay 2 frames)',
    ]);
  });

  it('rechaza ids de capa repetidos', () => {
    const json = validJson();
    const layers = json['layers'] as { id: string }[];
    layers[1]!.id = 'l1';
    expect(issuesOf(() => parseProjectJson(JSON.stringify(json)))).toContain('layers.1.id: id de capa repetido "l1"');
  });
});

describe('validación de archivos PNG', () => {
  it('avisa si falta un PNG', () => {
    const files = goodFiles();
    files.delete('frames/frame001_layerl1.png');
    expect(issuesOf(() => projectFromFiles(files, nodePngCodec))).toEqual([
      'frames/frame001_layerl1.png: falta el archivo',
    ]);
  });

  it('avisa si un PNG está corrupto', () => {
    const files = goodFiles();
    files.set('frames/frame000_layerl1.png', new Uint8Array([1, 2, 3]));
    expect(issuesOf(() => projectFromFiles(files, nodePngCodec))[0]).toMatch(
      /^frames\/frame000_layerl1\.png: no es un PNG válido/,
    );
  });

  it('avisa si un PNG no tiene el tamaño del lienzo', () => {
    const files = goodFiles();
    files.set('frames/frame000_layerl2.png', nodePngCodec.encode(createCel(2, 2)));
    expect(issuesOf(() => projectFromFiles(files, nodePngCodec))).toEqual([
      'frames/frame000_layerl2.png: mide 2x2 y el lienzo 4x3',
    ]);
  });
});

describe('validación antes de guardar', () => {
  it('no deja guardar celdas de otro tamaño', () => {
    const project = sampleProject();
    project.frames[1]!.cels['l1'] = createCel(5, 5);
    expect(issuesOf(() => validateProject(project))).toEqual(['frames.1.cels.l1: mide 5x5 y el lienzo 4x3']);
    expect(() => projectToFiles(project, nodePngCodec)).toThrow(ProjectValidationError);
  });
});

describe('loadProject', () => {
  it('avisa si la carpeta no tiene project.json', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pixproj-'));
    try {
      await expect(loadProject(dir)).rejects.toThrow(/falta project\.json/);
      await writeFile(join(dir, 'project.json'), 'no es json');
      await expect(loadProject(dir)).rejects.toThrow(/no es JSON válido/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
