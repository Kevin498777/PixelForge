// Draws the app icons (pixel art, 16x16) and writes them as PNG to app/public/icons.
// Run with: npm run icons -w app. The PNGs are committed, so this only runs when the art changes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const COLORS = {
  B: [0x1d, 0x2b, 0x53], // background
  A: [0xc2, 0xc3, 0xc7], // anvil
  W: [0xff, 0xf1, 0xe8], // anvil highlight
  D: [0x5f, 0x57, 0x4f], // anvil shadow
  S: [0xff, 0xa3, 0x00], // spark
  Y: [0xff, 0xec, 0x27], // spark center
  R: [0xff, 0x00, 0x4d], // hot pixel
};

// An anvil with sparks: "forge" of pixels.
const ART = [
  '......Y.........',
  '.....YSY....Y...',
  '......Y....YSY..',
  '............Y...',
  '..R.............',
  '.RSR............',
  '..R.............',
  '..WWWWWWWWWWWW..',
  'AAAAAAAAAAAAAAD.',
  '.AAAAAAAAAAAADD.',
  '....AAAAAAAD....',
  '.....AAAAAD.....',
  '.....AAAAAD.....',
  '....AAAAAAAD....',
  '...AAAAAAAAAD...',
  '...DDDDDDDDDD...',
];

/** The art centered in a square of (16 + 2 * pad) cells, scaled to `size` px with whole pixels. */
function render(size, pad) {
  const cells = 16 + 2 * pad;
  const scale = Math.floor(size / cells);
  const offset = Math.floor((size - 16 * scale) / 2);
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ax = Math.floor((x - offset) / scale);
      const ay = Math.floor((y - offset) / scale);
      const key = x >= offset && y >= offset && ax < 16 && ay < 16 ? ART[ay][ax] : '.';
      const [r, g, b] = COLORS[key] ?? COLORS.B;
      png.data.set([r, g, b, 255], (y * size + x) * 4);
    }
  }
  return PNG.sync.write(png);
}

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });
const files = {
  'icon-192.png': render(192, 2),
  'icon-512.png': render(512, 2),
  // Maskable: the OS may cut up to a circle of 80 %; the art stays inside.
  'icon-maskable-512.png': render(512, 5),
  'apple-touch-icon.png': render(180, 3),
  'favicon-32.png': render(32, 0),
};
for (const [name, bytes] of Object.entries(files)) writeFileSync(join(out, name), bytes);
console.log(`Íconos escritos en ${out}: ${Object.keys(files).join(', ')}`);
