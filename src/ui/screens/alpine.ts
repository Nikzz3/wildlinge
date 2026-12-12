/** Miniature alpine landscapes behind portraits and team slots. */
import { type Bitmap, createBitmap, getPixel, mix, parseColor, setPixel } from '../../core/bitmap';
import { morningValley } from '../../scenes/alvenland';

const views = new Map<string, Bitmap>();

export function alpineView(w: number, h: number, tint: string): Bitmap {
  const key = `${w}:${h}:${tint}`;
  const hit = views.get(key);
  if (hit) return hit;
  const source = morningValley();
  const b = createBitmap(w, h);
  const accent = parseColor(tint);
  const bank = parseColor('#235873');
  const sun = parseColor('#fffdeb');
  const horizon = parseColor('#fff0bf');
  for (let x = 0; x < w; x++) {
    const sx = Math.floor(x / w * source.w);
    for (let y = 0; y < h; y++) {
      const sy = 14 + Math.floor(y / h * (source.h - 14));
      setPixel(b, x, y, mix(getPixel(source, sx, sy), accent, 0.23));
    }
  }
  // A sunlit hummock runs right up to the lower edge of the frame.
  const meadow = mix(parseColor('#9ac768'), accent, 0.21);
  const grass = mix(meadow, bank, 0.54);
  const tips = mix(meadow, sun, 0.62);
  for (let x = 0; x < w; x++) {
    const dx = Math.abs(x - w / 2);
    const edge = h - 11 + Math.floor(9 * (dx / (w / 2)) ** 2 + Math.sin(x * 0.86));
    for (let y = edge; y < h; y++) {
      const tuft = Math.sin(x * y + x * 11.7);
      const dark = y >= h - 4 && tuft < 0.6;
      setPixel(b, x, y, y === edge || tuft > 0.94 ? tips : dark ? grass : meadow);
    }
    if (dx > w * 0.27 && x % 7 === 2) {
      setPixel(b, x, edge - 1, grass);
      setPixel(b, x, edge - 2, sun);
      setPixel(b, x + 1, edge - 2, horizon);
    }
  }
  views.set(key, b);
  return b;
}
