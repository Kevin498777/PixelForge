// PixelForge CLI for the Claude Code skill. Run: node pixelforge.mjs <comando> ...
// Every command that changes a project makes a backup in .pixforge-backup/ first.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  addFrame,
  duplicateFrame,
  encodePng,
  isCelEmpty,
  moveFrame,
  packedToHex,
  parseGpl,
  parseHexPalette,
  ProjectValidationError,
  readPacked,
  removeFrame,
  setFrameDuration,
  validateProject,
  writePacked,
  type PackedColor,
  type Project,
} from '../../../../core/src';
import { formatColor, nearestColor, paletteColors, parseColor, usedColors } from './colors';
import { CliError, usage } from './errors';
import { loadProject, modifyProject } from './io';
import { applyOps, checkColors, parseOps } from './pixels';
import { autoScale, renderOne, renderSheet } from './render';
import { tweenCels, type TweenMode } from './tween';

export const VERSION = '1.0.0';

// --- Arguments -------------------------------------------------------------------

const BOOLEAN_FLAGS = new Set(['dry-run', 'json', 'allow-new-colors', 'transparent', 'all', 'help']);

export interface Args {
  command: string;
  positional: string[];
  flags: Map<string, string | true>;
}

export function parseArgs(argv: readonly string[]): Args {
  const [command = 'help', ...rest] = argv;
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i] ?? '';
    if (!token.startsWith('--')) {
      positional.push(token);
      continue;
    }
    const [name = '', inline] = token.slice(2).split(/=(.*)/s, 2);
    if (BOOLEAN_FLAGS.has(name)) flags.set(name, true);
    else if (inline !== undefined) flags.set(name, inline);
    else {
      const value = rest[i + 1];
      if (value === undefined || (value.startsWith('--') && !/^--?\d/.test(value))) {
        throw usage(`Falta el valor de --${name}`);
      }
      flags.set(name, value);
      i++;
    }
  }
  return { command, positional, flags };
}

const flag = (args: Args, name: string): string | undefined => {
  const v = args.flags.get(name);
  return typeof v === 'string' ? v : undefined;
};
const has = (args: Args, name: string): boolean => args.flags.get(name) === true;

function intFlag(args: Args, name: string, options: { min?: number; max?: number; fallback?: number } = {}): number {
  const raw = flag(args, name);
  if (raw === undefined) {
    if (options.fallback !== undefined) return options.fallback;
    throw usage(`Falta --${name}`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n)) throw usage(`--${name} debe ser un número entero (recibido "${raw}")`);
  if (options.min !== undefined && n < options.min) throw usage(`--${name} debe ser ${options.min} o más`);
  if (options.max !== undefined && n > options.max) throw usage(`--${name} debe ser ${options.max} o menos`);
  return n;
}

function projectArg(args: Args, position = 0): string {
  const path = args.positional[position];
  if (!path) throw usage(`Falta la ruta del proyecto. Uso: pixelforge ${args.command} <proyecto> ...`);
  return path;
}

/** Frame number as people count it (1 = first) to an index. */
function frameIndex(project: Project, args: Args, name = 'frame', fallback?: number): number {
  const n = intFlag(args, name, { min: 1, ...(fallback !== undefined ? { fallback } : {}) });
  if (n > project.frames.length)
    throw usage(`--${name} ${n} no existe: el proyecto tiene ${project.frames.length} frames`);
  return n - 1;
}

function layerId(project: Project, wanted: string): string {
  const layer = project.layers.find((l) => l.id === wanted) ?? project.layers.find((l) => l.name === wanted);
  if (!layer) {
    throw usage(
      `No existe la capa "${wanted}". Capas: ${project.layers.map((l) => `${l.id} ("${l.name}")`).join(', ')}`,
    );
  }
  return layer.id;
}

// --- Commands --------------------------------------------------------------------

type Command = (args: Args) => Promise<string[]>;

function countOpaque(project: Project, layer?: string): number {
  let n = 0;
  for (const frame of project.frames) {
    for (const [id, cel] of Object.entries(frame.cels)) {
      if (layer && id !== layer) continue;
      for (let i = 3; i < cel.data.length; i += 4) if (cel.data[i]) n++;
    }
  }
  return n;
}

