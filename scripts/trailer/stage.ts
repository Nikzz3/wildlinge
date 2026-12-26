/**
 * Trailer camera: runs the real game scenes and films them in 1080p.
 *
 * Game pixels are always blown up by a whole number (8x = 240 px wide, 6x = 320, 5x = 384), and the camera moves in
 * output pixels, so pans stay smooth while the pixel art stays crisp. Everything is stepped frame by frame.
 */
import type { Bitmap } from '../../src/core/bitmap';
import type { BattleSetup } from '../../src/core/contracts';
import type { Dir } from '../../src/core/types';
import { BattleScene } from '../../src/battle/scene';
import { createCreature } from '../../src/creature';
import { createGame, type Game } from '../../src/engine/game';
import { CanvasGfx } from '../../src/engine/gfx';
import { OverworldScene } from '../../src/overworld/scene';
import { newGameState, setFlag } from '../../src/state';
import { START } from '../../src/world';

export const W = 1920;
export const H = 1080;
/** Letterbox: exactly the 240x112 battle field at 8x. */
export const BAR = 92;
export type Ctx = CanvasRenderingContext2D;

export const clamp = (t: number) => Math.max(0, Math.min(1, t));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
export const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;
export const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Something filmed for a while: step() advances one frame, draw() paints 1920x1080. */
export interface Take {
  step?(t: number): Promise<void> | void;
  draw(c: Ctx, t: number): void;
}

export interface Grade {
  /** Multiplied over the picture. */
  tint?: string;
  /** Light added from above. */
  glow?: string;
  bloom?: number;
  vignette?: number;
}

export interface Shot {
  name: string;
  start: number;
  frames: number;
  /** Crossfade over the previous shot (frames). */
  dissolve?: number;
  grade?: Grade;
  make(): Promise<Take> | Take;
}

// --- sound log -----------------------------------------------------------------------------------------------------

/** An effect of the game or of sounds.ts, a cry, or a cry squeezed to `seconds` starting at `hz`. */
export type Sound = { sfx: string } | { cry: string; faint?: boolean } | { chirp: string; hz: number; seconds: number };
export type Cue = { frame: number; gain: number } & Sound;
export const cues: Cue[] = [];
/** Trailer frame being simulated; null while a take is warming up (nothing is logged). */
export const clock: { frame: number | null } = { frame: null };
export function cue(sound: Sound, gain = 1): void {
  if (clock.frame !== null) cues.push({ frame: clock.frame, gain, ...sound });
}

// --- canvases --------------------------------------------------------------------------------------------------------

