// "PixelForge 5x7": a bitmap font drawn for this project (free license, see
// docs/FUENTE.md). Capitals and digits are 5x7, lowercase has a 5-pixel x-height
// with descenders, and Spanish accents, ñ, ü, ¿ and ¡ are included.

/** Rows of one text line: 2 for accents on capitals, 7 for the body, 2 for descenders. */
export const FONT_HEIGHT = 11;
/** Empty pixels between letters. */
export const LETTER_SPACING = 1;
/** Empty pixels between lines. */
export const LINE_SPACING = 1;
const BODY_TOP = 2;

interface Glyph {
  width: number;
  /** One string per row, '#' = pixel. Row 0 is at `top` in the line. */
  rows: string[];
  top: number;
}

/** Rows separated by "|". Glyphs start at the top of the body (row 2) unless they say otherwise. */
const SOURCE: Record<string, string> = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###',
  J: '..###|...#.|...#.|...#.|#..#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  a: '.....|.....|.###.|....#|.####|#...#|.####',
  b: '#....|#....|####.|#...#|#...#|#...#|####.',
  c: '....|....|.###|#...|#...|#...|.###',
  d: '....#|....#|.####|#...#|#...#|#...#|.####',
  e: '.....|.....|.###.|#...#|#####|#....|.###.',
  f: '..##|.#..|####|.#..|.#..|.#..|.#..',
  g: '.....|.....|.####|#...#|#...#|#...#|.####|....#|.###.',
  h: '#....|#....|####.|#...#|#...#|#...#|#...#',
  i: '#|.|#|#|#|#|#',
  j: '..#|...|..#|..#|..#|..#|..#|..#|##.',
  k: '#...|#...|#..#|#.#.|##..|#.#.|#..#',
  l: '#.|#.|#.|#.|#.|#.|.#',
  m: '.....|.....|####.|#.#.#|#.#.#|#.#.#|#.#.#',
  n: '....|....|###.|#..#|#..#|#..#|#..#',
  o: '.....|.....|.###.|#...#|#...#|#...#|.###.',
  p: '.....|.....|####.|#...#|#...#|#...#|####.|#....|#....',
  q: '.....|.....|.####|#...#|#...#|#...#|.####|....#|....#',
  r: '....|....|#.##|##..|#...|#...|#...',
  s: '....|....|.###|#...|.##.|...#|###.',
  t: '.#..|.#..|####|.#..|.#..|.#..|..##',
  u: '....|....|#..#|#..#|#..#|#..#|.###',
  v: '.....|.....|#...#|#...#|#...#|.#.#.|..#..',
  w: '.....|.....|#...#|#...#|#.#.#|#.#.#|.#.#.',
  x: '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
  y: '.....|.....|#...#|#...#|#...#|#...#|.####|....#|.###.',
  z: '.....|.....|#####|...#.|..#..|.#...|#####',
  '0': '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  '1': '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  '2': '.###.|#...#|....#|...#.|..#..|.#...|#####',
  '3': '.###.|#...#|....#|..##.|....#|#...#|.###.',
  '4': '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  '5': '#####|#....|####.|....#|....#|#...#|.###.',
  '6': '.###.|#....|#....|####.|#...#|#...#|.###.',
  '7': '#####|....#|...#.|..#..|.#...|.#...|.#...',
  '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  '9': '.###.|#...#|#...#|.####|....#|....#|.###.',
  ' ': '...',
  '.': '.|.|.|.|.|.|#',
  ',': '..|..|..|..|..|..|.#|#.',
  ':': '.|.|#|.|.|.|#',
  ';': '..|..|.#|..|..|..|.#|#.',
  '!': '#|#|#|#|#|.|#',
  '¡': '#|.|#|#|#|#|#',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '¿': '..#..|.....|..#..|.#...|#....|#...#|.###.',
  '-': '....|....|....|####|....|....|....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '=': '....|....|####|....|####|....|....',
  '(': '.#|#.|#.|#.|#.|#.|.#',
  ')': '#.|.#|.#|.#|.#|.#|#.',
  '[': '##|#.|#.|#.|#.|#.|##',
  ']': '##|.#|.#|.#|.#|.#|##',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  "'": '#|#|.|.|.|.|.',
  '"': '#.#|#.#|...|...|...|...|...',
  _: '.....|.....|.....|.....|.....|.....|#####',
  '*': '.....|#.#.#|.###.|#####|.###.|#.#.#|.....',
  '#': '.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.',
  '%': '##..#|##..#|...#.|..#..|.#...|#..##|#..##',
  '&': '.##..|#..#.|#.#..|.#...|#.#.#|#..#.|.##.#',
  '<': '...#|..#.|.#..|#...|.#..|..#.|...#',
  '>': '#...|.#..|..#.|...#|..#.|.#..|#...',
  '@': '.###.|#...#|#.###|#.#.#|#.###|#....|.###.',
  $: '..#..|.####|#.#..|.###.|..#.#|####.|..#..',
};

