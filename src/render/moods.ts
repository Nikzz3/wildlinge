/**
 * The light of every place: a small HDR sky (or room) per mood, its sun, haze and colour grade. The sky image lights
 * the scene the way a photographed HDRI would — as spherical harmonics for soft light, as a roughness-filtered
 * picture for reflections — but it is computed here from a few colours, so the game ships no image for it.
 * World axes: x right, y towards the viewer (down the screen), z up.
 */
import { parseColor } from '../core/bitmap';
import type { BattleBg } from '../core/types';

export type Vec3 = readonly [number, number, number];

export interface Mood {
  zenith: string;
  horizon: string;
  /** Light bounced back from the ground. */
  bounce: string;
  /** Towards the sun; length does not matter. null = no direct sun. */
  sun: { dir: Vec3; color: string } | null;
  /** Brightness of level ground in the sun and in the shade; 1 = exactly as painted. */
  sunlit: number;
  shade: number;
  haze: { color: string; density: number; height: number };
  /** Brightness of light shafts in the haze. */
  shafts: number;
  /** Drifting cloud shadows and the finer pattern of light under leaves. */
  clouds: number;
  dapple: number;
  /** Window panes glow in this colour (at strength `lamps`). */
  window: string;
  lamps: number;
  bloom: number;
  vignette: number;
  saturation: number;
  /** Multiplied over the finished picture. */
  tint: string;
}

const DAY: Mood = {
  zenith: '#4c8ae0', horizon: '#c4dcff', bounce: '#7a9068',
  sun: { dir: [-0.62, -0.5, 1.1], color: '#ffeec4' }, sunlit: 1.08, shade: 0.4,
  haze: { color: '#cfe2ff', density: 0.0011, height: 34 }, shafts: 2.6, clouds: 0.75, dapple: 0,
  window: '#bfe4ff', lamps: 0.15, bloom: 0.55, vignette: 0.24, saturation: 1.04, tint: '#ffffff',
};
const ROOM: Mood = {
  ...DAY, zenith: '#cdc2b4', horizon: '#e8dcc8', bounce: '#a08468', sun: { dir: [-0.5, -1, 0.42], color: '#ffe2a0' }, sunlit: 1.75, shade: 0.76,
  haze: { color: '#ffe8c0', density: 0.0022, height: 40 }, shafts: 1.7, clouds: 0, window: '#fff3cc', lamps: 1.6, vignette: 0.42,
};
const CAVE: Mood = {
  ...DAY, zenith: '#7e7a96', horizon: '#8a92ac', bounce: '#6a6478', sun: null, sunlit: 0.58, shade: 0.58,
  haze: { color: '#4c90b8', density: 0.0016, height: 60 }, shafts: 0.6, clouds: 0, bloom: 0.85, vignette: 0.75, saturation: 1.06,
};
const SNOW: Mood = {
  ...DAY, zenith: '#6f9fe6', horizon: '#dfeaff', bounce: '#c4d2f0', sun: { dir: [-0.8, -0.5, 0.8], color: '#ffeccf' }, sunlit: 0.98, shade: 0.42,
  haze: { color: '#d8e8ff', density: 0.0016, height: 26 }, clouds: 0.6, bloom: 0.45,
};
const SUNSET: Mood = {
  ...DAY, zenith: '#5e64a8', horizon: '#e8a890', bounce: '#80687c', sun: { dir: [-1, -0.42, 0.7], color: '#ffc898' }, sunlit: 1.04, shade: 0.4,
  haze: { color: '#ff9c80', density: 0.0018, height: 34 }, shafts: 1.3, clouds: 0.5, window: '#ffc668', lamps: 1.6, bloom: 0.8, vignette: 0.45,
};

