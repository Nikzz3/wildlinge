/** Alpine sign lettering, cut from gold with a dark enamel edge. */
import { type Bitmap, bitmapFromRows, createBitmap, parseColor, setPixel } from '../core/bitmap';
import type { Gfx } from '../core/contracts';
import { lazy } from './fx';

const LETTERS: Record<string, string[]> = {
  W: [
    '###.........###',
    '.###.......###.',
    '.###.......###.',
    '.###...#...###.',
    '..###.###.###..',
    '..###.###.###..',
    '..###########..',
    '...#########...',
    '...####.####...',
    '...###...###...',
    '....#.....#....',
  ],
  I: [
    '#####',
    '#####',
    '.###.',
    '.###.',
    '.###.',
    '.###.',
    '.###.',
    '.###.',
    '.###.',
    '#####',
    '#####',
  ],
  L: [
    '####.....',
    '####.....',
    '.###.....',
    '.###.....',
    '.###.....',
    '.###.....',
    '.###.....',
    '.###...##',
    '.########',
    '#########',
    '########.',
  ],
  D: [
    '#######...',
    '########..',
    '.########.',
    '.###...###',
    '.###...###',
    '.###...###',
    '.###...###',
    '.###...###',
    '.########.',
    '########..',
    '#######...',
  ],
  N: [
    '####...###',
    '####...###',
    '#####..###',
    '######.###',
    '##########',
    '##########',
    '###.######',
    '###..#####',
    '###...####',
    '###...####',
    '###....###',
  ],
  G: [
    '..#######.',
    '.#########',
    '#########.',
    '###.......',
    '###.......',
    '###..#####',
    '###..#####',
    '###....###',
    '##########',
    '.########.',
    '..######..',
  ],
  E: [
    '#########',
    '########.',
    '.#######.',
    '.###.....',
    '.#######.',
    '.######..',
    '.#####...',
    '.###.....',
    '.#######.',
    '########.',
    '#########',
  ],
};

export interface LogoWord {
  letters: { full: Bitmap; face: Bitmap; x: number }[];
  w: number;
  h: number;
}

const GOLD = ['#fffde2', '#fff4b3', '#ffde76', '#ffbc48', '#ff993d', '#ffb439', '#ffdf61'].map(parseColor);

function blockWord(word: string): LogoWord {
  const w = [...word].reduce((n, ch) => n + LETTERS[ch]![0]!.length * 2 + 3, 1);
  const arch = word.length > 4 ? 5 : 1;
  const h = 30 + arch;
  let left = 0;
  const letters = [...word].map((ch) => {
    const rows = LETTERS[ch]!;
    const width = rows[0]!.length * 2 + 4;
    const full = createBitmap(width, h);
    const face = createBitmap(width, h);
    const rise = (x: number) => Math.round(arch * ((left + x - w / 2) / (w / 2)) ** 2);
    const ink = (x: number, y: number) => rows[Math.floor((y - rise(x) - 2) / 2)]?.[Math.floor((x - 2) / 2)] === '#';
    // Extrude from back to front, then bevel the lit face.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < width; x++) {
        if (!ink(x, y)) continue;
        for (let d = -2; d <= 5; d++) {
          const r = d === -2 || d === 5 ? 1 : 2;
          for (let k = -r; k <= r; k++) setPixel(full, x + k, y + d, parseColor('#101632'));
        }
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < width; x++) {
        if (!ink(x, y)) continue;
        for (let d = 1; d <= 3; d++) setPixel(full, x, y + d, parseColor(d === 3 ? '#86323b' : '#c3542c'));
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < width; x++) {
        if (!ink(x, y)) continue;
        const r = y - rise(x) - 2;
        let gold = GOLD[Math.floor(r * GOLD.length / 22)]!;
        if (!ink(x, y - 1) || !ink(x - 1, y)) gold = parseColor('#fffde6');
        else if (!ink(x, y + 1) || !ink(x + 1, y)) gold = parseColor('#e6742e');
        else if (r === 11) gold = parseColor('#ffe880');
        setPixel(full, x, y, gold);
        setPixel(face, x, y, parseColor('#ffffff'));
      }
    }
    const letter = { full, face, x: left };
    left += width - 1;
    return letter;
  });
  return { letters, w, h };
}

export const titleLogo = lazy(() => blockWord('WILDLINGE'));
export const endLogo = lazy(() => blockWord('ENDE'));

export function drawWord(gfx: Gfx, word: LogoWord, x: number, y: number): void {
  for (const l of word.letters) gfx.drawBitmap(l.full, x + l.x, y);
}

export function drawShine(gfx: Gfx, word: LogoWord, x: number, y: number, shineX: number): void {
  for (let row = 0; row < word.h; row += 2) {
    gfx.clipped(x + shineX - row / 2, y + row, 5, 2, () => {
      for (const l of word.letters) {
        if (l.x > shineX + 5 || l.x + l.face.w < shineX - row / 2) continue;
        gfx.drawBitmap(l.face, x + l.x, y, { alpha: 0.67 });
      }
    });
  }
}

export const copyrightSign = lazy(() =>
  bitmapFromRows(['..###..', '.#...#.', '#.###.#', '#.#...#', '#.###.#', '.#...#.', '..###..'], { '#': '#ffffff' }),
);
