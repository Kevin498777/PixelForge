import { createCel, createProject, setPixel, type Project } from '../src';

/** A 4x3 project with 2 layers, 2 frames, a tag, palette and drawn pixels. */
export function sampleProject(): Project {
  const project = createProject({ name: 'Prueba', width: 4, height: 3, fps: 8 });
  project.palette = ['#FF0000FF', '#00FF0080', '#00000000'];
  project.layers.push({
    id: 'l2',
    name: 'Contorno',
    visible: false,
    opacity: 0.5,
    locked: true,
    blendMode: 'multiply',
  });

  const base = project.frames[0]!;
  setPixel(base.cels['l1']!, 0, 0, { r: 255, g: 0, b: 0, a: 255 });
  setPixel(base.cels['l1']!, 3, 2, { r: 0, g: 255, b: 0, a: 128 });
  base.cels['l2'] = createCel(4, 3);
  setPixel(base.cels['l2']!, 1, 1, { r: 10, g: 20, b: 30, a: 40 });

  // Second frame leaves l2 empty: empty cels are simply absent.
  const second = createCel(4, 3);
  setPixel(second, 2, 0, { r: 1, g: 2, b: 3, a: 255 });
  project.frames.push({ id: 1, duration: 200, cels: { l1: second } });

  project.tags.push({ name: 'caminar', from: 0, to: 1, direction: 'pingpong' });
  project.metadata = { author: 'test', nested: { list: [1, 2, 3] } };
  return project;
}
