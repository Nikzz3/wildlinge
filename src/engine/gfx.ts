import type { Bitmap } from '../core/bitmap';
import { parseColor } from '../core/bitmap';
import type { DrawOpts, Gfx, Light, Stage, Surface as LitSurface, TextOpts } from '../core/contracts';
import { GLYPH_OFFSET_Y, LINE_HEIGHT, charAdvance, glyphFor, measureText, wrapText } from './text';

export const SCREEN_W = 240;
export const SCREEN_H = 160;

export const COLORS = {
  text: '#11293b',
  textShadow: '#93653a2b',
  textLight: '#fffae9',
  textLightShadow: '#09182b',
  windowFill: '#fff8e4',
  windowFrame: '#18525b',
  windowInner: '#8ccec1',
  darkFill: '#15384a',
  darkFrame: '#081b2c',
  darkInner: '#52888e',
  barTrack: '#354a57',
  gold: '#ffc46b',
} as const;

type Surface = HTMLCanvasElement;

function makeSurface(w: number, h: number): Surface {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const surfaceCache = new WeakMap<Bitmap, Surface>();
const tintCache = new WeakMap<Bitmap, Map<string, Surface>>();

function toSurface(b: Bitmap, tint?: string): Surface {
  if (!tint) {
    let s = surfaceCache.get(b);
    if (!s) {
      s = makeSurface(b.w, b.h);
      const ctx = s.getContext('2d')!;
      const img = ctx.createImageData(b.w, b.h);
      img.data.set(b.data);
      ctx.putImageData(img, 0, 0);
      surfaceCache.set(b, s);
    }
    return s;
  }
  let byColor = tintCache.get(b);
  if (!byColor) tintCache.set(b, (byColor = new Map()));
  let s = byColor.get(tint);
  if (!s) {
    s = makeSurface(b.w, b.h);
    const ctx = s.getContext('2d')!;
    const img = ctx.createImageData(b.w, b.h);
    const [r, g, bl] = parseColor(tint);
    for (let i = 0; i < b.data.length; i += 4) {
      if (b.data[i + 3]! === 0) continue;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = bl;
      img.data[i + 3] = b.data[i + 3]!;
    }
    ctx.putImageData(img, 0, 0);
    byColor.set(tint, s);
  }
  return s;
}

/** Glyph surfaces per (char, color). */
const glyphCache = new Map<string, Surface | null>();

function glyphSurface(ch: string, color: string): Surface | null {
  const key = ch + '\u0000' + color;
  if (glyphCache.has(key)) return glyphCache.get(key)!;
  const g = glyphFor(ch);
  let s: Surface | null = null;
  if (g && g.w > 0) {
    s = makeSurface(g.w, g.rows.length);
    const ctx = s.getContext('2d')!;
    ctx.fillStyle = color;
    g.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') ctx.fillRect(x, y, 1, 1);
    });
  }
  glyphCache.set(key, s);
  return s;
}

/** A Gfx plus the end of the frame. */
export interface Renderer extends Gfx {
  /** Shows the frame. False: it has to be drawn once more (the lit renderer ran out of texture space). */
  present(): boolean;
  /** Real frame interval in ms; the lit renderer lowers its quality when the device cannot keep up. */
  pace(ms: number): void;
}

/** The windows, bars and measurements every renderer shares, built from its fillRect. */
export abstract class BaseGfx {
  readonly width = SCREEN_W;
  readonly height = SCREEN_H;
  readonly lineHeight = LINE_HEIGHT;

  abstract fillRect(x: number, y: number, w: number, h: number, color: string): void;

  strokeRect(x: number, y: number, w: number, h: number, color: string): void {
    this.fillRect(x, y, w, 1, color);
    this.fillRect(x, y + h - 1, w, 1, color);
    this.fillRect(x, y, 1, h, color);
    this.fillRect(x + w - 1, y, 1, h, color);
  }

  measureText(text: string): number {
    return measureText(text);
  }

  wrapText(text: string, maxWidth: number): string[] {
    return wrapText(text, maxWidth);
  }

