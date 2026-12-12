/** The view down to Seewil. All distances are in title-screen pixels, including for the wide cover art. */
import { type Bitmap, type Rgba, blit, createBitmap, getPixel, mix, parseColor, setPixel } from '../core/bitmap';
import { clamp01, ease, hash01, lazy, lerp } from './fx';

export const SUMMIT = { x: 120, y: 98 } as const;
export const SHORE = 111;
export const FOREGROUND = '#07192c';

function ramp(colors: Rgba[], t: number): Rgba {
  const f = clamp01(t) * (colors.length - 1);
  const i = Math.min(colors.length - 2, Math.floor(f));
  return mix(colors[i]!, colors[i + 1]!, f - i);
}

function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = ease(x - i);
  const n = i + j * 7171;
  return lerp(lerp(hash01(n), hash01(n + 1), u), lerp(hash01(n + 7171), hash01(n + 7172), u), ease(y - j));
}

function detail(x: number, y: number): number {
  return noise(x, y) * 0.54 + noise(x * 2.1, y * 2.1) * 0.26 + noise(x * 4.4, y * 4.4) * 0.13 + noise(x * 9, y * 9) * 0.07;
}

type Peak = readonly [x: number, y: number, leftSlope: number, rightSlope: number];

const distant: Peak[] = [
  [0, 69, 0.8, 0.8], [51, 78, 0.7, 0.6], [79, 70, 0.9, 0.72], [87, 75, 0.5, 0.6],
  [101, 83, 0.9, 0.55], [134, 89, 0.7, 0.48], [154, 79, 0.85, 1], [165, 73, 1, 0.65], [209, 71, 0.7, 0.8],
];

const near: Peak[] = [
  [-44, 57, 1, 0.6], [-22, 69, 1.1, 0.75], [6, 64, 0.7, 0.55], [18, 62, 0.6, 0.83],
  [41, 49, 0.97, 1.25], [51, 63, 1.2, 0.76], [61, 69, 0.68, 0.68], [73, 83, 0.75, 0.6],
  [SUMMIT.x, SUMMIT.y, 0.81, 0.68], [166, 84, 0.6, 0.9], [181, 68, 0.97, 0.72],
  [195, 61, 0.7, 1.1], [205, 44, 1.27, 1.12], [221, 58, 0.9, 0.54], [255, 61, 0.84, 0.9], [284, 53, 0.6, 0.86],
];

/** Ridge cross sections recede into the valley. Sample the slope again on each side for lighting. */
function mountains(b: Bitmap, peaks: Peak[], far: boolean, morning: boolean): void {
  const scale = b.h / 160;
  const light = parseColor(morning ? '#ffffe6' : '#ffe7b5');
  const ice = parseColor(morning ? '#98c6e4' : '#9894c8');
  const granite = parseColor(morning ? '#346484' : '#222d60');
  const sunlit = parseColor(morning ? '#c1b5a0' : '#cf6a69');
  const haze = parseColor(morning ? '#cae6e2' : '#f99584');
  for (let j = Math.ceil(37 * scale); j < SHORE * scale; j++) {
    const y = j / scale;
    for (let i = 0; i < b.w; i++) {
      const x = 120 + (i - b.w / 2) / scale;
      const warp = (detail(x / 7, y / 6) - 0.5) * 9 + (noise(x * 1.15, y * 0.83) - 0.5) * 1.5;
      let top = Infinity;
      let center = 0;
      let height = 0;
      for (const [px, py, left, right] of peaks) {
        const bend = clamp01((y - py) / 16) * (warp + (y - py) * (hash01(px) - 0.5) * 0.52);
        const edge = py + Math.abs(x - px + bend) * (x < px ? left : right);
        if (edge < top) {
          top = edge;
          center = px;
          height = py;
        }
      }
      if (y < top - 7) continue;
      const depth = y - height;
      if (y < top + warp * Math.min(1, depth / 7)) continue;
      // Rock ribs fan out from each peak. Snow collects on ledges and in the runnels between ribs.
      const side = x < 120 ? 1 : -1;
      const dx = (x - center) * side + warp;
      const u = dx / (2.2 + depth * 0.12) + center;
      const v = y / 13;
      const ridge = detail(u, v);
      const slope = (detail(u - 0.18, v) - detail(u + 0.18, v)) * 3.4 + dx / (depth + 5) * 0.9;
      const sun = ease(0.27 + slope + (ridge - 0.46) * 0.6);
      const snowLine = 7 + (SHORE - height) * 0.14 + (ridge - 0.52) * 35 + warp * 1.6;
      const snow = ease((snowLine - depth + (top - height) * 0.52) * 0.55);
      const rock = mix(granite, sunlit, sun * clamp01(1.22 - depth / 34) + ridge * 0.15);
      const frost = mix(ice, light, sun);
      const fog = ease((y - 73) / 38) * 0.58 + (far ? 0.44 : 0.02);
      setPixel(b, i, j, mix(mix(rock, frost, snow), haze, fog));
    }
  }
}