export function canvas(w: number, h: number): Ctx {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

const surfaces = new WeakMap<Bitmap, Map<string, HTMLCanvasElement>>();
/** Bitmap as a canvas, optionally as a flat silhouette. */
export function surface(b: Bitmap, tint = ''): HTMLCanvasElement {
  let byTint = surfaces.get(b);
  if (!byTint) surfaces.set(b, (byTint = new Map()));
  let s = byTint.get(tint);
  if (!s) {
    const c = canvas(b.w, b.h);
    const img = c.createImageData(b.w, b.h);
    img.data.set(b.data);
    c.putImageData(img, 0, 0);
    if (tint) {
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = tint;
      c.fillRect(0, 0, b.w, b.h);
    }
    byTint.set(tint, (s = c.canvas));
  }
  return s;
}

/** Draws a bitmap centered on (cx, bottom) in output pixels. */
export function sprite(c: Ctx, b: Bitmap, cx: number, bottom: number, scale: number, opts: { tint?: string; alpha?: number; flip?: boolean } = {}): void {
  c.save();
  c.imageSmoothingEnabled = false;
  c.globalAlpha *= clamp(opts.alpha ?? 1);
  c.translate(Math.round(cx), Math.round(bottom));
  if (opts.flip) c.scale(-1, 1);
  c.drawImage(surface(b, opts.tint), Math.round((-b.w * scale) / 2), Math.round(-b.h * scale), Math.round(b.w * scale), Math.round(b.h * scale));
  c.restore();
}

/** The game's Gfx on a canvas of any size. */
class WideGfx extends CanvasGfx {
  constructor(private readonly c: Ctx) {
    super(c);
    Object.assign(this, { width: c.canvas.width, height: c.canvas.height });
  }
  override clear(color: string): void {
    this.c.fillStyle = color;
    this.c.fillRect(0, 0, this.c.canvas.width, this.c.canvas.height);
  }
  override overlay(color: string, alpha: number): void {
    if (alpha <= 0) return;
    this.c.save();
    this.c.setTransform(1, 0, 0, 1, 0, 0);
    this.c.globalAlpha = Math.min(1, alpha);
    this.c.fillStyle = color;
    this.c.fillRect(0, 0, this.c.canvas.width, this.c.canvas.height);
    this.c.restore();
  }
}

const hd = canvas(W, H);
/** Copies native pixels to the output: `scale` is whole, `zoom` is a camera push around (fx, fy) in output pixels. */
function project(c: Ctx, src: HTMLCanvasElement, dx: number, dy: number, scale: number, zoom: number, fx = W / 2, fy = H / 2, rows = src.height): void {
  const blow = (to: Ctx) => {
    to.imageSmoothingEnabled = false;
    to.drawImage(src, 0, 0, src.width, rows, dx, dy, src.width * scale, rows * scale);
  };
  if (Math.abs(zoom - 1) < 0.0005) return blow(c);
  hd.fillStyle = '#000';
  hd.fillRect(0, 0, W, H);
  blow(hd);
  c.save();
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.translate(fx, fy);
  c.scale(zoom, zoom);
  c.drawImage(hd.canvas, -fx, -fy);
  c.restore();
}

// --- game -------------------------------------------------------------------------------------------------------------

const channel = new MessageChannel();
const pending: (() => void)[] = [];
channel.port1.onmessage = () => pending.shift()?.();
/** Lets promise chains (scripts, animations) settle between frames. */
const settle = () => new Promise<void>((resolve) => {
  pending.push(resolve);
  channel.port2.postMessage(0);
});

let seed = 7;
function boot(ctx: Ctx, cropDialogue = false): Game {
  const g = createGame(ctx.canvas, { testMode: false, manual: true, seed: seed++ * 7919, gfx: 'flat' });
  Object.assign(g, { gfx: new WideGfx(ctx) });
  let music: unknown = null;
  Object.assign(g.audio, {
    playMusic: (id: unknown) => (music = id),
    currentMusic: () => music,
    playJingle: () => g.wait(60),
    playSfx: (sfx: string) => {
      if (cropDialogue && sfx === 'text') return;
      cue({ sfx }, sfx === 'encounter' ? 0.55 : 1);
    },
    playCry: (cry: string, o?: { faint?: boolean }) => cue({ cry, faint: o?.faint }),
  });
  g.state = newGameState(START);
  return g;
}

async function tick(g: Game): Promise<void> {
  g.tick();
  await settle();
  if (g.errors.length) throw new Error(g.errors[0]);
}

export interface Cam {
  /** Center of the picture in map pixels. */
  x: number;
  y: number;
  zoom?: number;
}

export interface WorldOpts {
  map: string;
  /** Output pixels per game pixel. */
  scale: 5 | 6 | 8;
  /** Player start; leave out for shots without the player. */
  player?: { x: number; y: number; facing: Dir };
  flags?: readonly string[];
  setup?(ow: OverworldScene, g: Game): void;
  step?(t: number, ow: OverworldScene, g: Game): void;
  cam(t: number, ow: OverworldScene): Cam;
  /** Darkens the map before the lights in over() are added. */
  shade?: string;
  /** Painted over the picture in output pixels; at() converts map pixels. */
  over?(c: Ctx, t: number, at: (x: number, y: number) => [number, number], ow: OverworldScene): void;
}

/** Films a map. */
export async function world(o: WorldOpts): Promise<Take> {
  const ctx = canvas(Math.ceil(W / o.scale) + 2, Math.ceil(H / o.scale) + 2);
  const g = boot(ctx);
  for (const f of o.flags ?? []) setFlag(g.state, f);
  g.state.player = { mapId: o.map, ...(o.player ?? { x: 1, y: 1, facing: 'down' }) };
  const ow = new OverworldScene(g);
  g.reset(ow);
  if (!o.player) ow.player.place(-90, -90);
  // vary the water / smoke / weather phase between shots
  g.frame = 400 + seed * 37;
  await settle();
  o.setup?.(ow, g);
  let cam = o.cam(0, ow);
  return {
    async step(t) {
      o.step?.(t, ow, g);
      await tick(g);
      ow.banner = null;
      cam = o.cam(t, ow);
    },
    draw(c, t) {
      const left = cam.x - W / o.scale / 2;
      const top = cam.y - H / o.scale / 2;
      const x = Math.floor(left);
      const y = Math.floor(top);
      Object.assign(ow, { camera: { x, y } });
      g.render();
      const zoom = cam.zoom ?? 1;
      project(c, ctx.canvas, -Math.round((left - x) * o.scale), -Math.round((top - y) * o.scale), o.scale, zoom);
      if (o.shade) {
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.fillStyle = o.shade;
        c.fillRect(0, 0, W, H);
        c.restore();
      }
      o.over?.(c, t, (mx, my) => [W / 2 + (mx - cam.x) * o.scale * zoom, H / 2 + (my - cam.y) * o.scale * zoom], ow);
    },
  };
}

export interface BattleOpts {
  bg: BattleSetup['background'];
  player: string;
  enemy: string;
  level?: number;
  trainer?: BattleSetup['trainer'];
  hud?: boolean;
  /** Play the slide-in opening instead of starting with both creatures in place. */
  opening?: boolean;
  /** Animation frames run before the shot starts. */
  lead?: number;
  run(s: BattleScene, g: Game): Promise<void>;
  /** Push around a point of the 240x112 field. */
  cam?(t: number): Cam;
}

/** Films the battle field (without the text box). */
export async function battle(o: BattleOpts): Promise<Take> {
  const ctx = canvas(240, 160);
  const g = boot(ctx);
  const level = o.level ?? 30;
  g.state.party = [createCreature(o.player, level, g.rng, { uid: 1 })];
  const enemy = [createCreature(o.enemy, level, g.rng)];
  const s = new BattleScene(g, { kind: o.trainer ? 'trainer' : 'wild', enemy, trainer: o.trainer, background: o.bg });
  g.push(s);
  g.frame = seed * 41;
  if (!o.opening) {
    s.cover = 0;
    for (const side of ['player', 'enemy'] as const) {
      s.active[side] = 0;
      s.mons[side].species = side === 'player' ? o.player : o.enemy;
      s.hpShown[side] = s.shadows[side][0]!.hp;
      s.hud[side].visible = o.hud ?? false;
      const trainer = s.trainers[side];
      if (trainer) trainer.visible = false;
    }
    s.expShown = s.shadows.player[0]!.exp;
  }
  let failed: unknown = null;
  const start = () => void o.run(s, g).catch((e: unknown) => (failed = e));
  start();
  for (let i = 0; i < (o.lead ?? 0); i++) await tick(g);
  let cam: Cam = { x: 120, y: 56 };
  return {
    async step(t) {
      await tick(g);
      if (failed) throw failed;
      if (!(o.hud ?? false)) for (const side of ['player', 'enemy'] as const) s.hud[side].visible = false;
      cam = o.cam?.(t) ?? cam;
    },
    draw(c) {
      g.render();
      project(c, ctx.canvas, 0, BAR, 8, cam.zoom ?? 1, cam.x * 8, BAR + cam.y * 8, 112);
    },
  };
}

/** Films any other 240x160 game scene, cropped to its 240x112 stage. Taps A until `ready`, then the shot starts. */
export async function stage(start: (g: Game) => void, ready: (g: Game) => boolean | 'tap', cam: (t: number) => Cam): Promise<Take> {
  const ctx = canvas(240, 160);
  const g = boot(ctx, true);
  start(g);
  for (let i = 0; i < 3000; i++) {
    const r = ready(g);
    if (r === true) break;
    g.input.setButton('a', r === 'tap' && i % 4 < 2);
    await tick(g);
  }
  g.input.setButton('a', false);
  let view = cam(0);
  return {
    async step(t) {
      await tick(g);
      view = cam(t);
    },
    draw(c) {
      g.render();
      project(c, ctx.canvas, 0, BAR, 8, view.zoom ?? 1, view.x * 8, BAR + view.y * 8, 112);
    },
  };
}

// --- atmosphere in front of the lens -----------------------------------------------------------------------------------

const softDot = new Map<string, HTMLCanvasElement>();
export function softLight(color: string): HTMLCanvasElement {
  let s = softDot.get(color);
  if (!s) {
    const c = canvas(128, 128);
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, color);
    g.addColorStop(0.35, `${color}90`);
    g.addColorStop(1, `${color}00`);
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    softDot.set(color, (s = c.canvas));
  }
  return s;
}