export const MOODS = {
  morning: { ...DAY, sun: { dir: [-0.8, -0.5, 1], color: '#ffe2a6' }, haze: { color: '#ffeed0', density: 0.0014, height: 30 }, shafts: 2.6 },
  day: DAY,
  noon: { ...DAY, sun: { dir: [-0.42, -0.4, 1], color: '#fff6dd' }, clouds: 0.6 },
  gold: { ...DAY, zenith: '#6f92d8', horizon: '#f0dcc4', saturation: 0.95, sun: { dir: [-0.95, -0.46, 0.72], color: '#ffe2b4' }, haze: { color: '#ffdca8', density: 0.0014, height: 32 }, shafts: 2.4 },
  forest: {
    ...DAY, zenith: '#7f9cc4', horizon: '#a8bcc4', bounce: '#70808a', sun: { dir: [-0.55, -0.5, 0.95], color: '#ffefca' }, sunlit: 1.02, shade: 0.5,
    haze: { color: '#9cc4b8', density: 0.0019, height: 44 }, shafts: 3.6, clouds: 0.2, dapple: 1, bloom: 0.7, vignette: 0.5, saturation: 0.98,
  },
  /** The forest arena: a painted scene, lit more strongly than the map. */
  thicket: {
    ...DAY, zenith: '#4a90b0', horizon: '#8cc4b8', bounce: '#3c7058', sun: { dir: [-0.55, -0.5, 0.95], color: '#fff0ae' }, sunlit: 1.12, shade: 0.36,
    haze: { color: '#7cc0a8', density: 0.0019, height: 44 }, shafts: 3.6, bloom: 0.7, vignette: 0.55, saturation: 1.12,
  },
  dusk: {
    ...DAY, zenith: '#4c62ac', horizon: '#98a0cc', bounce: '#565c78', sun: { dir: [-1, -0.4, 0.62], color: '#ffc49c' }, sunlit: 0.7, shade: 0.32,
    haze: { color: '#8088c0', density: 0.0013, height: 30 }, shafts: 1.6, clouds: 0.35, window: '#ffc45c', lamps: 3.2, bloom: 0.85, vignette: 0.5, saturation: 1.08,
  },
  snow: SNOW,
  winterdusk: {
    ...SNOW, zenith: '#4a68b8', horizon: '#a0a8d8', bounce: '#8c9ccc', sun: { dir: [-1, -0.42, 0.68], color: '#ffd2b4' }, sunlit: 0.76, shade: 0.33,
    haze: { color: '#a0a8dc', density: 0.0016, height: 28 }, window: '#ffbf58', lamps: 3.2, bloom: 0.8, vignette: 0.45,
  },
  alpenglow: { ...SUNSET, bounce: '#a490ac', sunlit: 0.98, shade: 0.4 },
  cave: CAVE,
  room: ROOM,
  hall: { ...ROOM, zenith: '#b8bcd8', horizon: '#e8e0d8', bounce: '#8a88a0', shade: 0.7, sunlit: 1.5 },
  plant: { ...ROOM, zenith: '#7c9ab0', horizon: '#c8dcd8', bounce: '#5a6a78', shade: 0.5, sunlit: 1.1, window: '#bfe8ff', haze: { color: '#90c8d8', density: 0.002, height: 46 }, bloom: 0.8, vignette: 0.6 },
  /** Painted pictures (title, ending): only their bright spots, water and air come alive. */
  picture: { ...SUNSET, sunlit: 1, shade: 1, haze: { color: '#ffb088', density: 0.0012, height: 30 }, clouds: 0, bloom: 0.75, vignette: 0.3 },
  night: { ...CAVE, sunlit: 0.9, shade: 0.9, haze: { color: '#60d0e8', density: 0.002, height: 40 }, bloom: 0.9, vignette: 0.45 },
} satisfies Record<string, Mood>;
export type MoodId = keyof typeof MOODS;

const PLACES: Readonly<Record<string, MoodId>> = {
  moosbach: 'morning', kieselstadt: 'noon', fluesterwald: 'forest', seewil: 'day', pfad_3: 'gold',
  funkenstadt: 'dusk', funken_werk: 'plant', pfad_4: 'day', frostalp: 'winterdusk', gipfelpfad: 'snow', gipfelhorn: 'alpenglow',
};

/** The light of a map. Interiors with a polished stone floor are the four halls. */
export function moodOf(map: { id: string; kind: string; base: string }): MoodId {
  const fixed = PLACES[map.id];
  if (fixed) return fixed;
  if (map.kind === 'cave') return 'cave';
  if (map.kind === 'indoor') return map.base === 'hall_floor' ? 'hall' : 'room';
  return map.base === 'snow' ? 'snow' : 'day';
}

export const BATTLE_MOOD: Record<BattleBg, MoodId> = {
  grass: 'day', forest: 'thicket', water: 'day', cave: 'cave', indoor: 'room', hall: 'hall', snow: 'snow', summit: 'alpenglow',
};

// ---------------------------------------------------------------------------
// Sky image → light
// ---------------------------------------------------------------------------

export const toLinear = (color: string): Vec3 => {
  const [r, g, b] = parseColor(color);
  const f = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return [f(r), f(g), f(b)];
};
const luminance = ([r, g, b]: Vec3): number => r * 0.2126 + g * 0.7152 + b * 0.0722;
const normalize = ([x, y, z]: Vec3): Vec3 => {
  const n = Math.hypot(x, y, z) || 1;
  return [x / n, y / n, z / n];
};
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const ENV_W = 64;
export const ENV_H = 32;
export const ENV_LEVELS = 5;

/** Direction of a texel of the equirectangular sky image. Must match envUv() in shaders.ts. */
function direction(x: number, y: number, w: number, h: number): Vec3 {
  const phi = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
  const theta = ((y + 0.5) / h) * Math.PI;
  return [Math.sin(phi) * Math.sin(theta), -Math.cos(phi) * Math.sin(theta), Math.cos(theta)];
}

export interface SkyLight {
  /** One RGBA float image per roughness level, each half the size of the one before. */
  levels: { w: number; h: number; data: Float32Array }[];
  /** Nine RGB coefficients: irradiance / π for a normal, scaled so level ground in the shade gets `shade`. */
  sh: Float32Array;
  /** Direct sun on level ground, linear RGB. */
  sun: Vec3;
  /** Towards the sun, unit length. */
  dir: Vec3;
  /** Ground offset of a shadow per pixel of height. */
  slope: readonly [number, number];
}