function sky(b: Bitmap, morning: boolean): void {
  const scale = b.h / 160;
  const colors = (morning
    ? ['#328bbc', '#63c6e7', '#c6ebe9', '#fff3c9']
    : ['#071a34', '#183e69', '#70599a', '#e6697d', '#ffae58', '#ffe49a']).map(parseColor);
  const cloud = (morning
    ? ['#b5dde5', '#f5f7e5', '#ffffef']
    : ['#474a80', '#aa5b8a', '#ff896c', '#ffcc86', '#fff2ac']).map(parseColor);
  const sun = parseColor('#ffffd9');
  for (let j = 0; j < SHORE * scale; j++) {
    const y = j / scale;
    const base = ramp(colors, y / 94);
    for (let i = 0; i < b.w; i++) {
      const x = (i - b.w / 2) / scale;
      const d = Math.hypot(x, y - 87);
      const glare = Math.exp(-d * d / 1470);
      let c = mix(base, sun, glare * 0.72);
      // Wind-stretched clouds. The lower edge picks up the last direct light.
      const v = y + 0.08 * Math.abs(x);
      const bank = detail(x * 0.038, v * 0.121);
      const edge = bank - 0.56 - Math.max(0, (38 - v) / 70) - glare * 0.17;
      if (edge > 0) {
        const fire = y / 112 + glare * 0.38 - Math.min(0.32, edge * 2);
        c = mix(c, ramp(cloud, fire + (edge < 0.028 ? 0.15 : 0)), ease(edge * 36) * 0.92);
      }
      if (!morning && d < 11) c = sun;
      setPixel(b, i, j, c);
    }
  }
}

/** Uneven conifers, with tiers of drooping branches and needles catching the light. */
function fir(b: Bitmap, x: number, base: number, height: number, body: Rgba, rim: Rgba): void {
  const seed = x * 831;
  for (let r = 0; r < height; r++) {
    const y = base - height + r;
    const u = r / height;
    const spread = 0.3 * r * (0.5 + (u * 9) % 1 * 0.5);
    const trunk = Math.floor(height * 0.026);
    for (const side of [-1, 1]) {
      const width = Math.max(trunk, Math.floor(spread * (0.65 + hash01(seed + r * side) * 0.65)));
      for (let k = 0; k <= width; k++) {
        const j = y + Math.floor(k * 0.47 + hash01(k + y));
        const lit = k === width && side === (x < b.w / 2 ? 1 : -1);
        setPixel(b, x + k * side, j, lit ? rim : body);
      }
    }
  }
}

function forest(b: Bitmap, morning: boolean): void {
  const s = b.h / 160;
  const colors = (morning ? ['#71adae', '#428087', '#1b5962'] : ['#77618c', '#3e4771', '#192f54']).map(parseColor);
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < b.w; i++) {
      const x = (i - b.w / 2) / s;
      const slope = Math.abs(x) * (0.25 + layer * 0.04);
      const y = SHORE + 6 + layer * 10 - slope + (detail(x / 30, layer + 5) - 0.5) * 18;
      const top = Math.round(y * s - hash01(i + layer) * (1 + layer) * s);
      const c = colors[layer]!;
      for (let j = top; j <= SHORE * s; j++) {
        const shade = noise(i / (4 * s), j / (2 * s)) * 0.24;
        setPixel(b, i, j, mix(c, colors[Math.min(2, layer + 1)]!, shade));
      }
    }
  }
}

function village(b: Bitmap, start: number, houses: number): void {
  const s = b.h / 160;
  const roof = parseColor('#392c4e');
  const walls = parseColor('#986078');
  const light = parseColor('#ffd384');
  for (let k = 0; k < houses; k++) {
    const x = Math.round(b.w / 2 + (start + k * 4 + hash01(k * 2) * 2) * s);
    const y = Math.round((SHORE - hash01(k * 17) * 2) * s);
    for (let j = y; j < SHORE * s; j++) {
      for (let i = -4 * s; i <= 4 * s; i++) setPixel(b, x + Math.round(i), j, parseColor('#302f50'));
    }
    const tower = k === 3;
    const h = Math.round((tower ? 5 : 1.5 + hash01(k) * 1.5) * s);
    const w = Math.round((tower ? 1 : 1 + hash01(k) * 1.5) * s);
    for (let i = -w; i <= w; i++) {
      for (let j = 1; j <= h; j++) setPixel(b, x + i, y - j, i > 0 ? walls : roof);
      const tiles = Math.floor((1 - Math.abs(i / w)) * (tower ? 5 : 1.4) * s);
      for (let j = 0; j <= tiles; j++) setPixel(b, x + i, y - h - j, roof);
    }
    if (k % 4 !== 1) setPixel(b, x, y - h + 1, light);
    if (!tower) setPixel(b, x + w, y - 1, light);
  }
}

