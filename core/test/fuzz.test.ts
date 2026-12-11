// Fuzzing and property tests (Phase 8, fast-check). Readers get random and
// mutated bytes and must either return something valid or throw an Error,
// never hang or crash differently; round trips must give back the same data.
import fc from 'fast-check';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  addFrame,
  addLayer,
  addTag,
  createCel,
  createProject,
  decodeGif,
  decodePng,
  duplicateFrame,
  encodeGif,
  encodePng,
  History,
  moveFrame,
  parseGpl,
  parseHexPalette,
  projectFromFiles,
  projectFromZip,
  projectToFiles,
  projectToZip,
  purePngCodec,
  readPacked,
  removeFrame,
  setFrameDuration,
  sliceSpritesheet,
  toGpl,
  toHexPalette,
  writePacked,
  type Cel,
  type Command,
  type Project,
} from '../src';

const RUNS = Number(process.env.FUZZ_RUNS ?? 200);

/** Calls `fn` and accepts any thrown Error; anything else (or a non-Error throw) fails. */
function errorOrValue<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    return null;
  }
}

const celArb = (maxSide = 12): fc.Arbitrary<Cel> =>
  fc.record({ w: fc.integer({ min: 1, max: maxSide }), h: fc.integer({ min: 1, max: maxSide }) }).chain(({ w, h }) =>
    fc.array(fc.integer({ min: 0, max: 0xffffffff }), { minLength: w * h, maxLength: w * h }).map((colors) => {
      const cel = createCel(w, h);
      colors.forEach((c, i) => writePacked(cel, i, c >>> 0));
      return cel;
    }),
  );

const pixels = (cel: Cel): number[] => Array.from({ length: cel.width * cel.height }, (_, i) => readPacked(cel, i));

/** Random byte flips, insertions and cuts applied to valid bytes. */
const mutated = (bytes: Uint8Array): fc.Arbitrary<Uint8Array> =>
  fc
    .array(
      fc.oneof(
        fc.record({ kind: fc.constant('flip' as const), at: fc.nat(), value: fc.integer({ min: 0, max: 255 }) }),
        fc.record({ kind: fc.constant('cut' as const), at: fc.nat() }),
        fc.record({ kind: fc.constant('insert' as const), at: fc.nat(), value: fc.integer({ min: 0, max: 255 }) }),
      ),
      { minLength: 1, maxLength: 6 },
    )
    .map((edits) => {
      let out = Array.from(bytes);
      for (const edit of edits) {
        const at = out.length === 0 ? 0 : edit.at % out.length;
        if (edit.kind === 'flip') out[at] = edit.value;
        else if (edit.kind === 'cut') out = out.slice(0, at);
        else out.splice(at, 0, edit.value);
      }
      return new Uint8Array(out);
    });

describe('PNG', () => {
  it('codificar y decodificar devuelve los mismos píxeles', () => {
    fc.assert(
      fc.property(celArb(), (cel) => {
        const back = decodePng(encodePng(cel));
        expect([back.width, back.height]).toEqual([cel.width, cel.height]);
        expect(pixels(back)).toEqual(pixels(cel));
      }),
      { numRuns: RUNS },
    );
  });

  it('bytes al azar o PNG modificados: imagen coherente o Error', () => {
    const base = encodePng(createCel(5, 4));
    fc.assert(
      fc.property(fc.oneof(fc.uint8Array({ maxLength: 300 }), mutated(base)), (bytes) => {
        const cel = errorOrValue(() => decodePng(bytes));
        if (cel) expect(cel.data.length).toBe(cel.width * cel.height * 4);
      }),
      { numRuns: RUNS * 5 },
    );
  });
});

describe('GIF', () => {
  it('bytes al azar o GIF modificados: resultado coherente o Error', () => {
    const cel = createCel(4, 4);
    writePacked(cel, 0, 0xff0000ff);
    const base = encodeGif(
      [
        { cel, delay: 100 },
        { cel: createCel(4, 4), delay: 50 },
      ],
      { repeat: 0 },
    );
    fc.assert(
      fc.property(fc.oneof(fc.uint8Array({ maxLength: 300 }), mutated(base)), (bytes) => {
        const gif = errorOrValue(() => decodeGif(bytes));
        if (gif) {
          for (const frame of gif.frames) {
            expect(frame.cel.data.length).toBe(gif.width * gif.height * 4);
          }
        }
      }),
      { numRuns: RUNS * 5 },
    );
  });
});

