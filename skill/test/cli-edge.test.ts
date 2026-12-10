// CLI edge cases (Phase 8): odd paths, damaged projects, bad arguments and
// operations at the canvas edges. The CLI must answer with a clear message and
// a non-zero code, never crash with a stack trace or leave a half-written project.
import { chmod, cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main } from '../pixelforge/scripts/src/cli';

const EXAMPLE = join(import.meta.dirname, '..', 'examples', 'caminante');

let dir = '';

async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  let code: number;
  try {
    code = await main(
      argv,
      (t) => (out += `${t}\n`),
      (t) => (err += `${t}\n`),
    );
  } catch (error) {
    // An exception escaping main() is a bug in itself: the user would see a stack trace.
    throw new Error(`main() lanzó en vez de devolver un código: ${String(error)}`, { cause: error });
  }
  return { code, out, err };
}

async function copyExample(name: string): Promise<string> {
  const target = join(dir, name);
  await cp(EXAMPLE, target, { recursive: true });
  return target;
}

async function snapshot(folder: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    result[path] = (await readFile(path)).toString('base64');
  }
  return result;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pixelforge-edge-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('rutas', () => {
  it('carpetas con espacios, tildes, ñ y emoji', async () => {
    for (const name of ['mi sprite', 'Animación ñandú', 'año 2026 (v2)', 'sprite 🐱']) {
      const project = await copyExample(name);
      expect((await run('info', project)).code, name).toBe(0);
      const ops = JSON.stringify([{ op: 'setPixel', x: 0, y: 0, color: '#000000FF' }]);
      const r = await run(
        'pixels-set',
        project,
        '--frame',
        '1',
        '--layer',
        'l2',
        '--json-ops',
        ops,
        '--allow-new-colors',
      );
      expect(r.code, `${name}: ${r.err}`).toBe(0);
    }
  });

  it('proyecto que no existe, archivo suelto o carpeta vacía', async () => {
    const missing = await run('info', join(dir, 'no-existe'));
    expect(missing.code).not.toBe(0);
    expect(missing.err).toMatch(/no existe|no se encontró|no encuentro|ENOENT/i);
    await writeFile(join(dir, 'texto.txt'), 'hola');
    expect((await run('info', join(dir, 'texto.txt'))).code).not.toBe(0);
    await cp(EXAMPLE, join(dir, 'vacia'), { recursive: true, filter: (src) => src === EXAMPLE });
    expect((await run('info', join(dir, 'vacia'))).code).not.toBe(0);
  });
});

describe('proyectos dañados', () => {
  it.each([
    ['project.json vacío', ''],
    ['JSON cortado', '{"version": 2, "name": "x"'],
    ['versión futura', null],
    ['ancho 0', null],
  ])('%s: validate lo explica y los comandos que modifican no tocan nada', async (label, text) => {
    const project = await copyExample('roto');
    const jsonPath = join(project, 'project.json');
    const json = JSON.parse(await readFile(jsonPath, 'utf8')) as Record<string, unknown>;
    if (label === 'versión futura') json.version = 99;
    if (label === 'ancho 0') json.width = 0;
    await writeFile(jsonPath, text ?? JSON.stringify(json));
    const before = await snapshot(project);
    const validate = await run('validate', project);
    expect(validate.code).not.toBe(0);
    expect(validate.err + validate.out).not.toMatch(/at .*\.(ts|mjs):\d+/);
    expect((await run('frame-add', project)).code).not.toBe(0);
    expect(await snapshot(project)).toEqual(before);
  });

  it('un PNG de frame cambiado por basura', async () => {
    const project = await copyExample('png-roto');
    const frames = await readdir(join(project, 'frames'));
    await writeFile(join(project, 'frames', frames[0]!), 'no soy un png');
    const r = await run('validate', project);
    expect(r.code).not.toBe(0);
    expect(r.err + r.out).toContain(frames[0]!);
  });

  it('.zip dañado o que no es zip', async () => {
    await writeFile(join(dir, 'malo.zip'), new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]));
    expect((await run('info', join(dir, 'malo.zip'))).code).not.toBe(0);
    await writeFile(join(dir, 'texto.zip'), 'hola');
    expect((await run('info', join(dir, 'texto.zip'))).code).not.toBe(0);
  });
});

