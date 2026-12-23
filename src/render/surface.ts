/**
 * Per-pixel surface data for the light, derived from the art itself: which way a pixel faces, what it is made of
 * and whether it glows. Pure functions of a bitmap; the renderer bakes them once, when a bitmap is first drawn.
 */
import { INDOOR } from '../art/world-palette';
import type { SurfaceKind } from '../core/contracts';
import { type Bitmap, parseColor } from '../core/bitmap';

/** Material ids understood by the shaders. Everything from OBJECT on stands upright on its ground line. */
export const MAT = { ground: 0, water: 1, snow: 2, floor: 3, painted: 4, glow: 5, object: 8, foliage: 9, crystal: 10, metal: 11, glass: 12, stone: 13 } as const;

interface Relief {
  mat: number;
  /** 0 = mirror, 1 = matte. */
  rough: number;
  /** Radius in px over which the silhouette curves away from the viewer; 0 = a flat sheet. */
  round: number;
  /** How strongly brightness steps in the art tilt the surface. */
  detail: number;
}

const RELIEF: Record<SurfaceKind, Relief> = {
  ground: { mat: MAT.ground, rough: 0.93, round: 0, detail: 0.55 },
  water: { mat: MAT.water, rough: 0.07, round: 0, detail: 0 },
  snow: { mat: MAT.snow, rough: 0.6, round: 0, detail: 0.5 },
  floor: { mat: MAT.floor, rough: 0.27, round: 0, detail: 0.25 },
  painted: { mat: MAT.painted, rough: 1, round: 0, detail: 0 },
  glow: { mat: MAT.glow, rough: 1, round: 0, detail: 0 },
  object: { mat: MAT.object, rough: 0.8, round: 3, detail: 0.5 },
  figure: { mat: MAT.object, rough: 0.8, round: 5, detail: 0.35 },
  creature: { mat: MAT.object, rough: 0.6, round: 9, detail: 0.4 },
  building: { mat: MAT.object, rough: 0.8, round: 0, detail: 0.6 },
  foliage: { mat: MAT.foliage, rough: 0.8, round: 7, detail: 0.6 },
  crystal: { mat: MAT.crystal, rough: 0.13, round: 3, detail: 0.9 },
  metal: { mat: MAT.metal, rough: 0.33, round: 2, detail: 0.6 },
  stone: { mat: MAT.stone, rough: 0.87, round: 4, detail: 0.7 },
};

const rgb = (color: string): number => {
  const [r, g, b] = parseColor(color);
  return (r << 16) | (g << 8) | b;
};
const GLASS = new Set([INDOOR.glass, INDOOR.glassDark, INDOOR.glassHi].map(rgb));
const SCREENS = new Set([INDOOR.screen, INDOOR.screenHi, '#60e080', '#f04848', '#78e088'].map(rgb));

export const packMaterial = (mat: number, rough: number): number => mat * 16 + Math.round(rough * 15);
export const surfaceMaterial = (kind: SurfaceKind): number => packMaterial(RELIEF[kind].mat, RELIEF[kind].rough);

/** Distance in px from every opaque pixel to the nearest transparent one, capped at `max` (two-pass chamfer). */
function insideDistance(b: Bitmap, max: number): Float32Array {
  const { w, h, data } = b;
  const d = new Float32Array(w * h);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]!);
  for (let i = 0; i < d.length; i++) d[i] = data[i * 4 + 3]! > 127 ? max : 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i]!, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4);
    }
  return d;
}

/** 3×3 box blur that ignores pixels outside the silhouette, so the art's outline does not leak a slope. */
function soften(src: Float32Array, inside: (i: number) => boolean, w: number, h: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!inside(i)) continue;
      let sum = 0;
      let n = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const j = yy * w + xx;
          if (!inside(j)) continue;
          sum += src[j]!;
          n++;
        }
      out[i] = sum / n;
    }
  return out;
}

/**
 * RGBA per pixel: normal x, normal y (128 = facing the viewer), material * 16 + roughness, emission.
 * The normal combines the rounded silhouette with softened brightness steps; the art's own shading stays in the colours.
 */
export function bakeSurface(b: Bitmap, kind: SurfaceKind): Uint8Array {
  const { mat, rough, round, detail } = RELIEF[kind];
  const { w, h, data } = b;
  const out = new Uint8Array(w * h * 4);
  const inside = (i: number) => data[i * 4 + 3]! > 127;

  const relief = new Float32Array(w * h);
  if (round > 0) {
    const d = insideDistance(b, round);
    for (let i = 0; i < relief.length; i++) relief[i] = round * Math.sqrt(1 - (1 - d[i]! / round) ** 2) * 0.62;
  }
  const lum = new Float32Array(w * h);
  for (let i = 0; i < lum.length; i++) lum[i] = (data[i * 4]! * 0.3 + data[i * 4 + 1]! * 0.59 + data[i * 4 + 2]! * 0.11) / 255;
  const shape = soften(soften(relief, inside, w, h), inside, w, h);
  const tone = soften(lum, inside, w, h);

  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const slope = (dx: number, dy: number) => {
        const pick = (sx: number, sy: number) => {
          const j = (y + sy) * w + x + sx;
          return x + sx >= 0 && y + sy >= 0 && x + sx < w && y + sy < h && inside(j) ? j : -1;
        };
        const a = pick(-dx, -dy);
        const c = pick(dx, dy);
        const ja = a < 0 ? i : a;
        const jc = c < 0 ? i : c;
        // the silhouette falls to zero outside, brightness just ends there
        const bend = round > 0 ? ((c < 0 ? 0 : shape[c]!) - (a < 0 ? 0 : shape[a]!)) / 2 : 0;
        return bend + (tone[jc]! - tone[ja]!) * detail;
      };
      const nx = -slope(1, 0);
      const ny = -slope(0, 1);
      const len = Math.hypot(nx, ny, 1);
      const color = (data[i * 4]! << 16) | (data[i * 4 + 1]! << 8) | data[i * 4 + 2]!;
      let packed = packMaterial(mat, rough);
      let glow = 0;
      if (mat >= MAT.object && GLASS.has(color)) packed = packMaterial(MAT.glass, 0.07);
      else if (mat === MAT.metal && SCREENS.has(color)) glow = 0.5;
      else if (kind === 'crystal') glow = lum[i]! ** 2 * 0.4;
      else if (kind === 'creature') glow = ember(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
      out[i * 4] = Math.round(128 + (nx / len) * 127);
      out[i * 4 + 1] = Math.round(128 + (ny / len) * 127);
      out[i * 4 + 2] = packed;
      out[i * 4 + 3] = Math.round(glow * 255);
    }
  return out;
}

/** Bright, saturated pixels of a fire, spark or light Wildling glow (scaled per species by the scene). */
function ember(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b) / 255;
  const chroma = max - Math.min(r, g, b) / 255;
  return Math.max(0, max - 0.8) * 5 * Math.min(1, chroma * 1.6);
}
