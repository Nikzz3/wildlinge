/**
 * Shared palette + tiny pixel helpers for world art (tiles, buildings).
 * Ramps go from highlight to deepest shade; light comes from the top-left.
 */
import { type Bitmap, bitmapFromRows, blit, createBitmap, getPixel, parseColor, type Rgba, setPixel } from '../core/bitmap';

export const GRASS = { hi: '#edf590', light: '#c1df65', base: '#8ac052', mid: '#5ca64e', dark: '#387c4d', deep: '#235d4d', deepest: '#143e41' } as const;
/** Foliage: cooler and deeper than ground grass so trees separate from it. */
export const TREE = { hi: '#d9e573', light: '#90c454', base: '#5ba054', mid: '#317b52', dark: '#205652', deep: '#163e46', outline: '#122e3c' } as const;
export const PATH = { hi: '#fff3c0', light: '#f3cc89', base: '#e6ba79', mid: '#d89d66', dark: '#b67653', deep: '#754d45' } as const;
export const SAND = { hi: '#fff9df', light: '#fff0b9', base: '#f9df9a', mid: '#eac582', dark: '#d29d66', deep: '#a26b53' } as const;
export const WATER = { foam: '#efffff', hi: '#a1f4e4', light: '#56ddce', base: '#22b5b6', mid: '#1a97a7', dark: '#23738e', deep: '#1c465f' } as const;
export const SNOW = { white: '#fffef2', base: '#e8f6ff', mid: '#cce3fa', dark: '#9ebbe0', deep: '#647eac' } as const;
export const ICE = { hi: '#ffffff', light: '#c3fbff', base: '#78e0fb', mid: '#44b8ee', dark: '#357bd3', deep: '#37458d' } as const;
export const WOOD = { hi: '#f8c478', light: '#de9856', base: '#bc7346', mid: '#98503a', dark: '#733634', deep: '#422735' } as const;
export const STONE = { hi: '#fff1c8', light: '#dfd7bd', base: '#b2afb1', mid: '#7b8093', dark: '#56617e', deep: '#353b57' } as const;
/** Warm alpine rock for cliffs and cave mouths. */
export const ROCK = { hi: '#f6deb4', light: '#dcb293', base: '#ae8c83', mid: '#896c70', dark: '#59485f', deep: '#352d47' } as const;
export const CAVE = { light: '#af9eba', base: '#827797', mid: '#625981', dark: '#494265', deep: '#2a2c50', deepest: '#171a34' } as const;
export const FLOWER = { red: '#ff6750', redDark: '#be3a49', yellow: '#ffe244', yellowDark: '#db8227', white: '#fffbea', whiteShade: '#d7c7d9', blue: '#8799ff', blueDark: '#5b4cc6' } as const;
export const FLAME = { core: '#fffce0', inner: '#ffe068', mid: '#ffa040', outer: '#f06040', rose: '#e83c78', deep: '#a82858' } as const;
export const INDOOR = {
  wallHi: '#fcf6e4', wall: '#f0e4c8', wallMid: '#dccaa4', wallDark: '#bca684',
  trim: '#9c6c48', trimDark: '#6c4630', trimHi: '#c8946a',
  floorHi: '#f5b76e', floor: '#d18a5b', floorMid: '#b66f4b', floorDark: '#8f5142',
  tileA: '#f4eacc', tileB: '#d4d7c5', tileLine: '#b4baa9', tileShade: '#e4e8ec',
  carpet: '#c34741', carpetMid: '#a63742', carpetDark: '#702441', carpetGold: '#f0c048', carpetGoldDark: '#c08c28',
  hall: '#dfe2ec', hallMid: '#c4cadc', hallDark: '#9ea6c0', hallLine: '#848ca8', hallHi: '#f8f8ff', hallInlay: '#5c6c9c',
  glass: '#70c9dc', glassDark: '#30759a', glassHi: '#fff5c7',
  teal: '#40b0a8', tealMid: '#38a098', tealDark: '#287c78', tealDeep: '#1c5450', tealLight: '#88dcd0',
  metal: '#c8ccd8', metalMid: '#a0a4b4', metalDark: '#6c7084', metalDeep: '#484c5c',
  screen: '#48d0b8', screenHi: '#b8fff0', screenDark: '#208878',
  black: '#101010',
} as const;
/** Translucent cast shadow; blends with whatever ground lies underneath (see blendDot). */
export const SHADOW = '#1c284c60';

// ---------------------------------------------------------------------------
// Pixel helpers (only for bitmaps the caller is still building)
// ---------------------------------------------------------------------------

export function canvas(w: number, h: number, fill?: string): Bitmap {
  const b = createBitmap(w, h);
  if (fill) rect(b, 0, 0, w, h, fill);
  return b;
}

export function copyBitmap(src: Bitmap): Bitmap {
  const out = createBitmap(src.w, src.h);
  out.data.set(src.data);
  return out;
}

export function dot(b: Bitmap, x: number, y: number, color: string): void {
  setPixel(b, x, y, parseColor(color));
}

/** Like dot, but coordinates wrap around (for seamless textures). */
export function dotWrap(b: Bitmap, x: number, y: number, color: string): void {
  setPixel(b, ((x % b.w) + b.w) % b.w, ((y % b.h) + b.h) % b.h, parseColor(color));
}

export function rect(b: Bitmap, x: number, y: number, w: number, h: number, color: string): void {
  const c = parseColor(color);
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) setPixel(b, i, j, c);
}

/** Alpha-composites `color` (may be translucent, e.g. SHADOW) over the pixel at (x, y). */
export function blendDot(b: Bitmap, x: number, y: number, color: string): void {
  blendRgba(b, x, y, parseColor(color));
}

/** Alpha-composites src over dst (same size), honouring translucent pixels such as SHADOW. */
export function compositeOver(dst: Bitmap, src: Bitmap): void {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) blendRgba(dst, x, y, getPixel(src, x, y));
}

function blendRgba(b: Bitmap, x: number, y: number, [r, g, bl, a]: Rgba): void {
  if (a === 0 || x < 0 || y < 0 || x >= b.w || y >= b.h) return;
  const [dr, dg, db, da] = getPixel(b, x, y);
  const sa = a / 255;
  const dA = (da / 255) * (1 - sa);
  const oa = sa + dA;
  const mix = (s: number, d: number) => Math.round((s * sa + d * dA) / oa);
  setPixel(b, x, y, [mix(r, dr), mix(g, dg), mix(bl, db), Math.round(oa * 255)]);
}

export function clearPixel(b: Bitmap, x: number, y: number): void {
  setPixel(b, x, y, [0, 0, 0, 0]);
}

/** Draws row-art (see bitmapFromRows) at (x, y). '.' stays transparent unless the palette maps it. */
export function stamp(b: Bitmap, rows: readonly string[], pal: Readonly<Record<string, string>>, x: number, y: number): void {
  blit(b, bitmapFromRows(rows, pal), x, y);
}

/** Deterministic 0..1 noise per integer coordinate. */
export function hash(x: number, y: number, seed = 0): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2147483647, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
