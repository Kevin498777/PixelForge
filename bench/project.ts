// The project used by the benchmarks: the size Phase 5 asks to stay fluid.
import { createProject, type Project } from '../core/src';

export const BENCH_SIZE = 128;
export const BENCH_LAYERS = 8;
export const BENCH_FRAMES = 24;

/**
 * 128x128, 8 layers, 24 frames, every cel with content: a few shapes per layer
 * that move from frame to frame, some semi-transparent, plus scattered noise,
 * so compositing and PNG compression do real work.
 */
export function makeBenchProject(): Project {
  const project = createProject({ name: 'benchmark', width: BENCH_SIZE, height: BENCH_SIZE });
  project.layers = Array.from({ length: BENCH_LAYERS }, (_, i) => ({
    id: `l${i + 1}`,
    name: `Capa ${i + 1}`,
    visible: true,
    opacity: i % 3 === 2 ? 0.6 : 1,
    locked: false,
    blendMode: i === 5 ? 'multiply' : 'normal',
  }));
  let seed = 7;
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  project.frames = Array.from({ length: BENCH_FRAMES }, (_, f) => ({
    id: f,
    duration: 83,
    cels: Object.fromEntries(
      project.layers.map((layer, l) => {
        const data = new Uint8ClampedArray(BENCH_SIZE * BENCH_SIZE * 4);
        const color = [(l * 53) % 256, (l * 97 + 40) % 256, (l * 31 + 120) % 256];
        const cx = (f * 3 + l * 13) % BENCH_SIZE;
        const cy = (l * 17 + f) % BENCH_SIZE;
        for (let y = 0; y < BENCH_SIZE; y++) {
          for (let x = 0; x < BENCH_SIZE; x++) {
            const inside = Math.abs(x - cx) + Math.abs(y - cy) < 28 || random() < 0.02;
            if (!inside) continue;
            data.set([color[0] ?? 0, color[1] ?? 0, color[2] ?? 0, x % 7 === 0 ? 128 : 255], (y * BENCH_SIZE + x) * 4);
          }
        }
        return [layer.id, { width: BENCH_SIZE, height: BENCH_SIZE, data }];
      }),
    ),
  }));
  return project;
}
