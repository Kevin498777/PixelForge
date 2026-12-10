// Browser benchmark (npm run dev, then open /bench.html): paints and plays a
// 128x128 project with 8 layers and 24 frames through the real renderer.
// Only served by the dev server; the build includes index.html only.
import { createCachingPngCodec, projectToZip } from '@pixelforge/core';
import { makeBenchProject } from '../../bench/project';
import { Editor } from './editor';
import { Renderer } from './render/renderer';
import { getTool } from './tools';
import { fitViewport } from './viewport';

const FRAME_MS = 16.7;

function median(times: number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function time(fn: () => void): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

async function run(): Promise<{ name: string; ms: number; budget: number }[]> {
  const canvas = document.querySelector<HTMLCanvasElement>('#canvas');
  if (!canvas) throw new Error('Falta el canvas');
  const editor = new Editor(makeBenchProject());
  const renderer = new Renderer(canvas, editor);
  editor.setViewport(fitViewport(128, 128, canvas.clientWidth, canvas.clientHeight));
  // Let the first layout and render happen.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  editor.selectLayer('l4');
  renderer.renderNow();

  // Pencil stroke of size 3 in the middle layer: each sample paints and redraws.
  editor.setOptions({ size: 3 });
  const pencil = getTool('pencil');
  const strokeTimes: number[] = [];
  const at = (k: number) => ({
    x: 10 + (k % 100),
    y: 20 + Math.round(30 * Math.sin(k / 9)),
    slot: 'primary' as const,
    shift: false,
    alt: false,
  });
  pencil.begin(editor, at(0));
  for (let k = 1; k < 300; k++) {
    strokeTimes.push(
      time(() => {
        pencil.move(editor, at(k));
        renderer.renderNow();
      }),
    );
  }
  pencil.end(editor, at(300));

  // Playback: every frame composited from the layers, then from the playback cache.
  const frameTimes = (): number[] =>
    editor.project.frames.map((_, f) =>
      time(() => {
        editor.selectFrame(f);
        renderer.renderNow();
      }),
    );
  editor.playing = false;
  const uncached = [...frameTimes(), ...frameTimes()];
  editor.playing = true;
  frameTimes();
  const cached = frameTimes();
  editor.playing = false;

  // Autosave copy: the whole project once, then after one more stroke.
  const codec = createCachingPngCodec();
  const firstCopy = time(() => projectToZip(editor.project, codec));
  pencil.begin(editor, at(0));
  pencil.move(editor, at(40));
  pencil.end(editor, at(40));
  const nextCopy = time(() => projectToZip(editor.project, codec));

  return [
    { name: 'Trazo de lápiz: pintar y redibujar (por muestra)', ms: median(strokeTimes), budget: FRAME_MS },
    { name: 'Reproducir: cambiar de frame y componer 8 capas', ms: median(uncached), budget: FRAME_MS },
    { name: 'Reproducir con la caché de frames', ms: median(cached), budget: FRAME_MS },
    { name: 'Autoguardado: primera copia del proyecto', ms: firstCopy, budget: 1500 },
    { name: 'Autoguardado: copia tras un trazo', ms: nextCopy, budget: 100 },
  ];
}

const status = document.querySelector('#status');
const table = document.querySelector('#results');
run()
  .then((rows) => {
    if (table) {
      table.innerHTML = '<tr><th>Medida</th><th>ms (mediana)</th><th>Límite</th><th></th></tr>';
      for (const r of rows) {
        const tr = document.createElement('tr');
        for (const text of [r.name, r.ms.toFixed(2), `${r.budget}`, r.ms <= r.budget ? 'OK' : 'LENTO']) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        table.append(tr);
      }
    }
    if (status) status.textContent = 'Listo.';
    Object.assign(window, { benchResults: rows });
  })
  .catch((error: unknown) => {
    if (status) status.textContent = `Error: ${error instanceof Error ? error.message : String(error)}`;
  });
