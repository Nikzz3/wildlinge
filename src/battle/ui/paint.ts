/** Tiny pixel brushes used once to bake each arena. */
import { type Bitmap, createBitmap, getPixel, mix, parseColor, type Rgba, setPixel } from '../../core/bitmap';
import { createRng, type Rng } from '../../core/rng';

type Color = string | Rgba;
const rgba = (color: Color) => typeof color === 'string' ? parseColor(color) : color;

export class Painter {
  readonly bitmap: Bitmap;
  readonly rng: Rng;

  constructor(readonly w: number, readonly h: number, seed: number) {
    this.bitmap = createBitmap(w, h);
    this.rng = createRng(seed);
  }

  px(x: number, y: number, color: Color): void {
    setPixel(this.bitmap, Math.round(x), Math.round(y), rgba(color));
  }

  rect(x: number, y: number, w: number, h: number, color: Color): void {
    const c = rgba(color);
    for (let yy = Math.max(0, Math.round(y)); yy < Math.min(this.h, Math.round(y + h)); yy++)
      for (let xx = Math.max(0, Math.round(x)); xx < Math.min(this.w, Math.round(x + w)); xx++)
        setPixel(this.bitmap, xx, yy, c);
  }

  line(x: number, y: number, ex: number, ey: number, color: Color): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(ex - x), Math.abs(ey - y))));
    for (let i = 0; i <= n; i++) this.px(x + (ex - x) * i / n, y + (ey - y) * i / n, color);
  }

  oval(x: number, y: number, rx: number, ry: number, color: Color): void {
    for (let dy = -ry; dy <= ry; dy++) {
      const r = Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2));
      this.rect(x - r, y + dy, r * 2 + 1, 1, color);
    }
  }

  gradient(y: number, bottom: number, a: Color, b: Color): void {
    for (let row = y; row < bottom; row++) this.rect(0, row, this.w, 1, mix(a, b, (row - y) / (bottom - y)));
  }

  glow(x: number, y: number, r: number, color: Color, strength: number): void {
    for (let yy = Math.max(0, y - r); yy < Math.min(this.h, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx < Math.min(this.w, x + r); xx++) {
        const falloff = 1 - Math.hypot(xx - x, yy - y) / r;
        if (falloff > 0) this.px(xx, yy, mix(getPixel(this.bitmap, xx, yy), color, strength * falloff ** 2));
      }
  }
}
