// npm run bench: times of the /core work behind painting, playback and autosave,
// on a 128x128 project with 8 layers and 24 frames. The browser side (drawing
// on screen) is measured by app/bench.html (npm run dev, then /bench.html).
import { describe, expect, it } from 'vitest';
import {
  compositeFrame,
  createCachingPngCodec,
  createPainter,
  DEFAULT_PAINT_OPTIONS,
  encodePng,
  PixelRecorder,
  plotLine,
  projectToZip,
  purePngCodec,
  renderFrame,
} from '../core/src';
import { measure, report } from './measure';
import { makeBenchProject } from './project';

const project = makeBenchProject();

/** Budgets: one frame at 60 fps is 16.7 ms. The autosave runs a few seconds after editing, off the stroke. */
const FRAME = 16.7;

describe('benchmark de /core: 128x128, 8 capas, 24 frames', () => {
  it('mide componer, pintar y autoguardar', () => {
    const stroke = (): void => {
      const cel = project.frames[0]?.cels.l8;
      if (!cel) return;
      const recorder = new PixelRecorder(cel);
      const paint = createPainter(
        {
          width: cel.width,
          height: cel.height,
          original: (i) => recorder.original(i),
          write: (i, c) => recorder.setIndex(i, c),
        },
        0xff0000ff,
        DEFAULT_PAINT_OPTIONS,
      );
      for (let k = 0; k < 300; k++) plotLine(k % 128, (k * 7) % 128, (k + 1) % 128, (k * 7 + 3) % 128, paint);
      recorder.commit('bench')?.undo();
    };
    const rows = [
      { name: 'componer un frame (8 capas)', ms: measure(() => compositeFrame(project, 5)).median, budget: FRAME },
      { name: 'trazo de lápiz de 300 segmentos + deshacer', ms: measure(stroke).median, budget: FRAME },
      {
        name: 'copia de autoguardado (.zip + miniatura)',
        ms: measure(
          () => {
            projectToZip(project, purePngCodec);
            encodePng(renderFrame(project, 0, { scale: 1, background: null }));
          },
          3,
          0,
        ).median,
        budget: 1000,
      },
      {
        name: 'autoguardado tras un trazo (solo la celda pintada)',
        ms: (() => {
          const codec = createCachingPngCodec();
          projectToZip(project, codec);
          const cel = project.frames[3]?.cels.l2;
          return measure(() => {
            if (cel) cel.data[0] = ((cel.data[0] ?? 0) + 1) & 255;
            projectToZip(project, codec);
            encodePng(renderFrame(project, 0, { scale: 1, background: null }));
          }).median;
        })(),
        budget: 50,
      },
    ];
    report('Benchmark de /core (128x128, 8 capas, 24 frames)', rows);
    // A loose check, so a big slowdown fails loudly; the table is the real result.
    for (const row of rows) expect(row.ms).toBeLessThan(row.budget * 5);
  });
});
