// Draws the example project skill/examples/caminante (16x16, 4-frame walk cycle,
// PICO-8 palette) as a pixproj folder. Run: node skill/examples/make-example.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const PICO8 = [
  '000000',
  '1d2b53',
  '7e2553',
  '008751',
  'ab5236',
  '5f574f',
  'c2c3c7',
  'fff1e8',
  'ff004d',
  'ffa300',
  'ffec27',
  '00e436',
  '29adff',
  '83769c',
  'ff77a8',
  'ffccaa',
];
const COLORS = { H: 'ab5236', S: 'ffccaa', E: '000000', B: '29adff', D: '1d2b53', F: '5f574f', O: 'c2c3c7' };

const TOP = [
  '................',
  '......HHHH......',
  '.....HHHHHH.....',
  '.....HSSSSH.....',
  '.....SESSES.....',
  '.....SSSSSS.....',
  '......SSSS......',
  '.....BBBBBB.....',
  '....BBBBBBBB....',
  '....SBBBBBBS....',
  '.....BBBBBB.....',
  '.....DDDDDD.....',
];
// Legs of each frame: contact, passing, contact (other leg forward), passing.
const LEGS = [
  ['.....DD..DD.....', '....DD....DD....', '....DD....DD....', '...FFF....FFF...'],
  ['.....DDDDD......', '......DDD.......', '......DDD.......', '.....FFFF.......'],
  ['.....DD..DD.....', '....DD....DD....', '...DD......DD...', '..FFF......FFF..'],
  ['......DDDDD.....', '.......DDD......', '.......DDD......', '.......FFFF.....'],
];
const SHADOW = ['................', '....OOOOOOOO....'];

function png(rows) {
  const image = new PNG({ width: 16, height: 16 });
  rows.forEach((row, y) =>
    [...row].forEach((key, x) => {
      const hex = COLORS[key];
      if (!hex) return;
      image.data.set(
        [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255],
        (y * 16 + x) * 4,
      );
    }),
  );
  return PNG.sync.write(image);
}

const dir = join(dirname(fileURLToPath(import.meta.url)), 'caminante');
rmSync(dir, { recursive: true, force: true });
mkdirSync(join(dir, 'frames'), { recursive: true });
const frames = LEGS.map((legs, id) => {
  // Passing frames (1 and 3): the body rises one pixel and the legs stretch to stay on the ground.
  const character = id % 2 === 1 ? [...TOP.slice(1), legs[0], ...legs] : [...TOP, ...legs];
  const shadow = [...Array(14).fill('................'), ...SHADOW];
  const path = (layer) => `frames/frame${String(id).padStart(3, '0')}_layer${layer}.png`;
  writeFileSync(join(dir, path('l1')), png(shadow));
  writeFileSync(join(dir, path('l2')), png(character));
  return { id, duration: 125, cels: { l1: path('l1'), l2: path('l2') } };
});
const project = {
  version: 2,
  name: 'Caminante',
  width: 16,
  height: 16,
  fps: 8,
  palette: PICO8.map((c) => `#${c.toUpperCase()}FF`),
  layers: [
    { id: 'l1', name: 'Sombra', visible: true, opacity: 1, locked: false, blendMode: 'normal' },
    { id: 'l2', name: 'Personaje', visible: true, opacity: 1, locked: false, blendMode: 'normal' },
  ],
  frames,
  tags: [{ name: 'caminar', from: 0, to: 3, direction: 'forward' }],
  metadata: {},
};
writeFileSync(join(dir, 'project.json'), `${JSON.stringify(project, null, 2)}\n`);
console.log(`Ejemplo escrito en ${dir}`);
