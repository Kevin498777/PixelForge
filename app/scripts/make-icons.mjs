// Draws the app icons (pixel art, 16x16) and writes them as PNG to app/public/icons
// and, if the Android project exists, its launcher icons and splash screens.
// Run with: npm run icons -w app. The PNGs are committed, so this only runs when the art changes.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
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

const SPLASH_BG = [0x16, 0x18, 0x1d]; // the app background (--bg)

/**
 * The art centered in a `width` x `height` image, `scale` px per art pixel.
 * `background`: color behind the art, or null for transparent. `round`: cut to a circle.
 */
function draw(width, height, scale, { background = COLORS.B, round = false } = {}) {
  const ox = Math.floor((width - 16 * scale) / 2);
  const oy = Math.floor((height - 16 * scale) / 2);
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ax = Math.floor((x - ox) / scale);
      const ay = Math.floor((y - oy) / scale);
      const key = x >= ox && y >= oy && ax < 16 && ay < 16 ? ART[ay][ax] : '.';
      const color = COLORS[key] ?? background;
      const inside = !round || (x + 0.5 - width / 2) ** 2 + (y + 0.5 - height / 2) ** 2 <= (width / 2) ** 2;
      if (color && inside) png.data.set([...color, 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(png);
}

/** The art centered in a square of (16 + 2 * pad) cells, scaled to `size` px with whole pixels. */
function render(size, pad, options) {
  return draw(size, size, Math.floor(size / (16 + 2 * pad)), options);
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

// --- Android (Capacitor project in app/android) -----------------------------------

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src', 'main', 'res');
if (existsSync(res)) {
  const written = [];
  const write = (folder, name, bytes) => {
    mkdirSync(join(res, folder), { recursive: true });
    writeFileSync(join(res, folder, name), bytes);
    written.push(`${folder}/${name}`);
  };
  // Density: icon scale and the portrait splash size Capacitor uses.
  const densities = {
    mdpi: [1, 320, 480],
    hdpi: [1.5, 480, 800],
    xhdpi: [2, 720, 1280],
    xxhdpi: [3, 960, 1600],
    xxxhdpi: [4, 1280, 1920],
  };
  for (const [density, [factor, short, long]] of Object.entries(densities)) {
    const icon = 48 * factor;
    write(`mipmap-${density}`, 'ic_launcher.png', render(icon, 2));
    write(`mipmap-${density}`, 'ic_launcher_round.png', render(icon, 3, { round: true }));
    // Adaptive icon foreground: 108 dp, of which the launcher may show only the central 66 dp circle.
    write(`mipmap-${density}`, 'ic_launcher_foreground.png', render(108 * factor, 7, { background: null }));
    // Splash screens (Android 11 and older): the art at about a quarter of the short side.
    const scale = Math.max(1, Math.floor(short / 4 / 16));
    write(`drawable-port-${density}`, 'splash.png', draw(short, long, scale, { background: SPLASH_BG }));
    write(`drawable-land-${density}`, 'splash.png', draw(long, short, scale, { background: SPLASH_BG }));
  }
  write('drawable', 'splash.png', draw(480, 320, 5, { background: SPLASH_BG }));
  console.log(`Íconos y pantallas de carga de Android: ${written.length} archivos en ${res}`);
}