const info: Command = async (args) => {
  const { project, location } = await loadProject(projectArg(args));
  const used = usedColors(project);
  const palette = new Set(paletteColors(project));
  const outside = [...used.keys()].filter((c) => !palette.has(c));
  if (has(args, 'json')) {
    return [
      JSON.stringify(
        {
          name: project.name,
          path: location.path,
          width: project.width,
          height: project.height,
          fps: project.fps,
          layers: project.layers.map((l) => ({ ...l, pixels: countOpaque(project, l.id) })),
          frames: project.frames.map((f, i) => ({
            number: i + 1,
            id: f.id,
            duration: f.duration,
            layers: Object.keys(f.cels).filter((id) => f.cels[id] && !isCelEmpty(f.cels[id])),
          })),
          tags: project.tags.map((t) => ({ name: t.name, from: t.from + 1, to: t.to + 1, direction: t.direction })),
          palette: [...palette].map(formatColor),
          usedColors: [...used].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ color: formatColor(c), pixels: n })),
          colorsOutsidePalette: outside.map(formatColor),
        },
        null,
        2,
      ),
    ];
  }
  const total = project.frames.reduce((sum, f) => sum + f.duration, 0);
  return [
    `Proyecto "${project.name}" (${location.kind === 'zip' ? '.zip' : 'carpeta'}): ${location.path}`,
    `Lienzo: ${project.width}x${project.height} px, ${project.fps} fps, ${project.frames.length} frames, ${total} ms en total`,
    '',
    `Capas (de abajo arriba): ${project.layers.length}`,
    ...project.layers.map(
      (l) =>
        `  ${l.id.padEnd(4)} "${l.name}"${l.visible ? '' : ' (oculta)'}${l.locked ? ' (bloqueada)' : ''} opacidad ${Math.round(l.opacity * 100)}%, ${l.blendMode}, ${countOpaque(project, l.id)} píxeles`,
    ),
    '',
    'Frames:',
    ...project.frames.map((f, i) => {
      const layers = Object.keys(f.cels).filter((id) => f.cels[id] && !isCelEmpty(f.cels[id]));
      return `  ${String(i + 1).padStart(3)}: ${f.duration} ms, capas con dibujo: ${layers.join(', ') || 'ninguna'}`;
    }),
    '',
    project.tags.length ? 'Tags:' : 'Tags: ninguno',
    ...project.tags.map((t) => `  "${t.name}": frames ${t.from + 1} a ${t.to + 1}, ${t.direction}`),
    '',
    `Paleta (${palette.size}): ${[...palette].map(formatColor).join(' ') || 'vacía'}`,
    `Colores usados (${used.size}), del más al menos usado:`,
    ...[...used]
      .sort((a, b) => b[1] - a[1])
      .map(
        ([c, n]) =>
          `  ${formatColor(c).padEnd(10)} ${String(n).padStart(6)} píxeles${palette.has(c) || !palette.size ? '' : '  (fuera de la paleta)'}`,
      ),
    ...(outside.length && palette.size ? [`Atención: ${outside.length} colores usados no están en la paleta.`] : []),
  ];
};

const render: Command = async (args) => {
  const { project } = await loadProject(projectArg(args));
  const out = flag(args, 'out');
  if (!out) throw usage('Falta --out archivo.png');
  const index = frameIndex(project, args, 'frame', 1);
  const scale = intFlag(args, 'scale', { min: 1, max: 32, fallback: autoScale(project) });
  const layerArg = flag(args, 'layer');
  const image = renderOne(project, index, scale, {
    transparent: has(args, 'transparent'),
    ...(layerArg ? { layerId: layerId(project, layerArg) } : {}),
  });
  await writeOutput(out, encodePng(image));
  return [`Frame ${index + 1} guardado en ${resolve(out)} (${image.width}x${image.height}, escala ${scale}).`];
};

const renderSheetCommand: Command = async (args) => {
  const { project } = await loadProject(projectArg(args));
  const out = flag(args, 'out');
  if (!out) throw usage('Falta --out archivo.png');
  const scale = intFlag(args, 'scale', { min: 1, max: 32, fallback: autoScale(project) });
  const columns = intFlag(args, 'columns', { min: 1, max: 64, fallback: Math.min(project.frames.length, 8) });
  const image = renderSheet(project, scale, columns);
  await writeOutput(out, encodePng(image));
  return [
    `Hoja con ${project.frames.length} frames guardada en ${resolve(out)} (${image.width}x${image.height}, escala ${scale}).`,
    'Cada celda lleva arriba su número, duración y tags; lo transparente se ve como tablero.',
  ];
};