describe('argumentos', () => {
  it.each([
    ['render', '--frame', '0'],
    ['render', '--frame', '99'],
    ['render', '--frame', 'abc'],
    ['render', '--scale', '0'],
    ['render', '--scale', '1000'],
    ['frame-delete', '--frame', '-1'],
    ['frame-move', '--frame', '1', '--to', '50'],
    ['set-duration', '--all', '--ms', '0'],
    ['set-duration', '--all', '--ms', 'NaN'],
    ['set-duration', '--frame', '1'],
    ['tween', '--from', '1', '--to', '1', '--frames', '2'],
    ['tween', '--from', '1', '--to', '2', '--frames', '-3'],
    ['palette', 'reduce', '--colors', '0'],
    ['palette', 'remap', '--colors', 'rojo,azul'],
    ['pixels-set', '--frame', '1', '--layer', 'l9', '--json-ops', '[]'],
    ['pixels-set', '--frame', '1', '--layer', 'l2', '--json-ops', '{no es json'],
    ['pixels-set', '--frame', '1', '--layer', 'l2', '--json-ops', '[{"op":"explotar"}]'],
    ['pixels-set', '--frame', '1', '--layer', 'l2', '--json-ops', '[{"op":"setPixel","x":0,"y":0,"color":"#XYZ"}]'],
  ])('%s %s %s … da error claro y no cambia el proyecto', async (command, ...args) => {
    const project = await copyExample('args');
    const before = await snapshot(project);
    const out = join(dir, 'out.png');
    const extra = command === 'render' ? ['--out', out] : [];
    const r = await run(command, ...(command === 'palette' ? [project, ...args] : [project, ...args, ...extra]));
    expect(r.code, r.out).not.toBe(0);
    expect(r.err.trim().length).toBeGreaterThan(0);
    expect(await snapshot(project)).toEqual(before);
  });

  it('pixels-set fuera del lienzo: o lo recorta o lo rechaza, nunca rompe el PNG', async () => {
    const project = await copyExample('bordes');
    const ops = JSON.stringify([
      { op: 'setPixel', x: -1, y: 0, color: '#000000FF' },
      { op: 'line', x0: -50, y0: -50, x1: 50, y1: 50, color: '#000000FF' },
      { op: 'fillRect', x: 10, y: 10, width: 100, height: 100, color: '#000000FF' },
      { op: 'shift', dx: 1000, dy: -1000 },
    ]);
    await run('pixels-set', project, '--frame', '1', '--layer', 'l2', '--json-ops', ops, '--allow-new-colors');
    expect((await run('validate', project)).code).toBe(0);
  });
});

describe('sistema de archivos', () => {
  it.skipIf(process.platform === 'win32')(
    'sin permiso de escritura falla con mensaje y sin respaldo a medias',
    async () => {
      const project = await copyExample('solo-lectura');
      await chmod(project, 0o555);
      try {
        const r = await run('frame-add', project);
        expect(r.code).not.toBe(0);
        expect(r.err).toMatch(/permiso|EACCES|EPERM/i);
      } finally {
        await chmod(project, 0o755);
      }
    },
  );

  it('render con --out en una carpeta que no existe', async () => {
    const project = await copyExample('render');
    const out = join(dir, 'no', 'existe', 'f.png');
    expect((await run('render', project, '--out', out)).code).toBe(0);
    expect((await readFile(out)).length).toBeGreaterThan(0);
  });

  it('render con --out sobre una carpeta da un mensaje sin traza', async () => {
    const project = await copyExample('render2');
    const r = await run('render', project, '--out', dir);
    expect(r.code).not.toBe(0);
    expect(r.err).not.toMatch(/at .*\.(ts|mjs):\d+/);
  });
});
