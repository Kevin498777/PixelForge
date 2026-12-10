import { execFile } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decodePng, projectToZip, purePngCodec, readPacked } from '../../core/src';
import { main } from '../pixelforge/scripts/src/cli';
import { BACKUP_DIR, loadProject } from '../pixelforge/scripts/src/io';

const EXAMPLE = join(import.meta.dirname, '..', 'examples', 'caminante');
const BUNDLE = join(import.meta.dirname, '..', 'pixelforge', 'scripts', 'pixelforge.mjs');

let dir = '';
let project = '';

/** Runs the CLI in-process and returns its exit code and output. */
async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(
    argv,
    (t) => (out += `${t}\n`),
    (t) => (err += `${t}\n`),
  );
  return { code, out, err };
}

const backups = async (): Promise<string[]> => readdir(join(dir, BACKUP_DIR)).catch(() => []);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pixelforge-skill-'));
  project = join(dir, 'caminante');
  await cp(EXAMPLE, project, { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('ver y revisar', () => {
  it('info resume el proyecto (texto y JSON)', async () => {
    const text = await run('info', project);
    expect(text.code).toBe(0);
    expect(text.out).toContain('Lienzo: 16x16 px');
    expect(text.out).toContain('"caminar": frames 1 a 4');
    const json = JSON.parse((await run('info', project, '--json')).out);
    expect(json.frames).toHaveLength(4);
    expect(json.layers.map((l: { name: string }) => l.name)).toEqual(['Sombra', 'Personaje']);
    expect(json.colorsOutsidePalette).toEqual([]);
  });

  it('render y render-sheet escriben PNG del tamaño esperado', async () => {
    const one = join(dir, 'f.png');
    expect((await run('render', project, '--frame', '2', '--scale', '4', '--out', one)).code).toBe(0);
    expect(decodePng(new Uint8Array(await readFile(one))).width).toBe(64);
    const sheet = join(dir, 's.png');
    expect((await run('render-sheet', project, '--out', sheet, '--scale', '2', '--columns', '2')).code).toBe(0);
    const image = decodePng(new Uint8Array(await readFile(sheet)));
    // 2 columns of 32 px + gaps, 2 rows of 32 px + label + gaps.
    expect([image.width, image.height]).toEqual([2 * 36 + 4, 2 * (32 + 13 + 4) + 4]);
  });

  it('validate acepta el ejemplo y explica qué falla en uno roto', async () => {
    expect((await run('validate', project)).code).toBe(0);
    await writeFile(join(project, 'project.json'), '{"version": 2}');
    const broken = await run('validate', project);
    expect(broken.code).toBe(1);
    expect(broken.err).toContain('proyecto inválido');
  });

  it('errores de uso claros con código 2', async () => {
    expect((await run('nada')).code).toBe(2);
    const missing = await run('render', project);
    expect(missing.code).toBe(2);
    expect(missing.err).toContain('--out');
    const badFrame = await run('render', project, '--frame', '9', '--out', join(dir, 'x.png'));
    expect(badFrame.err).toContain('el proyecto tiene 4 frames');
    expect((await run('info', join(dir, 'no-existe'))).err).toContain('No existe');
  });
});

describe('modificar con respaldo', () => {
  const RED = '#ff004d';

  it('pixels-set dibuja, crea respaldo y diff lo detecta', async () => {
    const ops = JSON.stringify([
      { op: 'fillRect', x: 0, y: 0, w: 2, h: 2, color: RED },
      { op: 'line', x0: 0, y0: 15, x1: 3, y1: 15, color: '#000000' },
      { op: 'setPixel', x: 15, y: 15, color: 'transparent' },
    ]);
    const result = await run('pixels-set', project, '--frame', '1', '--layer', 'Personaje', '--json-ops', ops);
    expect(result.code).toBe(0);
    expect(result.out).toContain('píxeles cambiados');
    const [backup] = await backups();
    expect(backup).toBeDefined();
    const { project: after } = await loadProject(project);
    expect(readPacked(after.frames[0]!.cels.l2!, 0)).toBe(0xff004dff);
    const diff = await run('diff', join(dir, BACKUP_DIR, backup!), project);
    expect(diff.out).toContain('Frame 1, capa l2:');
  });

  it('rechaza colores fuera de la paleta sin tocar nada, salvo --allow-new-colors', async () => {
    const before = await readFile(join(project, 'frames', 'frame000_layerl2.png'));
    const ops = '[{"op":"setPixel","x":1,"y":1,"color":"#123456"}]';
    const refused = await run('pixels-set', project, '--frame', '1', '--layer', 'l2', '--json-ops', ops);
    expect(refused.code).toBe(2);
    expect(refused.err).toContain('no está en la paleta');
    expect(await backups()).toEqual([]);
    expect(await readFile(join(project, 'frames', 'frame000_layerl2.png'))).toEqual(before);
    const allowed = await run(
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
    expect(allowed.code).toBe(0);
  });

  it('--dry-run no escribe ni crea respaldo', async () => {
    const result = await run('frame-delete', project, '--frame', '1', '--dry-run');
    expect(result.out).toContain('no se escribió nada');
    expect(await backups()).toEqual([]);
    expect((await loadProject(project)).project.frames).toHaveLength(4);
  });

  it('operaciones de frames y duración', async () => {
    await run('frame-duplicate', project, '--frame', '2');
    await run('frame-add', project, '--at', '1');
    await run('frame-move', project, '--frame', '1', '--to', '6');
    await run('set-duration', project, '--all', '--ms', '90');
    await run('frame-delete', project, '--frame', '6');
    const { project: p } = await loadProject(project);
    expect(p.frames).toHaveLength(5);
    expect(p.frames.every((f) => f.duration === 90)).toBe(true);
    expect((await backups()).length).toBe(5);
    // Files of deleted frames do not stay behind.
    const files = await readdir(join(project, 'frames'));
    expect(files.length).toBe(Object.values(p.frames).reduce((n, f) => n + Object.keys(f.cels).length, 0));
  });

  it('tween mueve las partes en línea recta entre dos frames', async () => {
    // Frame 1: a 2x2 red block at x=0; frame 2: the same block at x=8. Nothing else.
    await run(
      'pixels-set',
      project,
      '--frame',
      '1',
      '--layer',
      'l2',
      '--json-ops',
      '[{"op":"clear"},{"op":"fillRect","x":0,"y":4,"w":2,"h":2,"color":"#ff004d"}]',
    );
    await run(
      'pixels-set',
      project,
      '--frame',
      '2',
      '--layer',
      'l2',
      '--json-ops',
      '[{"op":"clear"},{"op":"fillRect","x":8,"y":4,"w":2,"h":2,"color":"#ff004d"}]',
    );
    const result = await run('tween', project, '--from', '1', '--to', '2', '--frames', '3', '--mode', 'color');
    expect(result.code).toBe(0);
    const { project: p } = await loadProject(project);
    expect(p.frames).toHaveLength(7);
    const xs = [1, 2, 3].map((i) => {
      const cel = p.frames[i]!.cels.l2!;
      for (let x = 0; x < 16; x++) if (readPacked(cel, 4 * 16 + x) & 255) return x;
      return -1;
    });
    expect(xs).toEqual([2, 4, 6]);
    // The tag over frames 1-4 now covers the inserted frames too.
    expect(p.tags[0]).toMatchObject({ from: 0, to: 6 });
  });

  it('palette: rare, reduce y remap sin crear colores nuevos', async () => {
    expect((await run('palette', project, 'rare', '--max-percent', '3')).out).toContain('#000000');
    await run('palette', project, 'reduce', '--colors', '4');
    let info = JSON.parse((await run('info', project, '--json')).out);
    expect(info.usedColors).toHaveLength(4);
    expect(info.colorsOutsidePalette).toEqual([]);
    await run('palette', project, 'remap', '--colors', '#000000,#fff1e8');
    info = JSON.parse((await run('info', project, '--json')).out);
    expect(info.palette).toEqual(['#000000', '#fff1e8']);
    expect(info.usedColors.map((c: { color: string }) => c.color).sort()).toEqual(['#000000', '#fff1e8']);
  });

  it('funciona igual con un proyecto .zip', async () => {
    const zip = join(dir, 'caminante.zip');
    await writeFile(zip, projectToZip((await loadProject(project)).project, purePngCodec));
    expect((await run('frame-duplicate', zip, '--frame', '1')).code).toBe(0);
    expect((await loadProject(zip)).project.frames).toHaveLength(5);
    expect((await backups()).some((b) => b.startsWith('caminante.zip-'))).toBe(true);
  });
});

describe('archivo empaquetado', () => {
  it('scripts/pixelforge.mjs corre con node solo y está al día con el código', async () => {
    const { stdout } = await promisify(execFile)(process.execPath, [BUNDLE, 'info', project]);
    expect(stdout).toContain('Proyecto "Caminante"');
    const { build } = await import('vite');
    const out = join(dir, 'bundle');
    await build({
      configFile: join(import.meta.dirname, '..', 'vite.config.ts'),
      root: join(import.meta.dirname, '..', '..'),
      logLevel: 'silent',
      build: { outDir: out },
    });
    const fresh = await readFile(join(out, 'pixelforge.mjs'), 'utf8');
    const committed = await readFile(BUNDLE, 'utf8');
    expect(fresh === committed, 'pixelforge.mjs está desactualizado: ejecuta "npm run build:skill"').toBe(true);
  }, 60_000);
});