const diff: Command = async (args) => {
  const a = (await loadProject(projectArg(args, 0))).project;
  const bPath = args.positional[1];
  if (!bPath) throw usage('Uso: pixelforge diff <proyecto-a> <proyecto-b>');
  const b = (await loadProject(bPath)).project;
  const lines: string[] = [];
  const changes: { frame: number; layer: string; pixels: number }[] = [];
  if (a.width !== b.width || a.height !== b.height)
    lines.push(`Tamaño: ${a.width}x${a.height} -> ${b.width}x${b.height}`);
  if (a.frames.length !== b.frames.length) lines.push(`Frames: ${a.frames.length} -> ${b.frames.length}`);
  const layersA = new Set(a.layers.map((l) => l.id));
  const layersB = new Set(b.layers.map((l) => l.id));
  for (const id of layersB) if (!layersA.has(id)) lines.push(`Capa nueva: ${id}`);
  for (const id of layersA) if (!layersB.has(id)) lines.push(`Capa quitada: ${id}`);
  for (const lb of b.layers) {
    const la = a.layers.find((l) => l.id === lb.id);
    if (la && JSON.stringify(la) !== JSON.stringify(lb)) lines.push(`Capa ${lb.id}: propiedades cambiadas`);
  }
  if (JSON.stringify(a.tags) !== JSON.stringify(b.tags)) lines.push('Tags cambiados');
  if (JSON.stringify(a.palette) !== JSON.stringify(b.palette)) lines.push('Paleta cambiada');
  const sameSize = a.width === b.width && a.height === b.height;
  for (let i = 0; i < Math.min(a.frames.length, b.frames.length); i++) {
    const fa = a.frames[i];
    const fb = b.frames[i];
    if (!fa || !fb) continue;
    if (fa.duration !== fb.duration) lines.push(`Frame ${i + 1}: duración ${fa.duration} -> ${fb.duration} ms`);
    if (!sameSize) continue;
    for (const id of new Set([...Object.keys(fa.cels), ...Object.keys(fb.cels)])) {
      const ca = fa.cels[id];
      const cb = fb.cels[id];
      let n = 0;
      for (let p = 0; p < a.width * a.height; p++) {
        const va = ca ? readPacked(ca, p) : 0;
        const vb = cb ? readPacked(cb, p) : 0;
        if (va !== vb && ((va & 255) !== 0 || (vb & 255) !== 0)) n++;
      }
      if (n) changes.push({ frame: i + 1, layer: id, pixels: n });
    }
  }
  if (has(args, 'json')) return [JSON.stringify({ summary: lines, cels: changes }, null, 2)];
  const total = changes.reduce((s, c) => s + c.pixels, 0);
  return [
    ...lines,
    ...changes.map((c) => `Frame ${c.frame}, capa ${c.layer}: ${c.pixels} píxeles distintos`),
    lines.length || changes.length
      ? `Total: ${total} píxeles distintos en ${changes.length} celdas.`
      : 'Sin diferencias.',
  ];
};

const validate: Command = async (args) => {
  const { project, location } = await loadProject(projectArg(args));
  validateProject(project);
  const used = usedColors(project);
  const palette = new Set(paletteColors(project));
  const outside = palette.size ? [...used.keys()].filter((c) => !palette.has(c)) : [];
  return [
    `Válido: ${location.path} cumple el formato pixproj (versión ${project.version}).`,
    ...(outside.length
      ? [`Aviso: ${outside.length} colores fuera de la paleta: ${outside.map(formatColor).join(' ')}`]
      : []),
  ];
};

/** Runs a frame/pixel change through modifyProject (backup, validation, --dry-run). */
async function change(args: Args, apply: (project: Project) => string[]): Promise<string[]> {
  return (await modifyProject(projectArg(args), has(args, 'dry-run'), apply)).lines;
}

const frameAdd: Command = (args) =>
  change(args, (project) => {
    const at = intFlag(args, 'at', { min: 1, max: project.frames.length + 1, fallback: project.frames.length + 1 });
    const { command, frame } = addFrame(project, at - 1);
    command.redo();
    return [`Frame vacío agregado en la posición ${at} (id ${frame.id}, ${frame.duration} ms).`];
  });