/** Real spherical harmonics up to band 2, already convolved with the cosine lobe (Ramamoorthi & Hanrahan). */
function basis([x, y, z]: Vec3): number[] {
  return [0.282095, 0.325735 * y, 0.325735 * z, 0.325735 * x, 0.273137 * x * y, 0.273137 * y * z, 0.078848 * (3 * z * z - 1), 0.273137 * x * z, 0.136569 * (x * x - y * y)];
}
const PLAIN = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274];
const LOBE = [0.282095, 0.325735, 0.325735, 0.325735, 0.273137, 0.273137, 0.078848, 0.273137, 0.136569];

export function irradiance(sh: Float32Array, n: Vec3): Vec3 {
  const b = basis(n);
  const c = (k: number) => Math.max(0, b.reduce((sum, v, i) => sum + v * sh[i * 3 + k]!, 0));
  return [c(0), c(1), c(2)];
}

const cache = new Map<MoodId, SkyLight>();

export function skyLight(id: MoodId): SkyLight {
  const known = cache.get(id);
  if (known) return known;
  const mood: Mood = MOODS[id];
  const zenith = toLinear(mood.zenith);
  const horizon = toLinear(mood.horizon);
  const bounce = toLinear(mood.bounce);
  const dir = normalize(mood.sun?.dir ?? [-0.4, -0.4, 1]);
  const glare = mood.sun ? toLinear(mood.sun.color) : ([0, 0, 0] as const);

  const first = new Float32Array(ENV_W * ENV_H * 4);
  const sh = new Float32Array(27);
  for (let y = 0; y < ENV_H; y++)
    for (let x = 0; x < ENV_W; x++) {
      const d = direction(x, y, ENV_W, ENV_H);
      const up = d[2];
      const t = Math.max(0, up) ** 0.55;
      const halo = Math.max(0, dot(d, dir)) ** 24 * 2.2;
      const area = Math.sin(((y + 0.5) / ENV_H) * Math.PI) * (Math.PI / ENV_H) * ((2 * Math.PI) / ENV_W);
      const b = basis(d);
      for (let k = 0; k < 3; k++) {
        const sky = horizon[k]! + (zenith[k]! - horizon[k]!) * t + glare[k]! * halo;
        const ground = bounce[k]! * 0.7;
        const edge = Math.min(1, Math.max(0, up * 8 + 0.5));
        const value = ground + (sky - ground) * edge;
        first[(y * ENV_W + x) * 4 + k] = value;
        for (let i = 0; i < 9; i++) sh[i * 3 + k]! += value * area * (b[i]! / LOBE[i]!) * PLAIN[i]!;
      }
      first[(y * ENV_W + x) * 4 + 3] = 1;
    }
  const level = mood.shade / luminance(irradiance(sh, [0, 0, 1]));
  for (let i = 0; i < 27; i++) sh[i]! *= level;
  for (let i = 0; i < first.length; i++) if (i % 4 !== 3) first[i]! *= level;

  const sunColor = mood.sun ? toLinear(mood.sun.color) : ([1, 1, 1] as const);
  const power = mood.sun ? Math.max(0, mood.sunlit - mood.shade) / luminance(sunColor) : 0;
  const light: SkyLight = {
    levels: blurLevels(first),
    sh,
    sun: [sunColor[0] * power, sunColor[1] * power, sunColor[2] * power],
    dir,
    slope: [-dir[0] / dir[2], -dir[1] / dir[2]],
  };
  cache.set(id, light);
  return light;
}

/** Each level is filtered from the one before with a wider lobe, so rough surfaces read a softer sky. */
function blurLevels(first: Float32Array): SkyLight['levels'] {
  const levels = [{ w: ENV_W, h: ENV_H, data: first }];
  for (let l = 1; l < ENV_LEVELS; l++) {
    const src = levels[l - 1]!;
    const w = src.w >> 1;
    const h = src.h >> 1;
    const data = new Float32Array(w * h * 4);
    const from = Array.from({ length: src.w * src.h }, (_, i) => direction(i % src.w, Math.floor(i / src.w), src.w, src.h));
    const lobe = 90 / 4 ** (l - 1) + 2;
    for (let i = 0; i < w * h; i++) {
      const d = direction(i % w, Math.floor(i / w), w, h);
      let sum = 0;
      const c = [0, 0, 0];
      from.forEach((f, j) => {
        const cos = dot(d, f);
        if (cos <= 0) return;
        const weight = cos ** lobe * Math.sqrt(Math.max(0, 1 - f[2] ** 2));
        sum += weight;
        for (let k = 0; k < 3; k++) c[k]! += weight * src.data[j * 4 + k]!;
      });
      for (let k = 0; k < 3; k++) data[i * 4 + k] = c[k]! / sum;
      data[i * 4 + 3] = 1;
    }
    levels.push({ w, h, data });
  }
  return levels;
}