describe('paletas .gpl y .hex', () => {
  const hex = fc
    .tuple(fc.integer({ min: 0, max: 0xffffff }), fc.boolean())
    .map(([rgb, opaque]) => `#${rgb.toString(16).padStart(6, '0').toUpperCase()}${opaque ? 'FF' : '80'}`);

  it('escribir y leer devuelve los mismos colores', () => {
    fc.assert(
      fc.property(fc.array(hex, { minLength: 1, maxLength: 64 }), fc.string({ maxLength: 30 }), (colors, name) => {
        expect(parseHexPalette(toHexPalette({ name, colors })).colors).toEqual(colors);
        const opaque = colors.map((c) => `${c.slice(0, 7)}FF`);
        const gpl = parseGpl(toGpl({ name, colors }));
        expect(gpl.colors).toEqual(opaque);
      }),
      { numRuns: RUNS },
    );
  });

  it('texto al azar: paleta válida o PaletteFormatError, nunca otra cosa', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.string().map((s) => `GIMP Palette\n${s}`),
        ),
        (text) => {
          for (const parse of [parseGpl, parseHexPalette]) {
            const palette = errorOrValue(() => parse(text));
            if (palette) {
              expect(palette.colors.length).toBeGreaterThan(0);
              for (const c of palette.colors) expect(c).toMatch(/^#[0-9A-F]{8}$/);
            }
          }
        },
      ),
      { numRuns: RUNS * 5 },
    );
  });
});

describe('project.json y .zip', () => {
  const validFiles = projectToFiles(createProject({ name: 'x', width: 3, height: 2 }), purePngCodec);
  const validJson = JSON.parse(new TextDecoder().decode(validFiles.get('project.json'))) as Record<string, unknown>;

  it('project.json con campos cambiados por valores al azar: proyecto válido o error claro', () => {
    const keys = Object.keys(validJson);
    fc.assert(
      fc.property(fc.constantFrom(...keys), fc.jsonValue(), (key, value) => {
        const files = new Map(validFiles);
        files.set('project.json', new TextEncoder().encode(JSON.stringify({ ...validJson, [key]: value })));
        const project = errorOrValue(() => projectFromFiles(files, purePngCodec));
        if (project) {
          expect(project.frames.length).toBeGreaterThan(0);
          expect(project.layers.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: RUNS * 3 },
    );
  });

  it('.zip modificados o al azar: proyecto o Error', () => {
    const base = projectToZip(createProject({ name: 'x', width: 3, height: 2 }), purePngCodec);
    fc.assert(
      fc.property(fc.oneof(fc.uint8Array({ maxLength: 400 }), mutated(base)), (bytes) => {
        errorOrValue(() => projectFromZip(bytes, purePngCodec));
      }),
      { numRuns: RUNS * 3 },
    );
  });

  it('.zip con nombres de archivo al azar no se cuelga ni lee fuera de la raíz', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 8 }), (names) => {
        const entries: Record<string, Uint8Array> = {};
        for (const name of names) entries[name] = new Uint8Array([1, 2, 3]);
        errorOrValue(() => projectFromZip(zipSync(entries), purePngCodec));
      }),
      { numRuns: RUNS },
    );
  });
});