type Accent = 'acute' | 'diaeresis' | 'tilde';

/** Accent rows for a glyph of the given width: one or two rows of pixels above the letter. */
function accentRows(accent: Accent, width: number): string[] {
  const row = (cols: number[]): string =>
    Array.from({ length: width }, (_, x) => (cols.includes(x) ? '#' : '.')).join('');
  const center = Math.floor(width / 2);
  if (accent === 'acute') return [row([Math.min(width - 1, center + 1)])];
  if (accent === 'diaeresis') return [row(width >= 4 ? [1, width - 2] : [0, width - 1])];
  return width >= 5 ? [row([1, 2, 4]), row([0, 3])] : [row([1, 3]), row([0, 2])];
}

const ACCENTED: Record<string, [string, Accent]> = {
  á: ['a', 'acute'],
  é: ['e', 'acute'],
  í: ['i', 'acute'],
  ó: ['o', 'acute'],
  ú: ['u', 'acute'],
  ü: ['u', 'diaeresis'],
  ñ: ['n', 'tilde'],
  Á: ['A', 'acute'],
  É: ['E', 'acute'],
  Í: ['I', 'acute'],
  Ó: ['O', 'acute'],
  Ú: ['U', 'acute'],
  Ü: ['U', 'diaeresis'],
  Ñ: ['N', 'tilde'],
};

function parse(source: string, top = BODY_TOP): Glyph {
  const rows = source.split('|');
  return { width: Math.max(...rows.map((r) => r.length)), rows, top };
}

function buildFont(): Map<string, Glyph> {
  const font = new Map<string, Glyph>();
  for (const [char, source] of Object.entries(SOURCE)) font.set(char, parse(source));
  // The i keeps its own shape: the accent takes the place of the dot, shifted right.
  font.set('í', parse('.#|..|#.|#.|#.|#.|#.'));
  for (const [char, [base, accent]] of Object.entries(ACCENTED)) {
    if (font.has(char)) continue;
    const glyph = font.get(base);
    if (!glyph) continue;
    const accentLines = accentRows(accent, glyph.width);
    if (base === base.toUpperCase()) {
      // Capitals: the accent goes in the two rows reserved above the body.
      const above = accentLines.length === 2 ? accentLines : [...accentLines, '.'.repeat(glyph.width)];
      font.set(char, { width: glyph.width, rows: [...above, ...glyph.rows], top: 0 });
    } else {
      // Lowercase: the accent replaces the empty rows above the x-height (or the dot of the i).
      const rows = [...glyph.rows];
      accentLines.forEach((line, i) => (rows[i] = line));
      if (accentLines.length === 1) rows[1] = '.'.repeat(glyph.width);
      font.set(char, { width: glyph.width, rows, top: glyph.top });
    }
  }
  return font;
}

const FONT = buildFont();
const FALLBACK = FONT.get('?') as Glyph;

/** Characters the font can draw; anything else is drawn as "?". */
export const FONT_CHARACTERS: readonly string[] = [...FONT.keys()];

/** A rendered text: 1 = pixel of a letter. */
export interface TextBitmap {
  width: number;
  height: number;
  mask: Uint8Array;
}

/** Draws text (lines separated by \n) at an integer scale (1 = 1 pixel per font pixel). */
export function renderText(text: string, scale = 1): TextBitmap {
  const s = Math.max(1, Math.floor(scale));
  const lines = text.split('\n').map((line) => [...line].map((c) => FONT.get(c) ?? FALLBACK));
  const lineWidth = (glyphs: Glyph[]): number =>
    glyphs.reduce((sum, g) => sum + g.width, 0) + Math.max(0, glyphs.length - 1) * LETTER_SPACING;
  const width = Math.max(1, ...lines.map(lineWidth)) * s;
  const height = (lines.length * FONT_HEIGHT + (lines.length - 1) * LINE_SPACING) * s;
  const mask = new Uint8Array(width * height);
  lines.forEach((glyphs, lineIndex) => {
    let penX = 0;
    const lineTop = lineIndex * (FONT_HEIGHT + LINE_SPACING);
    for (const glyph of glyphs) {
      glyph.rows.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
          if (row[c] !== '#') continue;
          const fx = penX + c;
          const fy = lineTop + glyph.top + r;
          for (let dy = 0; dy < s; dy++)
            mask.fill(1, (fy * s + dy) * width + fx * s, (fy * s + dy) * width + fx * s + s);
        }
      });
      penX += glyph.width + LETTER_SPACING;
    }
  });
  return { width, height, mask };
}