export function light(c: Ctx, x: number, y: number, r: number, color: string, alpha: number): void {
  if (alpha <= 0) return;
  c.save();
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = clamp(alpha);
  c.imageSmoothingEnabled = true;
  c.drawImage(softLight(color), x - r, y - r, 2 * r, 2 * r);
  c.restore();
}

/** Out-of-focus snow or pollen close to the lens; drifts with the camera (px, py in output pixels). */
export function bokeh(c: Ctx, t: number, o: { n: number; color: string; size: number; vx: number; vy: number; alpha: number; px?: number; py?: number }): void {
  c.save();
  c.globalCompositeOperation = 'screen';
  c.imageSmoothingEnabled = true;
  for (let i = 0; i < o.n; i++) {
    const depth = 0.4 + rand(i) * 0.9;
    const r = o.size * depth;
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    const x = wrap(rand(i + 50) * 2200 + t * o.vx * depth + Math.sin(t / 50 + i) * 24 - (o.px ?? 0) * depth, W + 240) - 120;
    const y = wrap(rand(i + 90) * 1300 + t * o.vy * depth + Math.cos(t / 60 + i * 2) * 16 - (o.py ?? 0) * depth, H + 240) - 120;
    c.globalAlpha = o.alpha * (0.5 + 0.5 * Math.sin(t / 40 + i * 1.7)) * (0.5 + rand(i + 7) * 0.5);
    c.drawImage(softLight(o.color), x - r, y - r, 2 * r, 2 * r);
  }
  c.restore();
}