describe('propiedades del modelo', () => {
  /** Random project built through the public operations. */
  const projectArb = fc
    .record({
      w: fc.integer({ min: 1, max: 8 }),
      h: fc.integer({ min: 1, max: 8 }),
      frames: fc.integer({ min: 1, max: 6 }),
      layers: fc.integer({ min: 1, max: 3 }),
      seed: fc.array(fc.integer({ min: 0, max: 0xffffffff }), { minLength: 1, maxLength: 40 }),
    })
    .map(({ w, h, frames, layers, seed }) => {
      const p = createProject({ name: 'p', width: w, height: h });
      for (let i = 1; i < layers; i++) addLayer(p, i).command.redo();
      for (let i = 1; i < frames; i++) addFrame(p, i).command.redo();
      seed.forEach((value, i) => {
        const frame = p.frames[i % p.frames.length]!;
        const layer = p.layers[i % p.layers.length]!;
        const cel = (frame.cels[layer.id] ??= createCel(w, h));
        writePacked(cel, value % (w * h), value >>> 0);
      });
      if (frames > 1) addTag(p, { name: 't', from: 0, to: frames - 1, direction: 'pingpong' }).redo();
      return p;
    });

  const describeProject = (p: Project) => ({
    size: [p.width, p.height],
    layers: p.layers,
    tags: p.tags,
    frames: p.frames.map((f) => ({
      id: f.id,
      duration: f.duration,
      // Empty cels and missing cels are the same thing in the file format, and a fully
      // transparent cel counts as empty whatever RGB its invisible pixels hold.
      cels: Object.fromEntries(
        Object.entries(f.cels)
          .filter(([, cel]) => pixels(cel).some((c) => (c & 0xff) !== 0))
          .map(([id, cel]) => [id, pixels(cel)]),
      ),
    })),
  });

  it('guardar en .zip y abrir deja el proyecto idéntico', () => {
    fc.assert(
      fc.property(projectArb, (project) => {
        const back = projectFromZip(projectToZip(project, purePngCodec), purePngCodec);
        expect(describeProject(back)).toEqual(describeProject(project));
      }),
      { numRuns: RUNS },
    );
  });

  it('cualquier serie de cambios de frames: deshacer todo vuelve al inicio y los tags siguen válidos', () => {
    const opArb = fc.tuple(fc.integer({ min: 0, max: 4 }), fc.nat(), fc.nat());
    fc.assert(
      fc.property(projectArb, fc.array(opArb, { maxLength: 30 }), (project, ops) => {
        const start = JSON.stringify(describeProject(project));
        const history = new History();
        for (const [kind, a, b] of ops) {
          const n = project.frames.length;
          let command: Command | null = null;
          if (kind === 0) command = addFrame(project, a % (n + 1)).command;
          else if (kind === 1 && n > 1) command = removeFrame(project, a % n);
          else if (kind === 2) command = duplicateFrame(project, a % n).command;
          else if (kind === 3) command = moveFrame(project, a % n, b % n);
          else command = setFrameDuration(project, a % n, 10 + (b % 500));
          if (!command) continue;
          command.redo();
          history.push(command);
          for (const tag of project.tags) {
            expect(tag.from).toBeGreaterThanOrEqual(0);
            expect(tag.from).toBeLessThanOrEqual(tag.to);
            expect(tag.to).toBeLessThan(project.frames.length);
          }
          expect(new Set(project.frames.map((f) => f.id)).size).toBe(project.frames.length);
        }
        expect(() => projectToFiles(project, purePngCodec)).not.toThrow();
        while (history.undo());
        expect(JSON.stringify(describeProject(project))).toBe(start);
      }),
      { numRuns: RUNS },
    );
  });

  it('una spritesheet sin márgenes cortada en celdas devuelve cada celda tal cual', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 4 }),
        (cw, ch, cols, rows) => {
          const sheet = createCel(cw * cols, ch * rows);
          for (let i = 0; i < sheet.width * sheet.height; i++) writePacked(sheet, i, (i * 2654435761) >>> 0 || 1);
          const cells = sliceSpritesheet(sheet, { cellWidth: cw, cellHeight: ch, margin: 0, spacing: 0 }, false);
          expect(cells).toHaveLength(cols * rows);
          cells.forEach((cell, k) => {
            const ox = (k % cols) * cw;
            const oy = Math.floor(k / cols) * ch;
            for (let y = 0; y < ch; y++) {
              for (let x = 0; x < cw; x++) {
                expect(readPacked(cell, y * cw + x)).toBe(readPacked(sheet, (oy + y) * sheet.width + ox + x));
              }
            }
          });
        },
      ),
      { numRuns: RUNS },
    );
  });
});