const frameDuplicate: Command = (args) =>
  change(args, (project) => {
    const index = frameIndex(project, args);
    duplicateFrame(project, index).command.redo();
    return [`Frame ${index + 1} duplicado; la copia es el frame ${index + 2}.`];
  });

const frameDelete: Command = (args) =>
  change(args, (project) => {
    const index = frameIndex(project, args);
    if (project.frames.length <= 1) throw new CliError('No se puede borrar: el proyecto necesita al menos un frame');
    removeFrame(project, index).redo();
    return [`Frame ${index + 1} borrado; quedan ${project.frames.length}.`];
  });

const frameMove: Command = (args) =>
  change(args, (project) => {
    const from = frameIndex(project, args);
    const to = frameIndex(project, args, 'to');
    moveFrame(project, from, to).redo();
    return [`Frame ${from + 1} movido a la posición ${to + 1}. Los tags conservan sus posiciones.`];
  });

const setDuration: Command = (args) =>
  change(args, (project) => {
    const ms = intFlag(args, 'ms', { min: 1, max: 60_000 });
    const indices = has(args, 'all') ? project.frames.map((_, i) => i) : [frameIndex(project, args)];
    for (const i of indices) setFrameDuration(project, i, ms)?.redo();
    return [
      `Duración de ${indices.length === 1 ? `frame ${(indices[0] ?? 0) + 1}` : `${indices.length} frames`}: ${ms} ms.`,
    ];
  });

const pixelsSet: Command = async (args) => {
  const opsFile = flag(args, 'ops');
  const opsJson = flag(args, 'json-ops');
  if (!opsFile && !opsJson) throw usage("Falta --ops archivo.json o --json-ops '[...]'");
  let parsed: unknown;
  try {
    parsed = JSON.parse(opsJson ?? (await readFile(resolve(opsFile ?? ''), 'utf8')));
  } catch (error) {
    throw usage(`Las operaciones no son JSON válido: ${error instanceof Error ? error.message : String(error)}`);
  }
  const ops = parseOps(parsed);
  return change(args, (project) => {
    const index = frameIndex(project, args);
    const layerArg = flag(args, 'layer');
    if (!layerArg) throw usage('Falta --layer (id o nombre de la capa)');
    const id = layerId(project, layerArg);
    const layer = project.layers.find((l) => l.id === id);
    if (layer?.locked) throw new CliError(`La capa ${id} está bloqueada; desbloquéala en el editor o elige otra.`);
    checkColors(project, ops, has(args, 'allow-new-colors'));
    const frame = project.frames[index];
    if (!frame) throw usage('Frame inexistente');
    const before = frame.cels[id] ?? {
      width: project.width,
      height: project.height,
      data: new Uint8ClampedArray(project.width * project.height * 4),
    };
    const { cel, changed } = applyOps(before, ops);
    frame.cels[id] = cel;
    return [`${ops.length} operaciones en frame ${index + 1}, capa ${id}: ${changed} píxeles cambiados.`];
  });
};

const tween: Command = (args) =>
  change(args, (project) => {
    const from = frameIndex(project, args, 'from');
    const to = frameIndex(project, args, 'to');
    if (from === to) throw usage('--from y --to deben ser frames distintos');
    const count = intFlag(args, 'frames', { min: 1, max: 64 });
    const mode = (flag(args, 'mode') ?? 'color') as TweenMode;
    if (mode !== 'color' && mode !== 'layer') throw usage('--mode debe ser "color" o "layer"');
    const cels = tweenCels(project, from, to, count, mode);
    const duration = project.frames[from]?.duration ?? 100;
    cels.forEach((layerCels, k) => {
      const { command, frame } = addFrame(project, from + 1 + k);
      command.redo();
      frame.duration = duration;
      frame.cels = layerCels;
    });
    return [
      `${count} frames intermedios entre ${from + 1} y ${to + 1} (modo ${mode}), insertados en las posiciones ${from + 2} a ${from + 1 + count}.`,
      'Revisa con render-sheet: el tween mueve bloques en línea recta; las poses intermedias suelen necesitar retoques con pixels-set.',
    ];
  });

