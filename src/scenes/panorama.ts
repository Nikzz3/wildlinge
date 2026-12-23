/** Light and motion over the valley, shared by the title and finale. */
import { hikerFigure } from '../art/characters';
import { type Bitmap, createBitmap, parseColor, scaleNearest, setPixel } from '../core/bitmap';
import type { Gfx, Stage, Surface } from '../core/contracts';
import { alvenland, onRidge, SHORE, shorePines, SUMMIT } from './alvenland';
import { hash01, lazy, sparkle, withAlpha } from './fx';

export { FOREGROUND, SUMMIT } from './alvenland';

const valley = lazy(() => alvenland(240, 160));
const foreground = lazy(() => shorePines(240, 160));

// The guardian's light fans out through the haze above the summit.
const halo = lazy(() => {
  const b = createBitmap(132, 132);
  for (let y = -66; y < 66; y++) {
    for (let x = -66; x < 66; x++) {
      const r = Math.hypot(x, y) / 66;
      if (r > 1) continue;
      const a = Math.atan2(y, x);
      const ray = Math.max(0, Math.cos(a * 19) * Math.sin(a * 12)) ** 3;
      const light = (1 - r) ** 2 * (0.75 + ray * 1.6);
      setPixel(b, x + 66, y + 66, [255, 234 - r * 120, 148 - r * 118, 255 * light]);
    }
  }
  return b;
});

/** Light of the evening picture; `raised` = pixels the scene moved it up. */
export const eveningStage = (clock: number, raised = 0): Stage => ({
  mood: 'picture', camX: 0, camY: 0, clock, horizon: SHORE - raised, glare: { x: SUMMIT.x, y: 87 - raised },
});

const SPARK: Surface = { kind: 'glow', glow: 1.3 };
const PICTURE: Surface = { kind: 'painted' };

/** A painted view: the land as it is, its lake as moving water. */
export function drawView(gfx: Gfx, view: Bitmap, shore: number, dy = 0): void {
  gfx.surface(PICTURE, () => gfx.drawBitmap(view, 0, dy, { src: { x: 0, y: 0, w: view.w, h: shore } }));
  gfx.surface({ kind: 'water' }, () => gfx.drawBitmap(view, 0, dy + shore, { src: { x: 0, y: shore, w: view.w, h: view.h - shore } }));
}

export function drawHalo(gfx: Gfx, x: number, y: number, strength: number): void {
  gfx.drawBitmap(halo(), x - 66, y - 66, { alpha: Math.min(1, strength) });
}

export function drawPanoramaBack(gfx: Gfx, frame: number, { glow = 1 } = {}): void {
  drawView(gfx, valley(), SHORE);
  gfx.surface(SPARK, () => drawEveningLights(gfx, frame, glow));
}

function drawEveningLights(gfx: Gfx, frame: number, glow: number): void {
  for (let i = 0; i < 66; i++) {
    const x = hash01(i * 3 + 1) * 240;
    const y = hash01(i * 3 + 2) ** 1.4 * 55;
    const tw = Math.sin(frame / 32 + i * 1.7);
    if (i % 13 === 0 && tw > 0.72) sparkle(gfx, x, y, 1, '#ffd8a4');
    else gfx.fillRect(x, y, 1, 1, withAlpha('#fffbe9', (1 - y / 68) * (0.64 + 0.36 * tw)));
  }
  const pulse = Math.sin(frame / 31);
  gfx.surface(PICTURE, () => drawHalo(gfx, SUMMIT.x, 75, glow * (gfx.lit ? 0.5 : 0.78) + pulse * 0.18 * glow));
  // Short, horizontal facets flicker along the reflection. Wider and slower at the near shore.
  for (let i = 0; i < 50; i++) {
    const depth = hash01(400 + i);
    const t = frame / (9 + depth * 12) + i * 4;
    const x = 120 + (hash01(80 + i) - 0.5) * 154 + Math.sin(t * 0.3) * 3;
    const y = SHORE + depth * 46 + Math.sin(t * 0.24) * 0.8;
    const color = Math.abs(x - 120) < 25 ? '#fffad0' : '#fda996';
    gfx.fillRect(x, y, 1 + depth * 5, 1, withAlpha(color, Math.max(0, Math.sin(t)) * 0.62));
  }
  for (let i = 0; i < 24 * glow; i++) {
    const age = (frame + Math.floor(hash01(i + 400) * 145)) % 145;
    const x = SUMMIT.x + (hash01(i + 500) - 0.5) * 62 + Math.sin(age / 22 + i) * 6;
    const y = SUMMIT.y + 4 - age * (0.25 + hash01(i + 600) * 0.22);
    gfx.fillRect(x, y, 1, 1, withAlpha(age < 80 ? '#fffce3' : '#ffb144', 1 - age / 160));
  }
}