  drawWindow(x: number, y: number, w: number, h: number, style: 'light' | 'dark' = 'light'): void {
    const light = style === 'light';
    const rim = light ? COLORS.windowInner : COLORS.darkInner;
    const fill = light ? COLORS.windowFill : COLORS.darkFill;
    // The three-pixel bevel also fits the small battle HUDs and area signs.
    this.fillRect(x + 3, y + h, w - 5, 1, '#06132980');
    this.fillRect(x + 4, y + h + 1, w - 6, 1, '#06132938');
    this.fillRect(x + 3, y, w - 6, h, COLORS.darkFrame);
    this.fillRect(x + 1, y + 1, w - 2, h - 2, COLORS.darkFrame);
    this.fillRect(x, y + 3, w, h - 6, COLORS.darkFrame);
    this.fillRect(x + 3, y + 1, w - 6, 1, rim);
    this.fillRect(x + 1, y + 3, 1, h - 6, rim);
    this.fillRect(x + 2, y + 2, w - 4, h - 4, light ? COLORS.windowFrame : '#24616d');
    this.fillRect(x + 3, y + 3, w - 6, h - 6, fill);
    this.fillRect(x + 4, y + 3, w - 8, 1, light ? '#ffffff' : '#235264');
    this.fillRect(x + 3, y + h - 7, w - 6, 4, light ? '#fcf0d3' : '#113246');
    this.fillRect(x + 3, y + h - 4, w - 6, 1, light ? '#dfcba7' : '#0e2538');
    // Brass corner fittings. Keep the full text area free for accents and descenders.
    for (const sx of [x + 1, x + w - 4]) {
      this.fillRect(sx, y + 1, 3, 1, '#ffe8a3');
      this.fillRect(sx + 1, y + 2, 1, 1, COLORS.gold);
      this.fillRect(sx + 1, y + h - 3, 1, 1, '#ecac53');
    }
  }

  drawBar(x: number, y: number, w: number, h: number, frac: number, color: string, track: string = COLORS.barTrack): void {
    this.fillRect(x, y, w, h, track);
    const fw = frac > 0 ? Math.max(1, Math.round(w * Math.min(1, frac))) : 0;
    if (fw > 0) {
      this.fillRect(x, y, fw, h, color);
      if (h >= 2) this.fillRect(x, y, fw, 1, '#ffffea70');
      if (h >= 3) this.fillRect(x, y + h - 1, fw, 1, '#081c3b4d');
    }
  }

  hpColor(frac: number): string {
    if (frac > 0.5) return '#34ce85';
    if (frac > 0.2) return '#ffbd38';
    return '#f45042';
  }
}

export class CanvasGfx extends BaseGfx implements Renderer {
  readonly lit = false;

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    super();
    ctx.imageSmoothingEnabled = false;
  }

  world(_stage: Stage, fn: () => void): void {
    fn();
  }

  surface(_surface: LitSurface, fn: () => void): void {
    fn();
  }

  light(_light: Light): void {}

  effect(_vx: number, _vy: number, fn: () => void): void {
    fn();
  }

  present(): boolean {
    return true;
  }

  pace(): void {}

  clear(color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  }

  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  drawBitmap(b: Bitmap, x: number, y: number, opts: DrawOpts = {}): void {
    const surface = toSurface(b, opts.tint);
    const src = opts.src ?? { x: 0, y: 0, w: b.w, h: b.h };
    const scale = opts.scale ?? 1;
    const dw = Math.round(src.w * scale);
    const dh = Math.round(src.h * scale);
    const ctx = this.ctx;
    const alpha = opts.alpha ?? 1;
    if (alpha <= 0) return;
    const rx = Math.round(x);
    const ry = Math.round(y);
    // most bitmaps are plain: saving the canvas state for each of them costs more than it looks
    if (alpha === 1 && !opts.flipX) {
      ctx.drawImage(surface, src.x, src.y, src.w, src.h, rx, ry, dw, dh);
      return;
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (opts.flipX) {
      ctx.translate(rx + dw, ry);
      ctx.scale(-1, 1);
      ctx.drawImage(surface, src.x, src.y, src.w, src.h, 0, 0, dw, dh);
    } else {
      ctx.drawImage(surface, src.x, src.y, src.w, src.h, rx, ry, dw, dh);
    }
    ctx.restore();
  }

  drawText(text: string, x: number, y: number, opts: TextOpts = {}): void {
    const color = opts.color ?? COLORS.text;
    const shadow = opts.shadow === undefined ? COLORS.textShadow : opts.shadow;
    let cx = Math.round(x);
    if (opts.align === 'center') cx -= Math.floor(measureText(text) / 2);
    else if (opts.align === 'right') cx -= measureText(text);
    const cy = Math.round(y) + GLYPH_OFFSET_Y;
    for (const ch of text) {
      if (ch !== ' ') {
        if (shadow) {
          const s = glyphSurface(ch, shadow);
          if (s) this.ctx.drawImage(s, cx + 1, cy + 1);
        }
        const g = glyphSurface(ch, color);
        if (g) this.ctx.drawImage(g, cx, cy);
      }
      cx += charAdvance(ch);
    }
  }

  overlay(color: string, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = color;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    ctx.restore();
  }

  translated(dx: number, dy: number, fn: () => void): void {
    this.ctx.save();
    this.ctx.translate(Math.round(dx), Math.round(dy));
    try {
      fn();
    } finally {
      this.ctx.restore();
    }
  }

  clipped(x: number, y: number, w: number, h: number, fn: () => void): void {
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(x, y, w, h);
    this.ctx.clip();
    try {
      fn();
    } finally {
      this.ctx.restore();
    }
  }
}