async function readPalette(args: Args): Promise<PackedColor[]> {
  const list = flag(args, 'colors');
  const file = flag(args, 'palette');
  if (list)
    return list
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((c) => parseColor(c, '--colors'));
  if (!file) throw usage('Indica la paleta con --palette archivo(.gpl/.hex) o --colors "#rrggbb,#rrggbb"');
  const text = await readFile(resolve(file), 'utf8');
  const parsed = file.toLowerCase().endsWith('.gpl') ? parseGpl(text) : parseHexPalette(text);
  if (!parsed.colors.length) throw usage(`La paleta ${file} no tiene colores`);
  return parsed.colors.map((hex) => parseColor(hex, file));
}

/** Replaces every opaque pixel by the nearest color of `targets` (keeping its alpha level if not 255). */
function mapColors(project: Project, targets: readonly PackedColor[]): number {
  const opaque = targets.map((c) => (c | 0xff) >>> 0);
  let changed = 0;
  for (const frame of project.frames) {
    for (const cel of Object.values(frame.cels)) {
      for (let i = 0; i < cel.width * cel.height; i++) {
        const c = readPacked(cel, i);
        if (!(c & 255)) continue;
        const next = targets.includes(c) ? c : nearestColor((c | 0xff) >>> 0, opaque);
        const withAlpha = targets.includes(c) ? c : ((next & 0xffffff00) | (c & 255)) >>> 0;
        if (withAlpha !== c) {
          writePacked(cel, i, withAlpha);
          changed++;
        }
      }
    }
  }
  return changed;
}

const palette: Command = async (args) => {
  const action = args.positional[1] ?? 'list';
  if (action === 'list' || action === 'rare') {
    const { project } = await loadProject(projectArg(args));
    const used = usedColors(project);
    const total = [...used.values()].reduce((a, b) => a + b, 0) || 1;
    const pal = new Set(paletteColors(project));
    if (action === 'list') {
      return [
        `Paleta del proyecto (${pal.size}):`,
        ...[...pal].map((c) => `  ${formatColor(c).padEnd(10)} ${String(used.get(c) ?? 0).padStart(6)} píxeles`),
        ...([...used.keys()].some((c) => !pal.has(c))
          ? [
              'Usados fuera de la paleta:',
              ...[...used]
                .filter(([c]) => !pal.has(c))
                .map(([c, n]) => `  ${formatColor(c).padEnd(10)} ${String(n).padStart(6)} píxeles`),
            ]
          : []),
      ];
    }
    const maxPercent = Number(flag(args, 'max-percent') ?? '1');
    const rare = [...used].filter(([, n]) => (n / total) * 100 <= maxPercent).sort((a, b) => a[1] - b[1]);
    return rare.length
      ? [
          `Colores en ${maxPercent}% o menos de los píxeles:`,
          ...rare.map(
            ([c, n]) =>
              `  ${formatColor(c).padEnd(10)} ${String(n).padStart(6)} píxeles (${((n / total) * 100).toFixed(2)}%)`,
          ),
        ]
      : [`Ningún color está en ${maxPercent}% o menos de los píxeles.`];
  }
  if (action === 'remap') {
    const targets = await readPalette(args);
    return change(args, (project) => {
      const changed = mapColors(project, targets);
      project.palette = targets.map((c) => packedToHex(c).toUpperCase());
      return [`Paleta reemplazada por ${targets.length} colores; ${changed} píxeles pasados al color más cercano.`];
    });
  }
  if (action === 'reduce') {
    const n = intFlag(args, 'colors', { min: 1, max: 256 });
    return change(args, (project) => {
      const used = usedColors(project);
      const keep = [...used]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([c]) => c);
      if (used.size <= n) return [`El dibujo usa ${used.size} colores; no hace falta reducir a ${n}.`];
      const changed = mapColors(project, keep);
      // The palette keeps only the colors that remain (it never gains new ones).
      if (project.palette.length)
        project.palette = project.palette.filter((hex) => keep.includes(parseColor(hex, 'paleta')));
      return [`De ${used.size} a ${n} colores (los más usados); ${changed} píxeles cambiados al más cercano.`];
    });
  }
  throw usage(
    'Uso: pixelforge palette <proyecto> list | rare [--max-percent P] | reduce --colors N | remap (--palette archivo | --colors "...")',
  );
};