function lake(b: Bitmap, morning: boolean): void {
  const s = b.h / 160;
  const water = parseColor(morning ? '#19849b' : '#173057');
  const reflection = parseColor(morning ? '#c8ffef' : '#ffad67');
  const sun = parseColor('#fff6bc');
  for (let j = Math.round(SHORE * s); j < b.h; j++) {
    const z = j / s - SHORE;
    const tilt = (hash01(j * 29) - 0.5) * (1 + z * 0.3);
    for (let i = 0; i < b.w; i++) {
      const x = (i - b.w / 2) / s;
      const ripple = noise(x / 3, j * 2.8);
      const row = Math.round(s * (SHORE - 1 - Math.abs(z + tilt + (ripple - 0.5) * (3 + z * 0.65))));
      const col = Math.round(i + Math.sin(z * 4) * ripple * 3 * s);
      const source = getPixel(b, Math.max(0, Math.min(b.w - 1, col)), row);
      const glint = Math.exp(-Math.abs(x + tilt * 2) / (15 + z * 0.55));
      const mirror = mix(source, water, 0.19 + z * 0.012 + ripple * 0.22);
      const glow = mix(mirror, reflection, glint * (0.18 + ripple));
      setPixel(b, i, j, glint + ripple > 1.46 ? sun : glow);
    }
  }
}

/** Rim light for figures seen against the sunset. */
export function onRidge(b: Bitmap, sprite: Bitmap, cx: number, bottom: number): void {
  const left = Math.round(cx - sprite.w / 2);
  const backlit = (x: number, y: number) => x < 0 || x >= sprite.w || y < 0 || getPixel(sprite, x, y)[3] === 0;
  for (let y = 0; y < sprite.h; y++) {
    for (let x = 0; x < sprite.w; x++) {
      const [r, g, blue, a] = getPixel(sprite, x, y);
      if (!a) continue;
      const edge = backlit(x, y - 1) || backlit(x + Math.sign(b.w / 2 - cx), y - 1);
      const k = 0.84 - 0.31 * (y / sprite.h) ** 2;
      const highlight = edge && y / sprite.h < 0.88;
      setPixel(b, left + x, bottom - sprite.h + y, highlight ? [255, 200, 107, 255] : [r * k + 13, g * k, blue * k + 17, a]);
    }
  }
}

/** Static layers are painted once. The game adds moving highlights, particles and the guardian. */
export function alvenland(w: number, h: number, morning = false): Bitmap {
  const b = createBitmap(w, h);
  sky(b, morning);
  mountains(b, distant, true, morning);
  mountains(b, near, false, morning);
  forest(b, morning);
  village(b, -75, 11);
  village(b, 42, 6);
  lake(b, morning);
  return b;
}

export function shorePines(w: number, h: number, morning = false): Bitmap {
  const b = createBitmap(w, h);
  const s = h / 160;
  const ink = parseColor(morning ? '#103f43' : FOREGROUND);
  const rim = parseColor(morning ? '#44885e' : '#33405a');
  for (let i = 0; i < w; i++) {
    const side = Math.abs(2 * i / w - 1);
    const top = Math.round(s * (157 - side ** 2 * 38 + noise(i / (s * 19), 4) * 6));
    for (let y = top; y < h; y++) setPixel(b, i, y, ink);
    if (side > 0.45 && hash01(i + 4) < 0.36 / s) {
      const height = (4 + hash01(i * 38) ** 3 * 65 * side ** 4) * s;
      fir(b, i, top + 3, Math.round(height), ink, rim);
    }
  }
  for (const [x, height] of [[0.02, 55], [0.078, 33], [0.12, 23], [0.89, 22], [0.935, 40], [0.985, 66]] as const) {
    fir(b, Math.round(x * w), Math.round((x < 0.05 || x > 0.95 ? 127 : 139) * s), Math.round(height * s), ink, rim);
  }
  return b;
}

export const morningValley = lazy(() => {
  const b = alvenland(240, 160, true);
  blit(b, shorePines(240, 160, true), 0, 0);
  return b;
});