const small = canvas(480, 270);
let vignette: HTMLCanvasElement | null = null;

/** Bloom, colour and vignette. */
export function grade(c: Ctx, g: Grade = {}): void {
  const bloom = g.bloom ?? 0.22;
  if (bloom > 0) {
    small.save();
    small.imageSmoothingEnabled = true;
    small.filter = 'brightness(0.8) contrast(1.7) blur(7px)';
    small.drawImage(c.canvas, 0, 0, 480, 270);
    small.restore();
    c.save();
    c.globalCompositeOperation = 'screen';
    c.globalAlpha = bloom;
    c.imageSmoothingEnabled = true;
    c.drawImage(small.canvas, 0, 0, W, H);
    c.restore();
  }
  if (g.tint) {
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = g.tint;
    c.fillRect(0, 0, W, H);
    c.restore();
  }
  if (g.glow) {
    c.save();
    c.globalCompositeOperation = 'screen';
    const l = c.createLinearGradient(0, BAR, W * 0.35, H);
    l.addColorStop(0, g.glow);
    l.addColorStop(0.75, '#000000');
    c.fillStyle = l;
    c.fillRect(0, 0, W, H);
    c.restore();
  }
  if (!vignette) {
    const v = canvas(W, H);
    const r = v.createRadialGradient(W / 2, H / 2, 520, W / 2, H / 2, 1180);
    r.addColorStop(0, '#050a1c00');
    r.addColorStop(1, '#050a1cff');
    v.fillStyle = r;
    v.fillRect(0, 0, W, H);
    vignette = v.canvas;
  }
  c.save();
  c.globalAlpha = g.vignette ?? 0.45;
  c.drawImage(vignette, 0, 0);
  c.restore();
}
