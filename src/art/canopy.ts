/** Tree crowns overhang the 16px collision grid. The roots stay inside the tile. */
import type { Bitmap } from '../core/bitmap';
import { canvas, dot, hash, rect, TREE, WOOD } from './world-palette';

const CONIFER = ['#102d38', '#133e42', '#1a5551', '#236b57', '#33845e', '#61a55f', '#99c865', '#cee575'];
const BEECH = [TREE.outline, TREE.deep, TREE.dark, TREE.mid, TREE.base, TREE.light, '#b1d95f', TREE.hi];
const LARCH = ['#182f42', '#1a4950', '#316254', '#557e4d', '#829b45', '#b8bd4d', '#e7d766', '#fff5a3'];
const FROST = ['#142441', '#1a3854', '#205169', '#457395', '#7295bc', '#a7cae0', '#d2eff9', '#fff9e7'];
const cache = new Map<number, Bitmap>();

/** Short crowns where a passable tile lies directly behind them. */
export function canopy(seed: number, winter: boolean, short: boolean): Bitmap {
  const key = seed + (winter ? 16 : 0) + (short ? 32 : 0);
  const cached = cache.get(key);
  if (cached) return cached;
  const broad = !winter && seed % 3 === 0;
  const colors = winter ? FROST : seed === 12 ? LARCH : broad ? BEECH : CONIFER;
  const h = short ? 18 + seed % 3 : (broad ? 24 : 27) + Math.floor(hash(seed, 15) * 10);
  const b = canvas(26, h);
  const cx = 13;
  rect(b, cx - 2, h - 10, 5, 10, TREE.outline);
  rect(b, cx - 1, h - 7, 2, 6, WOOD.dark);
  rect(b, cx - 1, h - 4, 1, 3, WOOD.base);
  const leaf = (x: number, y: number, value: number) =>
    dot(b, x, y, colors[Math.max(0, Math.min(7, Math.floor(value)))]!);
  const light = hash(seed, 16) * 1.1 - 0.5;
  if (broad) {
    // Soft clusters of leaves, with warm flecks on upward-facing planes.
    for (let row = 0; row < 3; row++) {
      for (let i = -1; i <= 1; i++) {
        const mx = cx + i * (6 - row);
        const my = Math.floor((h - 9) * (1 - row * 0.26)) + Math.floor(hash(seed, i, row) * 3) - 2;
        const radius = 5 + Math.floor(hash(seed, i, row + 41) * 2);
        for (let y = -radius; y <= radius; y++)
          for (let x = -radius; x <= radius; x++) {
            const d = Math.hypot(x, y);
            const n = hash(x + mx, y + my, seed);
            if (d > radius - n) continue;
            const intensity = 1.3 + row * 1.15 - i * 0.8 - x * 0.16 - y * 0.46 + n * 1.6 + light;
            leaf(mx + x, my + y, d > radius - 1.3 && y > 0 ? 0 : intensity);
          }
      }
    }
  } else {
    // Boughs grow down and outward from the trunk. Each tier casts shade on
    // the next one. Lit tips break up the silhouette, especially under snow.
    const whorls = Math.ceil((h - 5) / 5);
    for (let i = whorls; i > 0; i--) {
      const y = Math.round(i * (h - 7) / whorls);
      const width = Math.round((short ? 8 : 10) * i / whorls) + 1;
      for (let x = -width; x <= width; x++) {
        const d = Math.abs(x) / width;
        const needle = hash(x, seed, i);
        const bottom = y + Math.round(3 * d + needle * 2);
        const top = Math.max(0, bottom - Math.floor((1 - d) * 8 + 2));
        for (let py = bottom; py >= top; py--) {
          const n = hash(x, py, seed);
          const rim = bottom - py;
          let intensity = 3.4 - 1.65 * x / width + 0.9 * (1 - i / whorls) + needle + light;
          if (rim === 0) intensity = 0;
          else if (rim === 1) intensity -= 1.8;
          else if (rim > 4) intensity -= 1.4;
          else if (n > 0.67) intensity += 1;
          leaf(cx + x, py, intensity + (winter && rim >= 2 ? 1.4 : 0));
        }
      }
    }
    leaf(cx, 0, 7);
    leaf(cx, 1, 6);
  }
  cache.set(key, b);
  return b;
}
