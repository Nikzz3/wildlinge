/** Light and weather are visual only. All motion derives from the game clock. */
import { canvas, hash } from '../art/world-palette';
import { type Bitmap, setPixel } from '../core/bitmap';
import type { Gfx, Surface } from '../core/contracts';
import { TILE } from './actor';
import type { MapModel } from './map-model';

function falloff(radius: number): Bitmap {
  const b = canvas(radius * 2, radius * 2);
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      const r = Math.hypot(x - radius, y - radius) / radius;
      setPixel(b, x, y, [255, 255, 255, 255 * Math.max(0, 1 - r) ** 2]);
    }
  return b;
}

const glow = falloff(30);

function vignette(): Bitmap {
  const b = canvas(240, 160);
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      const d = ((x - 120) / 120) ** 2 + ((y - 80) / 80) ** 2;
      setPixel(b, x, y, [14, 23, 58, 70 * Math.max(0, d - 0.35)]);
    }
  return b;
}

/** A seamless sheet of filtered light. The shadows slide slowly over the
 * terrain, while individual shafts cut through the canopy from the west. */
function sunlight(): Bitmap {
  const b = canvas(256, 256);
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      const u = x * Math.PI / 128;
      const v = y * Math.PI / 128;
      const t = 2 * u - v;
      const a = Math.sin(t + Math.sin(u + v)) + Math.cos(3 * u + v) * 0.55 + Math.sin(t * 4) * 0.27;
      const shaft = Math.max(0, Math.sin(t * 3) + 0.3 * Math.sin(t * 7) - 0.5);
      const luminous = a * 0.36 + shaft;
      setPixel(b, x, y, luminous > 0.08 ? [255, 241, 162, luminous * 70] : [13, 43, 80, 18 - luminous * 122]);
    }
  return b;
}

/** Morning light from a mullioned window and the four panes projected on the floor. */
function windowLight(): Bitmap {
  const b = canvas(42, 52);
  for (let y = 0; y < b.h; y++) {
    const x0 = Math.floor(y * 0.45);
    const w = 10 + Math.floor(y / 6);
    for (let x = 0; x < w; x++) {
      const pane = y >= 18 && y < 36 && Math.abs(27 - y) > 1 && Math.abs(x - w / 2) > 1;
      setPixel(b, x0 + x, y, [255, 244, 171, (pane ? 95 : 0) + 70 * (1 - y / b.h)]);
    }
  }
  return b;
}

const edges = vignette();
const daylight = sunlight();
const panes = windowLight();

/** Embers, pollen, glints: bright enough to bloom. */
const SPARK: Surface = { kind: 'glow', glow: 1.6 };

export function drawWindowLight(gfx: Gfx, x: number, y: number): void {
  if (gfx.lit) return; // the light falls through the panes by itself
  gfx.drawBitmap(panes, x + 3, y + 6);
  gfx.drawBitmap(glow, x - 22, y - 22, { tint: '#fff1a9', alpha: 0.62 });
}

export function drawCrystalLight(gfx: Gfx, x: number, y: number, clock: number, fire: boolean): void {
  const a = Math.sin(clock / (fire ? 6 : 35));
  gfx.light({ x: x + 8, y: y + 14, z: fire ? 10 : 6, radius: fire ? 76 : 46, color: fire ? '#ff8a30' : '#3cc8ff', power: (fire ? 0.75 : 1.15) + a * 0.15 });
  if (!gfx.lit) gfx.drawBitmap(glow, x - 22, y - 23, { tint: fire ? '#ff9b36' : '#55eaff', alpha: 0.61 + a * 0.14 });
  gfx.surface(SPARK, () => drawSparks(gfx, x, y, clock, fire, a));
}

function drawSparks(gfx: Gfx, x: number, y: number, clock: number, fire: boolean, a: number): void {
  if (fire) {
    for (let i = 0; i < 5; i++) {
      const age = (clock + i * 12) % 60;
      gfx.fillRect(x + 6 + Math.sin(i + age / 9) * 5 + age / 7, y + 3 - age / 2, 1, 1, age < 32 ? '#fffdd1' : '#ff8c50');
    }
  } else if (a > 0.94) {
    gfx.fillRect(x + 3, y + 4, 5, 1, '#dbffff');
    gfx.fillRect(x + 5, y + 2, 1, 5, '#ffffff');
  }
}

export function drawAtmosphere(gfx: Gfx, model: MapModel, camX: number, camY: number, clock: number): void {
  const indoor = model.def.kind === 'indoor';
  const forest = model.id === 'fluesterwald';
  const cave = model.def.kind === 'cave';
  const snow = model.base === 'snow' || (model.id === 'pfad_4' && camY < 11 * TILE);
  if (!gfx.lit) drawPaintedLight(gfx, camX, camY, clock, indoor, forest, cave, snow);
  if (indoor) return;
  // Two depths of drifting snow or pollen. Wrap outside the viewport.
  gfx.surface(snow ? { kind: 'glow', glow: 0 } : SPARK, () => drawFlecks(gfx, camX, camY, clock, forest, cave, snow));
}

/** Tint, sunlight sheet and vignette of the flat renderer. */
function drawPaintedLight(gfx: Gfx, camX: number, camY: number, clock: number, indoor: boolean, forest: boolean, cave: boolean, snow: boolean): void {
  if (cave) gfx.overlay('#15123c', 0.14);
  else if (forest) gfx.overlay('#082863', 0.16);
  if (!indoor && !cave) {
    const x0 = -((camX + 512 - Math.floor(clock / 10)) & 255);
    const y0 = -(camY & 255);
    for (let y = y0; y < gfx.height; y += daylight.h)
      for (let x = x0; x < gfx.width; x += daylight.w)
        gfx.drawBitmap(daylight, x, y, { alpha: forest ? 1 : snow ? 0.41 : 0.67 });
  }
  gfx.drawBitmap(edges, 0, 0, { alpha: cave ? 1 : forest ? 0.85 : 0.52 });
}

function drawFlecks(gfx: Gfx, camX: number, camY: number, clock: number, forest: boolean, cave: boolean, snow: boolean): void {
  const count = snow ? 55 : forest ? 24 : cave ? 14 : 10;
  for (let i = 0; i < count; i++) {
    const speed = 0.5 + hash(i, 27);
    const phase = clock / 40 + i * 13;
    const dx = clock * (snow ? 0.4 : 0.13) * speed + Math.sin(phase) * 4;
    const dy = snow ? clock * 0.38 * speed : -clock * 0.06 * speed + Math.cos(phase) * 5;
    const x = (Math.floor(256 * hash(i, 31) + dx - camX * (i % 2 ? 1 : 0.72)) & 255) - 8;
    const y = (Math.floor(256 * hash(i, 33) + dy - camY * (i % 2 ? 1 : 0.72)) & 255) - 8;
    const size = snow && i % 5 === 0 ? 2 : 1;
    const color = snow ? '#ffffffec' : cave ? '#8dffffcc' : Math.cos(phase) > 0 ? '#fffecfef' : '#f9dc6999';
    gfx.fillRect(x, y, size, size, color);
  }
}