export const HELP = `PixelForge CLI ${VERSION}: lee, revisa y modifica proyectos pixproj (carpeta o .zip).
Los frames se cuentan desde 1. Los comandos que modifican crean antes un respaldo en .pixforge-backup/
y aceptan --dry-run para ver el resultado sin escribir.

Ver y revisar:
  info <proyecto> [--json]                        resumen: tamaño, capas, frames, tags, paleta, colores
  render <proyecto> --out f.png [--frame N] [--scale S] [--layer ID] [--transparent]
  render-sheet <proyecto> --out f.png [--scale S] [--columns C]
  diff <proyecto-a> <proyecto-b> [--json]         qué frames y capas cambiaron y cuántos píxeles
  validate <proyecto>                             comprueba el formato

Frames:
  frame-add <proyecto> [--at N]
  frame-duplicate <proyecto> --frame N
  frame-delete <proyecto> --frame N
  frame-move <proyecto> --frame N --to M
  set-duration <proyecto> (--frame N | --all) --ms D

Dibujar:
  pixels-set <proyecto> --frame N --layer ID (--ops ops.json | --json-ops '[...]') [--allow-new-colors]
     operaciones: setPixel, setPixels, fillRect, rect, line, replaceColor, shift, flip, clear
  tween <proyecto> --from A --to B --frames N [--mode color|layer]

Paleta:
  palette <proyecto> list | rare [--max-percent P] | reduce --colors N | remap (--palette f.gpl|f.hex | --colors "#a,#b")
`;

const COMMANDS: Record<string, Command> = {
  info,
  render,
  'render-sheet': renderSheetCommand,
  diff,
  validate,
  'frame-add': frameAdd,
  'frame-duplicate': frameDuplicate,
  'frame-delete': frameDelete,
  'frame-move': frameMove,
  'set-duration': setDuration,
  'pixels-set': pixelsSet,
  tween,
  palette,
};

/** Runs the CLI; returns the exit code. Output goes through `print`/`printError`. */
export async function main(
  argv: readonly string[],
  print: (text: string) => void = (t) => console.log(t),
  printError: (text: string) => void = (t) => console.error(t),
): Promise<number> {
  try {
    const args = parseArgs(argv);
    if (args.command === 'help' || args.command === '--help' || has(args, 'help')) {
      print(HELP);
      return 0;
    }
    if (args.command === '--version' || args.command === 'version') {
      print(VERSION);
      return 0;
    }
    const command = COMMANDS[args.command];
    if (!command) throw usage(`Comando desconocido "${args.command}". Usa "help" para ver la lista.`);
    print((await command(args)).join('\n'));
    return 0;
  } catch (error) {
    if (error instanceof CliError) {
      printError(`Error: ${error.message}`);
      return error.code;
    }
    if (error instanceof ProjectValidationError) {
      printError(`Error: proyecto inválido:\n${error.issues.map((i) => `  - ${i}`).join('\n')}`);
      return 1;
    }
    if (error instanceof RangeError) {
      printError(`Error: ${error.message}`);
      return 1;
    }
    const fsError = fileSystemMessage(error);
    if (fsError) {
      printError(`Error: ${fsError}`);
      return 1;
    }
    printError(`Error inesperado: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    return 1;
  }
}

/** Writes an output file, creating its folder if needed. */
async function writeOutput(out: string, bytes: Uint8Array): Promise<void> {
  const path = resolve(out);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

/** A plain sentence for file system errors (no permission, disk full…), or null for other errors. */
function fileSystemMessage(error: unknown): string | null {
  if (!(error instanceof Error) || !('code' in error) || typeof error.code !== 'string') return null;
  const path = 'path' in error && typeof error.path === 'string' ? error.path : 'el archivo';
  const reasons: Record<string, string> = {
    ENOENT: 'no existe',
    EACCES: 'no hay permiso para usarlo',
    EPERM: 'no hay permiso para usarlo',
    EBUSY: 'está en uso por otro programa',
    ENOSPC: 'no queda espacio en el disco',
    EISDIR: 'es una carpeta, no un archivo',
    ENOTDIR: 'una parte de la ruta no es una carpeta',
    EROFS: 'está en un disco de solo lectura',
  };
  const reason = reasons[error.code];
  return reason ? `${path}: ${reason} (${error.code})` : null;
}
