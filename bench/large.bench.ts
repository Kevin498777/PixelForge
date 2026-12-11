// npm run bench: the largest project the editor allows, 512x512 with 100 frames
// (one layer with a moving shape plus a static background layer), to see what
// stays fluid and what takes noticeable time at that size.
import { describe, expect, it } from 'vitest';
import {
  addFrame,
  compositeFrame,
  createCachingPngCodec,
  createCel,
  createPainter,
  createProject,
  DEFAULT_PAINT_OPTIONS,
  encodeGif,
  encodePng,
  floodFillIndices,
  PixelRecorder,
  plotLine,
  projectFromZip,
  projectToZip,
  purePngCodec,
  renderFrame,
  writePacked,
  type Project,
} from '../core/src';
import { measure, report } from './measure';

const SIZE = 512;
const FRAMES = 100;

function makeLargeProject(): Project {
  const project = createProject({ name: 'grande', width: SIZE, height: SIZE });
  project.layers.unshift({ id: 'l2', name: 'Fondo', visible: true, opacity: 1, locked: false, blendMode: 'normal' });
  const background = createCel(SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i++)
    writePacked(background, i, ((i % SIZE) >> 5) % 2 === 0 ? 0x203040ff : 0x304050ff);
  for (let f = 1; f < FRAMES; f++) addFrame(project, f).command.redo();
  project.frames.forEach((frame, f) => {
    const cel = createCel(SIZE, SIZE);
    const cx = (f * 5) % SIZE;
    for (let y = 200; y < 312; y++)
      for (let x = 0; x < 64; x++) writePacked(cel, y * SIZE + ((cx + x) % SIZE), 0xff8800ff);
    frame.cels = { l1: cel, l2: background };
  });
  return project;
}

describe('benchmark del proyecto más grande: 512x512, 100 frames, 2 capas', () => {
  it('mide abrir, guardar, componer, pintar y exportar', () => {
    const project = makeLargeProject();
    const zip = projectToZip(project, purePngCodec);
    const stroke = (): void => {
      const cel = project.frames[0]!.cels.l1!;
      const recorder = new PixelRecorder(cel);
      const paint = createPainter(
        { width: SIZE, height: SIZE, original: (i) => recorder.original(i), write: (i, c) => recorder.setIndex(i, c) },
        0x00ff00ff,
        { ...DEFAULT_PAINT_OPTIONS, size: 8 } as typeof DEFAULT_PAINT_OPTIONS,
      );
      for (let k = 0; k < 300; k++)
        plotLine((k * 3) % SIZE, (k * 7) % SIZE, (k * 3 + 5) % SIZE, (k * 7 + 9) % SIZE, paint);
      recorder.commit('bench')?.undo();
    };
    const codec = createCachingPngCodec();
    projectToZip(project, codec);
    const rows = [
      { name: 'componer un frame 512x512', ms: measure(() => compositeFrame(project, 7)).median, budget: 16.7 },
      { name: 'trazo de lápiz de 300 segmentos + deshacer', ms: measure(stroke).median, budget: 16.7 },
      {
        name: 'balde sobre 512x512 vacío',
        ms: measure(() => floodFillIndices(createCel(SIZE, SIZE), 10, 10, { tolerance: 0, contiguous: true })).median,
        budget: 100,
      },
      {
        name: 'autoguardado tras un trazo (solo la celda pintada)',
        ms: measure(
          () => {
            const cel = project.frames[3]!.cels.l1!;
            cel.data[0] = ((cel.data[0] ?? 0) + 1) & 255;
            projectToZip(project, codec);
            encodePng(renderFrame(project, 0, { scale: 1, background: null }));
          },
          3,
          0,
        ).median,
        budget: 500,
      },
      {
        name: `guardar el .zip completo (${(zip.length / 1e6).toFixed(1)} MB)`,
        ms: measure(() => projectToZip(project, purePngCodec), 2, 0).median,
        budget: 15_000,
      },
      {
        name: 'abrir el .zip completo',
        ms: measure(() => projectFromZip(zip, purePngCodec), 2, 0).median,
        budget: 15_000,
      },
      {
        name: 'exportar GIF de 100 frames',
        ms: measure(
          () =>
            encodeGif(
              project.frames.map((_, i) => ({ cel: compositeFrame(project, i), delay: 83 })),
              { repeat: 0 },
            ),
          1,
          0,
        ).median,
        budget: 30_000,
      },
    ];
    report('Benchmark del proyecto más grande (512x512, 100 frames, 2 capas)', rows);
    for (const row of rows) expect(row.ms).toBeLessThan(row.budget * 5);
  });
});