export function drawPanoramaFront(gfx: Gfx, frame: number): void {
  gfx.surface(PICTURE, () => gfx.drawBitmap(foreground(), 0, 0));
  gfx.surface(SPARK, () => drawFireflies(gfx, frame));
}

function drawFireflies(gfx: Gfx, frame: number): void {
  for (let i = 0; i < 27; i++) {
    const x = hash01(i + 873) * 240 + Math.sin(frame / 78 + i) * 5;
    const y = 155 - hash01(i + 854) * 56 + Math.sin(frame / 51 + i) * 3;
    const a = (Math.sin(frame / 29 + i * 5) + 1) / 2;
    gfx.fillRect(x - 1, y - 1, 3, 3, withAlpha('#ff8730', a * 0.24));
    gfx.fillRect(x, y, 1, 1, withAlpha('#ffe776', a));
  }
}

const lookout = lazy(() => {
  const b = createBitmap(240, 160);
  for (let x = 0; x < b.w; x++) {
    const rise = Math.min(17, Math.abs(x - 120) ** 2 / 260);
    const top = Math.round(100 + rise - hash01(x) * 3);
    for (let y = top; y < b.h; y++) {
      const depth = y - top;
      const shade = depth === 0 ? '#f3a157' : depth < 3 + hash01(y * 91 + x) * 4 ? '#59354c' : '#07192c';
      setPixel(b, x, y, parseColor(shade));
    }
  }
  onRidge(b, scaleNearest(hikerFigure('rival'), 0.75), 100, 103);
  onRidge(b, scaleNearest(hikerFigure('player'), 0.75), 140, 103);
  return b;
});

/** After the second badge the two friends watch the sun set over Seewil. */
export function drawLookout(gfx: Gfx, frame: number): void {
  gfx.world(eveningStage(frame, 36), () => {
    gfx.translated(0, -36, () => {
      drawPanoramaBack(gfx, frame);
      drawPanoramaFront(gfx, frame);
    });
    gfx.surface(PICTURE, () => gfx.drawBitmap(lookout(), 0, 0));
  });
}

const FLAME_LAYERS = [
  { color: '#e04818', width: 1, height: 1 },
  { color: '#ff9830', width: 0.66, height: 0.8 },
  { color: '#fff0b0', width: 0.32, height: 0.55 },
] as const;

/** Flickering pixel flame (the Alpenglut itself) standing on (x, baseY). */
export function drawFlame(gfx: Gfx, x: number, baseY: number, size: number, frame: number): void {
  gfx.light({ x, y: baseY + 8, z: 16 * size, radius: 90 * size, color: '#ff8a30', power: 0.9 });
  gfx.surface({ kind: 'glow', glow: 0.35 }, () => drawTongues(gfx, x, baseY, size, frame));
}

function drawTongues(gfx: Gfx, x: number, baseY: number, size: number, frame: number): void {
  const maxW = 9 * size;
  const height = 28 * size;
  for (const layer of FLAME_LAYERS) {
    const h = Math.round(height * layer.height * (0.92 + 0.08 * Math.sin(frame / 5)));
    for (let r = 0; r < h; r++) {
      const q = r / h;
      const swell = q < 0.25 ? 0.65 + 1.4 * q : 1;
      const flicker = 0.85 + 0.15 * Math.sin(frame / 4 + r * 0.5);
      const hw = Math.round(maxW * layer.width * (1 - q) ** 0.85 * swell * flicker);
      const sway = Math.round(Math.sin(frame / 7 + r * 0.3) * q * 3 * size);
      gfx.fillRect(Math.round(x) + sway - hw, Math.round(baseY) - r, hw * 2 + 1, 1, layer.color);
    }
  }
}
