/**
 * The cut: 120 BPM, one beat = 30 frames, one bar = 120 frames. Every shot starts on a beat of score.ts.
 * No text anywhere except the logo; the letterbox hides the game's dialog area.
 */
import { creatureSprite, FONT, trainerPortrait } from '../../src/art';
import { hikerFigure } from '../../src/art/characters';
import { throwCrystal, faint, hpChange, intro, sendOut } from '../../src/battle/ui/anims';
import { backdrop } from '../../src/battle/ui/backdrop';
import { playMoveFx } from '../../src/battle/ui/move-fx';
import { BattleTransition } from '../../src/battle/ui/transition';
import type { BattleScene } from '../../src/battle/scene';
import { blit, createBitmap, flipX, parseColor, scaleNearest, setPixel } from '../../src/core/bitmap';
import type { Side } from '../../src/core/contracts';
import { TILE_META } from '../../src/core/tiles-meta';
import type { BattleBg, CharSpriteId, Dir } from '../../src/core/types';
import { createCreature } from '../../src/creature';
import { getMove, SPECIES } from '../../src/data';
import { Npc } from '../../src/overworld/actor';
import type { OverworldScene } from '../../src/overworld/scene';
import { alvenland, onRidge, shorePines } from '../../src/scenes/alvenland';
import { runEvolution } from '../../src/scenes/evolution';
import { hash01 } from '../../src/scenes/fx';
import { titleLogo } from '../../src/scenes/logo';
import {
  BAR, battle, type BattleOpts, bokeh, clamp, type Ctx, cue, easeOut, H, lerp, light, rand, type Shot, smooth,
  sprite, stage, surface, type Take, W, world, type WorldOpts,
} from './stage';

const BEAT = 30;
const BAR_F = 120;
/** First frame of a bar (1-based), plus beats. */
const at = (bar: number, beat = 0) => (bar - 1) * BAR_F + beat * BEAT;
export const TOTAL = at(40);

const dirs = (s: string) => [...s].map((c) => ({ U: 'up', D: 'down', L: 'left', R: 'right' })[c] as Dir);

// --- painted landscapes ---------------------------------------------------------------------------------------------

/** The valley in the morning, at three output pixels per painted pixel. */
function openingTake(): Take {
  const back = surface(alvenland(760, 340, true));
  const pines = surface(shorePines(900, 340, true));
  const flock = Array.from({ length: 9 }, (_, i) => ({ x: Math.abs(i - 4) * -34 + rand(i) * 14, y: (i - 4) * 17 + rand(i + 20) * 9, p: rand(i + 40) * 9 }));
  return {
    draw(c, t) {
      const p = smooth(t / 460) * 0.75 + (t / 460) * 0.25;
      const zoom = lerp(1.16, 1, p);
      c.save();
      c.translate(W / 2, 560);
      c.scale(zoom, zoom);
      c.translate(-W / 2, -560);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      const big = (img: HTMLCanvasElement, x: number, y: number) => c.drawImage(img, x, y, img.width * 3, img.height * 3);
      c.imageSmoothingEnabled = zoom > 1.001;
      big(back, lerp(-250, -120, p), 14);
      // light on the water
      for (let i = 0; i < 90; i++) {
        const depth = rand(i + 400);
        const s = Math.sin(t / (10 + depth * 12) + i * 4);
        if (s < 0.2) continue;
        c.fillStyle = `rgba(255,252,226,${(s - 0.2) * 0.75})`;
        const x = W / 2 + (rand(i + 80) - 0.5) * 1500 * (0.35 + depth);
        c.fillRect(Math.round(x / 3) * 3, 735 + Math.round(depth * 80) * 3, 6 + Math.round(depth * 6) * 3, 3);
      }
      light(c, W / 2 + 70, 560, 760, '#fff0c0', 0.5 + 0.06 * Math.sin(t / 40));
      // a flock crosses the valley
      for (const b of flock) {
        const x = 420 + t * 2.1 + b.x;
        const y = 420 - t * 0.28 + b.y;
        const flap = Math.sin(t / 5 + b.p) > 0 ? -1 : 1;
        c.fillStyle = '#1d4058';
        c.fillRect(Math.round(x), Math.round(y), 6, 3);
        for (const d of [-1, 1]) {
          c.fillRect(Math.round(x + d * 6), Math.round(y + flap * 3), 6, 3);
          c.fillRect(Math.round(x + d * 11), Math.round(y + flap * 6), 5, 3);
        }
      }
      big(pines, lerp(-60, -420, p), lerp(-30, 40, p));
      c.restore();
      bokeh(c, t, { n: 16, color: '#fff2b0', size: 34, vx: 0.5, vy: -0.4, alpha: 0.4 });
    },
  };
}

/** Key art at sunset: the hero, the three partners and the logo. */
function titleTake(): Take {
  const b = alvenland(640, 360);
  blit(b, shorePines(640, 360), 0, 0);
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(hash01(i) * b.w);
    setPixel(b, x, Math.floor(hash01(i + 432) ** 1.8 * 126), parseColor(i % 4 === 0 ? '#ffe8a9' : '#9cb6d3'));
  }
  const ground = createBitmap(b.w, b.h);
  for (let x = 0; x < b.w; x++) {
    const d = Math.abs(x - b.w / 2);
    const base = 275 + Math.min(46, Math.max(0, d - 70) * 0.4) + Math.sin(x / 12) * 2;
    const top = Math.round(base - hash01(x * 91) * 4 - Math.sin(x / 4) * 2);
    for (let y = top; y < b.h; y++) {
      const depth = y - top;
      const n = hash01(Math.floor(x / 3) + Math.floor(y / 2) * 79);
      setPixel(ground, x, y, parseColor(depth < 2 ? '#ec9752' : depth < 7 + n * 6 ? '#774557' : depth < 11 + n * 14 ? '#392f4b' : '#07192c'));
    }
    if (d < 66 || hash01(x) < 0.4) continue;
    const height = 2 + hash01(x * 14) ** 3 * 15;
    for (let j = 0; j < height; j++) setPixel(ground, x + Math.floor(Math.sin(x) * j * 0.5), top - j, parseColor(j > height - 2 ? '#ffba5a' : '#3e3042'));
  }
  onRidge(ground, flipX(scaleNearest(creatureSprite('sproessli', 'back'), 0.76)), 259, 281);
  onRidge(ground, scaleNearest(creatureSprite('zuendli', 'back'), 0.8), 296, 277);
  onRidge(ground, scaleNearest(hikerFigure('player'), 1.2), 326, 276);
  onRidge(ground, flipX(scaleNearest(creatureSprite('biberli', 'back'), 0.88)), 363, 279);
  const back = surface(b);
  const front = surface(ground);
  const logo = titleLogo();
  const LOGO_X = Math.round((W - logo.w * 6) / 2);
  const LOGO_Y = 84;
  const subtitle = [...'Alpenglühen'].map((ch) => FONT.glyphs[ch]!);
  const sub = createBitmap(subtitle.reduce((w, g) => w + g.w + 2, -2), FONT.height);
  let pen = 0;
  for (const g of subtitle) {
    g.rows.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && setPixel(sub, pen + x, y, parseColor('#fff2cd'))));
    pen += g.w + 2;
  }
  const SUB_AT = 78;
  return {
    step(t) {
      if (t === SUB_AT) cue({ sfx: 'save' }, 0.6);
    },
    draw(c, t) {
      const zoom = lerp(1.07, 1, easeOut(t / 420));
      c.save();
      c.translate(W / 2, 700);
      c.scale(zoom, zoom);
      c.translate(-W / 2, -700);
      c.imageSmoothingEnabled = zoom > 1.001;
      c.drawImage(back, 0, 0, W, H);
      light(c, W / 2, 590, 620 + 20 * Math.sin(t / 25), '#ffd890', 0.55 + 0.4 * (1 - easeOut(t / 60)));
      for (let i = 0; i < 80; i++) {
        const depth = rand(i + 400);
        const s = Math.sin(t / (9 + depth * 12) + i * 4);
        if (s < 0) continue;
        c.fillStyle = `rgba(255,226,170,${s * 0.7})`;
        c.fillRect(Math.round((W / 2 + (rand(i + 80) - 0.5) * 1300) / 3) * 3, 762 + Math.round(depth * 38) * 3, 6 + Math.round(depth * 4) * 3, 3);
      }
      c.imageSmoothingEnabled = zoom > 1.001;
      c.drawImage(front, 0, 0, W, H);
      for (let i = 0; i < 46; i++) {
        const a = (Math.sin(t / 26 + i * 5) + 1) / 2;
        const x = rand(i + 873) * W + Math.sin(t / 70 + i) * 34;
        const y = 1010 - rand(i + 854) * 330 - ((t * (0.3 + rand(i) * 0.5)) % 120);
        light(c, x, y, 16, '#ffa040', a * 0.8);
        c.fillStyle = `rgba(255,236,150,${a})`;
        c.fillRect(Math.round(x), Math.round(y), 3, 3);
      }
      c.restore();

      // letters slam in one after another, then the enamel plate opens
      c.imageSmoothingEnabled = false;
      logo.letters.forEach((l, i) => {
        const p = clamp((t - i * 3) / 13);
        if (p <= 0) return;
        const s = 6 * lerp(3.2, 1, easeOut(p));
        const cx = LOGO_X + (l.x + l.full.w / 2) * 6;
        const cy = LOGO_Y + (l.full.h / 2) * 6;
        c.globalAlpha = clamp(p * 2.5);
        c.drawImage(surface(l.full), Math.round(cx - (l.full.w * s) / 2), Math.round(cy - (l.full.h * s) / 2), l.full.w * s, l.full.h * s);
        const flash = 1 - clamp((t - i * 3 - 11) / 16);
        if (p >= 1 && flash > 0) {
          c.globalAlpha = flash;
          c.drawImage(surface(l.face, '#ffffff'), LOGO_X + l.x * 6, LOGO_Y, l.face.w * 6, l.face.h * 6);
        }
        c.globalAlpha = 1;
      });
      // shine sweeping over the gold
      for (const from of [120, 330]) {
        const k = (t - from) / 60;
        if (k <= 0 || k >= 1) continue;
        const sx = LOGO_X - 160 + k * (logo.w * 6 + 320);
        for (let row = 0; row < logo.h; row++) {
          c.save();
          c.beginPath();
          c.rect(Math.round((sx - row * 3) / 6) * 6, LOGO_Y + row * 6, 36, 6);
          c.clip();
          c.globalAlpha = 0.75;
          for (const l of logo.letters) c.drawImage(surface(l.face), LOGO_X + l.x * 6, LOGO_Y, l.face.w * 6, l.face.h * 6);
          c.restore();
        }
      }
      const open = easeOut((t - SUB_AT) / 26);
      if (open > 0) {
        const cy = LOGO_Y + logo.h * 6 + 34;
        const half = Math.round(((sub.w * 6) / 2 + 60) * open);
        c.fillStyle = '#151b39';
        for (let y = -42; y < 42; y += 6) {
          const w = half - Math.abs(y + 3) + 20;
          if (w > 0) c.fillRect(Math.round((W / 2 - w) / 6) * 6, cy + y, Math.round(w / 3) * 6, 6);
        }
        c.save();
        c.beginPath();
        c.rect(W / 2 - half, cy - 60, half * 2, 120);
        c.clip();
        c.globalAlpha = clamp((t - SUB_AT - 8) / 16);
        c.drawImage(surface(sub), W / 2 - sub.w * 3, cy - 42, sub.w * 6, sub.h * 6);
        c.restore();
      }
    },
  };
}

// --- graphic shots --------------------------------------------------------------------------------------------------

function streaks(c: Ctx, t: number, color: string, alpha: number, speed: number, n = 46): void {
  c.save();
  c.globalCompositeOperation = 'screen';
  for (let i = 0; i < n; i++) {
    const w = 160 + rand(i) * 560;
    const v = speed * (0.5 + rand(i + 9));
    const x = ((((rand(i + 30) * 3000 + t * v) % (W + 900)) + W + 900) % (W + 900)) - 700;
    c.globalAlpha = alpha * (0.3 + rand(i + 60) * 0.7);
    c.fillStyle = color;
    c.fillRect(x, BAR + Math.round((rand(i + 90) * 896) / 8) * 8, w, 8);
  }
  c.restore();
}

function scenery(c: Ctx, bg: BattleBg, zoom: number, dim: string, shift = 0): void {
  c.save();
  c.translate(W / 2 + shift, H / 2);
  c.scale(zoom, zoom);
  c.imageSmoothingEnabled = true;
  c.filter = 'blur(6px)';
  c.drawImage(surface(backdrop(bg)), -W / 2, -448, W, 896);
  c.filter = 'none';
  c.restore();
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = dim;
  c.fillRect(0, 0, W, H);
  c.restore();
}

/** A character rushes into the frame and keeps drifting. */
function portrait(id: CharSpriteId, bg: BattleBg, dim: string, streak: string, side: 1 | -1, sound?: string): Take {
  const b = trainerPortrait(id);
  return {
    step(t) {
      if (t === 0 && sound) cue({ sfx: sound }, 1);
    },
    draw(c, t) {
      scenery(c, bg, 1.25 + t * 0.0012, dim, -side * t * 0.8);
      streaks(c, t, streak, 0.34, side * 46);
      const x = W / 2 + side * (-150 + 1500 * (1 - easeOut(t / 9)) + t * 1.5);
      const bottom = BAR + 896 + 6;
      for (const [d, a] of [[90, 0.16], [45, 0.3]] as const) sprite(c, b, x + side * d * (1 + 6 * (1 - easeOut(t / 12))), bottom, 16, { tint: streak, alpha: a });
      sprite(c, b, x + 14, bottom + 10, 16, { tint: '#050818', alpha: 0.45 });
      sprite(c, b, x, bottom, 16);
    },
  };
}

/** The three partners, one slanted panel per beat. */
function partnersTake(): Take {
  const panels = [
    { id: 'sproessli', bg: 'forest' as BattleBg, glow: '#b8ff90' },
    { id: 'zuendli', bg: 'summit' as BattleBg, glow: '#ffb060' },
    { id: 'biberli', bg: 'water' as BattleBg, glow: '#90e8ff' },
  ];
  const SLANT = 150;
  return {
    step(t) {
      const i = t / BEAT;
      if (i < 3 && Number.isInteger(i)) {
        cue({ sfx: 'throw' }, 0.6);
        cue({ cry: panels[i]!.id }, 0.9);
      }
    },
    draw(c, t) {
      c.fillStyle = '#081426';
      c.fillRect(0, 0, W, H);
      panels.forEach((p, i) => {
        const k = easeOut((t - i * BEAT) / 11);
        if (k <= 0) return;
        const dy = (1 - k) * 1100 * (i % 2 ? 1 : -1);
        const x0 = i * 640;
        const path = (inset: number) => {
          c.beginPath();
          c.moveTo((i === 0 ? -SLANT : x0) + SLANT / 2 + inset, dy);
          c.lineTo((i === 2 ? W + SLANT : x0 + 640) + SLANT / 2 - inset, dy);
          c.lineTo((i === 2 ? W + SLANT : x0 + 640) - SLANT / 2 - inset, dy + H);
          c.lineTo((i === 0 ? -SLANT : x0) - SLANT / 2 + inset, dy + H);
          c.closePath();
        };
        c.save();
        path(0);
        c.fillStyle = '#fff6d8';
        c.fill();
        path(i === 0 ? 0 : 7);
        c.clip();
        c.imageSmoothingEnabled = false;
        const cx = x0 + 320;
        c.drawImage(surface(backdrop(p.bg)), cx - 960 + (i - 1) * -t * 0.3, BAR + dy, W, 896);
        light(c, cx, 620 + dy, 460, p.glow, 0.55 + 0.1 * Math.sin(t / 9 + i));
        const hop = Math.abs(Math.sin(clamp((t - i * BEAT - 8) / 20) * Math.PI)) * 46;
        const breath = Math.round(Math.sin(t / 11 + i) * 1.2) * 4;
        const b = creatureSprite(p.id, 'front');
        c.fillStyle = '#0a123c66';
        c.beginPath();
        c.ellipse(cx, 850 + dy, 190 - hop, 26, 0, 0, Math.PI * 2);
        c.fill();
        sprite(c, b, cx, 860 + dy - hop - breath, 12);
        const white = 1 - clamp((t - i * BEAT) / 16);
        if (white > 0) sprite(c, b, cx, 860 + dy - hop - breath, 12, { tint: '#ffffff', alpha: white });
        c.restore();
      });
    },
  };
}

const TYPE_LIGHT: Record<string, string> = {
  normal: '#ffe8c0', fire: '#ff8038', water: '#48b0ff', plant: '#78e058', spark: '#ffe038', earth: '#e0a058', wind: '#a8f0ff',
  frost: '#90e8ff', toxic: '#c868f0', spirit: '#8878ff', metal: '#b8c8e0', light: '#fff0a0',
};
/** Notes of the bar's G major chord, low and high in turn, so neighbours stay apart. */
const CHIRPS = [196, 587, 247, 784, 147, 494, 294, 988];
const STARS = ['sturmdohle', 'fratzgeist', 'erzborst', 'seefuerst', 'voltmarder', 'gondeli', 'foehngeier', 'bernhardin'];

/** One creature per eighth note, filling the frame. */
function creatureTake(id: string, i: number): Take {
  const s = SPECIES.find((x) => x.id === id)!;
  const color = TYPE_LIGHT[s.types[s.types.length - 1]!] ?? '#ffffff';
  const b = creatureSprite(id, 'front');
  const side = i % 2 ? 1 : -1;
  return {
    step(t) {
      if (t === 0) cue({ chirp: id, hz: CHIRPS[i]!, seconds: 0.19 }, 1.3);
    },
    draw(c, t) {
      c.fillStyle = '#0a1024';
      c.fillRect(0, 0, W, H);
      light(c, W / 2, H / 2, 1250, color, 0.95);
      streaks(c, t + i * 40, '#ffffff', 0.2, side * 60, 30);
      const x = W / 2 + side * (260 * (1 - easeOut(t / 7)) - t * 3);
      const bottom = H / 2 + 24 * 16 + 20;
      sprite(c, b, x + 22, bottom + 18, 16, { tint: '#050818', alpha: 0.5 });
      sprite(c, b, x, bottom, 16);
      const white = 1 - t / 5;
      if (white > 0) sprite(c, b, x, bottom, 16, { tint: '#ffffff', alpha: white });
    },
  };
}

/** Everyone: 43 Wildlinge around the one that is still a shadow. */
function everyoneTake(): Take {
  const others = SPECIES.filter((s) => s.id !== 'lindglut').map((s) => s.id);
  const slots = Array.from({ length: 44 }, (_, i) => {
    const row = Math.floor(i / 9);
    const n = row === 4 ? 8 : 9;
    return { x: W / 2 + ((i % 9) - (n - 1) / 2) * 206, y: BAR + 188 + row * 172, center: i === 22 };
  });
  const order = slots.map((s, i) => ({ i, d: Math.hypot(s.x - W / 2, (s.y - H / 2) * 1.6) + rand(i) * 80 })).sort((a, b) => a.d - b.d);
  const born = new Map(order.map((o, k) => [o.i, k * 1.4]));
  let next = 0;
  return {
    step(t) {
      if (t >= 4 + next * 8 && next < 9) {
        cue({ sfx: 'catch_fail' }, 0.3);
        next++;
      }
    },
    draw(c, t) {
      const zoom = lerp(1.75, 1, easeOut(t / 95));
      c.fillStyle = '#101436';
      c.fillRect(0, 0, W, H);
      light(c, W / 2, H / 2, 1900, '#ff9a58', 1);
      c.save();
      c.globalCompositeOperation = 'screen';
      c.translate(W / 2, H / 2);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + t * 0.006;
        c.fillStyle = 'rgba(255,190,110,0.13)';
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, 1400, a, a + 0.2);
        c.closePath();
        c.fill();
      }
      c.restore();
      c.save();
      c.translate(W / 2, H / 2);
      c.scale(zoom, zoom);
      c.translate(-W / 2, -H / 2);
      let k = 0;
      slots.forEach((s, i) => {
        const id = s.center ? 'lindglut' : others[k++]!;
        const age = t - born.get(i)!;
        if (age < 0) return;
        const b = creatureSprite(id, 'front');
        const pop = 4 * (age < 6 ? lerp(0.3, 1.25, age / 6) : lerp(1.25, 1, clamp((age - 6) / 6)));
        const y = s.y - Math.abs(Math.sin(t / 15 * Math.PI + (i % 2) * 1.57)) * (age > 14 ? 9 : 0);
        if (s.center) {
          light(c, s.x, s.y - 70, 210 + 20 * Math.sin(t / 6), '#ffd070', 0.9);
          sprite(c, b, s.x, s.y, pop, { tint: '#2a1030' });
          return;
        }
        sprite(c, b, s.x + 5, y + 5, pop, { tint: '#050818', alpha: 0.4 });
        sprite(c, b, s.x, y, pop);
        if (age < 9) sprite(c, b, s.x, y, pop, { tint: '#ffffff', alpha: 1 - age / 9 });
      });
      c.restore();
    },
  };
}

/** Lindglut, face to face. Ends in white. */
function guardianTake(): Take {
  const b = creatureSprite('lindglut', 'front');
  return {
    step(t) {
      if (t === 0) {
        cue({ sfx: 'guardian_roar' }, 0.95);
        cue({ cry: 'lindglut' }, 0.45);
      }
    },
    draw(c, t) {
      const shake = t < 34 ? Math.round(Math.sin(t * 2.6) * 10 * (1 - t / 34)) : 0;
      scenery(c, 'summit', 1.3 + t * 0.004, '#c06a70');
      c.save();
      c.globalCompositeOperation = 'screen';
      c.translate(W / 2 - 40, 470);
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2 + t * 0.012;
        c.fillStyle = `rgba(255,180,80,${0.12 + t * 0.004})`;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, 1500, a, a + 0.1 + 0.05 * Math.sin(i * 3));
        c.closePath();
        c.fill();
      }
      c.restore();
      light(c, W / 2 - 40, 470, 760 + t * 6, '#ffc060', 0.9);
      const scale = 18;
      const bottom = H / 2 + 24 * scale + 40 + Math.round(Math.sin(t / 9) * 6);
      sprite(c, b, W / 2 + shake, bottom, scale);
      for (let i = 0; i < 60; i++) {
        const age = (t * (1 + rand(i)) + rand(i + 5) * 70) % 70;
        const x = W / 2 + (rand(i + 11) - 0.5) * 1700 + Math.sin(age / 9 + i) * 30;
        light(c, x, 1000 - age * 13, 22, '#ff9a38', 1 - age / 70);
      }
      c.fillStyle = `rgba(255,250,235,${smooth((t - 36) / 22)})`;
      c.fillRect(0, 0, W, H);
    },
  };
}

// --- battle choreography --------------------------------------------------------------------------------------------

/** Evens out the loudness of the impacts in sounds.ts. */
const IMPACT_GAIN: Partial<Record<string, number>> = { fire: 0.9, water: 1.2, spark: 1.6, plant: 1.6, earth: 0.6, frost: 1.45, spirit: 0.8, light: 0.95 };
const REACH = { status: 10, physical: 14, special: 30 } as const;
/** An attack that lands exactly on frame `hit` of the shot. */
async function strike(s: BattleScene, side: Side, move: string, hit: number): Promise<void> {
  const m = getMove(move);
  const reach = m.category === 'special' && m.type === 'spark' ? 18 : m.category === 'special' && m.type === 'light' ? 20 : REACH[m.category];
  if (hit > reach) await s.wait(hit - reach);
  if (m.category === 'special') cue({ sfx: 'throw' }, 0.6);
  void playMoveFx(s, side, move);
  await s.wait(reach);
  cue({ sfx: `impact_${m.type}` }, IMPACT_GAIN[m.type] ?? 1);
  s.shake(18, 3);
  const foe = side === 'player' ? 'enemy' : 'player';
  for (let i = 0; i < 4; i++) {
    s.mons[foe].hidden = true;
    await s.wait(3);
    s.mons[foe].hidden = false;
    await s.wait(3);
  }
}

/** Montage cut: two beats, impact on the second. */
function clash(name: string, start: number, o: Pick<BattleOpts, 'bg' | 'player' | 'enemy'> & { side?: Side; move: string }): Shot {
  const side = o.side ?? 'player';
  const target = side === 'player' ? { x: 176, y: 40 } : { x: 64, y: 84 };
  return {
    name, start, frames: 2 * BEAT, grade: { bloom: 0.34 },
    make: () => battle({
      bg: o.bg, player: o.player, enemy: o.enemy,
      run: (s) => strike(s, side, o.move, BEAT),
      cam: (t) => {
        const push = lerp(1.02, 1.12, smooth(t / BEAT));
        return { ...target, zoom: t < BEAT ? push : push + 0.12 * (1 - easeOut((t - BEAT) / 22)) };
      },
    }),
  };
}

// --- overworld helpers ------------------------------------------------------------------------------------------------

/** Camera that trails the player with a soft lag. */
function follow(dx = 0, dy = 0, stiffness = 0.09) {
  let x = NaN;
  let y = NaN;
  return (ow: OverworldScene, zoom = 1) => {
    const tx = ow.player.pixelX() + 8 + dx;
    const ty = ow.player.pixelY() + 6 + dy;
    x = Number.isNaN(x) ? tx : x + (tx - x) * stiffness;
    y = Number.isNaN(y) ? ty : y + (ty - y) * stiffness;
    return { x, y, zoom };
  };
}

function rustle(ow: OverworldScene, t: number, every: number): void {
  const tile = ow.model.tile(ow.player.x, ow.player.y);
  if (t % every === 0 && ow.player.moving && tile && TILE_META[tile].tall) cue({ sfx: 'grass' }, 0.45 + 0.5 * rand(t));
}

/** One beat of running up through a place; the player stays in the same spot of the frame from cut to cut. */
function sprint(name: string, start: number, map: string, x: number, y: number, grade: Shot['grade'], over?: WorldOpts['over']): Shot {
  return {
    name, start, frames: BEAT, grade,
    make: () => world({
      map, scale: 8, player: { x, y, facing: 'up' },
      setup: (ow) => {
        ow.npcs = [];
        void ow.player.walkPath(dirs('UUUUUUUU'), 8);
      },
      cam: (_t, ow) => ({ x: ow.player.pixelX() + 8, y: ow.player.pixelY() - 4 }),
      over,
    }),
  };
}

const snowfall = (c: Ctx, t: number) => bokeh(c, t, { n: 34, color: '#ffffff', size: 26, vx: 4.2, vy: 5.4, alpha: 0.6 });
const pollen = (c: Ctx, t: number) => bokeh(c, t, { n: 14, color: '#fff3a8', size: 40, vx: 0.6, vy: -0.5, alpha: 0.4 });

/** The Alpenglut: three braziers in front of the summit rocks. */
function flames(c: Ctx, t: number, pos: (x: number, y: number) => [number, number], power: number): void {
  for (let i = 0; i < 3; i++) {
    const [x, y] = pos(152 + i * 16, 54);
    light(c, x, y, 190 + power * 420 + 22 * Math.sin(t / 4 + i * 2), '#c85a18', 0.35 + power * 0.3);
    light(c, x, y - 10, 80, '#ff9a38', 0.3);
  }
}

const grunt = (id: number, x: number, y: number, facing: Dir) => new Npc({ id: `extra_${id}`, x, y, facing, sprite: 'grunt' });

// --- the cut ------------------------------------------------------------------------------------------------------------

export const SHOTS: readonly Shot[] = [
  // Act 1: wonder, nobody around
  { name: 'valley', start: at(1), frames: at(4) + 40, grade: { bloom: 0.2, vignette: 0.4 }, make: openingTake },
  {
    name: 'moosbach', start: at(4), dissolve: 40, frames: 2 * BAR_F + 30, grade: { glow: '#4a3410', bloom: 0.25 },
    make: () => world({
      map: 'moosbach', scale: 5,
      cam: (t) => ({ x: lerp(196, 150, smooth(t / 290)), y: lerp(214, 108, smooth(t / 290)) }),
      over: pollen,
    }),
  },
  {
    name: 'forest', start: at(6), dissolve: 30, frames: BAR_F + 30, grade: { glow: '#2e4a18', bloom: 0.34 },
    make: () => world({
      map: 'fluesterwald', scale: 6,
      setup: (ow) => { ow.npcs = []; },
      cam: (t) => ({ x: lerp(150, 92, smooth(t / 170)), y: lerp(206, 196, smooth(t / 170)) }),
      over: (c, t) => bokeh(c, t, { n: 24, color: '#e8ff90', size: 30, vx: -0.7, vy: -0.7, alpha: 0.55 }),
    }),
  },
  {
    name: 'lake', start: at(7), dissolve: 30, frames: BAR_F + 30, grade: { glow: '#3a3818', bloom: 0.3 },
    make: () => world({
      map: 'seewil', scale: 6,
      cam: (t) => ({ x: lerp(262, 318, smooth(t / 170)), y: lerp(168, 216, smooth(t / 170)) }),
    }),
  },
  {
    name: 'frostalp', start: at(8), dissolve: 30, frames: BAR_F, grade: { tint: '#dbe6ff', bloom: 0.2 },
    make: () => world({
      map: 'frostalp', scale: 5,
      setup: (ow) => { ow.npcs = ow.npcs.filter((n) => n.id !== 'rival'); },
      cam: (t) => ({ x: 192, y: lerp(214, 128, smooth(t / 150)) }),
      over: snowfall,
    }),
  },

  // Act 2: the journey
  {
    name: 'leave-home', start: at(9), frames: BAR_F, grade: { glow: '#4a3410' },
    make: () => {
      const cam = follow(14, 6, 0.06);
      return world({
        map: 'moosbach', scale: 8, player: { x: 4, y: 5, facing: 'down' },
        setup: (ow) => {
          cue({ sfx: 'door' }, 1.15);
          void ow.player.walkPath(dirs('DRRRRR'), 14).then(() => ow.player.walkPath(dirs('UUUU'), 8));
        },
        cam: (_t, ow) => cam(ow),
        over: pollen,
      });
    },
  },
  {
    name: 'lab', start: at(10), frames: BAR_F, grade: { glow: '#2a2440', bloom: 0.3 },
    make: () => world({
      map: 'arven_lab', scale: 8, player: { x: 5, y: 8, facing: 'up' },
      setup: (ow) => { void ow.player.walkPath(dirs('UUUU'), 16); },
      step: (t, ow) => {
        if (t === 66) {
          const rival = ow.findNpc('rival');
          if (rival) rival.emote = { kind: 'exclaim', frames: 40 };
          cue({ sfx: 'exclaim' }, 0.7);
        }
      },
      cam: (t) => ({ x: 92, y: lerp(98, 66, smooth(t / 100)), zoom: lerp(1, 1.14, smooth((t - 40) / 80)) }),
      over: (c, t, pos) => {
        for (let i = 0; i < 3; i++) {
          const [x, y] = pos(72 + i * 16, 50);
          light(c, x, y, 120 + 16 * Math.sin(t / 8 + i * 2), ['#a0ff80', '#ff9850', '#70d0ff'][i]!, 0.75 * smooth((t - 20) / 40));
        }
      },
    }),
  },
  { name: 'partners', start: at(11), frames: BAR_F, grade: { bloom: 0.26 }, make: partnersTake },
  {
    name: 'run', start: at(12), frames: 2 * BAR_F, grade: { glow: '#46380c' },
    make: () => {
      const cam = follow(0, 26, 0.12);
      return world({
        map: 'pfad_1', scale: 6, player: { x: 13, y: 12, facing: 'down' },
        setup: (ow) => {
          ow.npcs = ow.npcs.filter((n) => n.id === 'pfad1_lea');
          const steps = [
            ...dirs('DDDDDDDDDDDDDD').map((dir) => ({ dir, frames: 8, tiles: 1 })),
            { dir: 'down' as Dir, frames: 32, tiles: 2 },
            ...dirs('DDD').map((dir) => ({ dir, frames: 8, tiles: 1 })),
          ];
          void ow.player.followPath(steps);
        },
        step: (t, ow, g) => {
          rustle(ow, t, 8);
          if (t === 114) cue({ sfx: 'ledge' }, 1);
          if (t === 174) g.push(new BattleTransition(g, () => {}));
        },
        cam: (t, ow) => cam(ow, lerp(1, 1.1, smooth((t - 150) / 60))),
        over: (c, t) => { if (t < 170) pollen(c, t); },
      });
    },
  },
  {
    name: 'first-battle', start: at(14), frames: 2 * BAR_F, grade: { bloom: 0.28 },
    make: () => battle({
      bg: 'grass', player: 'zuendli', enemy: 'farnli', level: 9, hud: true, opening: true,
      run: async (s) => {
        await intro(s);
        await sendOut(s, 'player', 0);
        await strike(s, 'player', 'flaemmchen', 38);
        const foe = s.shown('enemy')!;
        await hpChange(s, { t: 'hp', side: 'enemy', from: foe.hp, to: 0, max: foe.maxHp }, true);
        await faint(s, 'enemy');
      },
      
    }),
  },
  {
    name: 'catch', start: at(16), frames: 2 * BAR_F, grade: { bloom: 0.3 },
    make: () => battle({
      bg: 'water', player: 'zuendli', enemy: 'tauchli', level: 12,
      run: async (s) => {
        await s.wait(12);
        await throwCrystal(s, { t: 'throw', itemId: 'crystal', shakes: 3, caught: true });
      },
      cam: (t) => ({ x: 176, y: 46, zoom: lerp(1, 1.5, smooth((t - 40) / 130)) - 0.12 * easeOut((t - 180) / 40) }),
    }),
  },
  {
    name: 'evolution', start: at(18), frames: 3 * BAR_F, grade: { bloom: 0.36 },
    make: () => stage(
      (g) => {
        g.state.party = [createCreature('glutbock', 34, g.rng, { uid: 1 })];
        void runEvolution(g, 0, 'brandhorn');
      },
      (g) => {
        // the morph runs 280 frames; start 240 before the reveal, which then lands on bar 20
        const s = g.stack.find((x) => x.name === 'evolution') as unknown as { phase: string; t: number } | undefined;
        return s?.phase === 'morph' ? s.t >= 40 : 'tap';
      },
      (t) => ({ x: 120, y: 58, zoom: t < 240 ? lerp(1, 1.45, smooth(t / 240)) : lerp(1.45, 1.12, easeOut((t - 240) / 60)) }),
    ),
  },

  // Act 3: the Frostmantel
  {
    name: 'ice-in-the-forest', start: at(21), frames: BAR_F, grade: { bloom: 0.3, vignette: 0.9 },
    make: () => world({
      map: 'fluesterwald', scale: 8, shade: '#5468a8',
      setup: (ow) => { ow.npcs = [...ow.npcs.filter((n) => n.id === 'grunt_grete'), grunt(1, 13, 6, 'right'), grunt(2, 17, 6, 'left')]; },
      step: (t, ow) => { if (t === 75) for (const n of ow.npcs) n.facing = 'down'; },
      cam: (t) => ({ x: 248, y: lerp(128, 98, smooth(t / 120)), zoom: lerp(1, 1.1, t / 120) }),
      over: (c, t, pos) => {
        const [x, y] = pos(248, 100);
        light(c, x, y, 760, '#6fb8ff', 0.34 + 0.05 * Math.sin(t / 14));
        snowfall(c, t);
      },
    }),
  },
  {
    name: 'march', start: at(22), frames: BAR_F, grade: { bloom: 0.3, vignette: 0.95 },
    make: () => world({
      map: 'gipfelpfad', scale: 8, shade: '#5a6eb0',
      setup: (ow) => {
        ow.npcs = Array.from({ length: 10 }, (_, i) => grunt(i, 8 + Math.floor(i / 2) * 2, 36 + (i % 2), 'left'));
        for (const n of ow.npcs) void n.walkPath(dirs('LLLLLLLL'), 20);
      },
      step: (t) => { if (t % 20 === 0) cue({ sfx: 'snow_step' }, 0.8); },
      cam: (t) => ({ x: lerp(200, 140, t / 120), y: 588 }),
      over: (c, t) => bokeh(c, t, { n: 90, color: '#ffffff', size: 26, vx: 13, vy: 6, alpha: 0.8 }),
    }),
  },
  {
    name: 'eisner-at-the-flame', start: at(23), frames: BAR_F, grade: { bloom: 0.36, vignette: 0.95 },
    make: () => world({
      map: 'gipfelhorn', scale: 8, shade: '#4c5ca0',
      step: (t, ow) => {
        const eisner = ow.findNpc('eisner');
        if (t === 90 && eisner) eisner.facing = 'down';
      },
      cam: (t) => ({ x: 168, y: lerp(112, 78, smooth(t / 100)), zoom: lerp(1, 1.3, smooth(t / 120)) }),
      over: (c, t, pos) => {
        flames(c, t, pos, 0.5);
        snowfall(c, t);
      },
    }),
  },
  { name: 'eisner', start: at(24), frames: BEAT * 2, grade: { vignette: 0.8 }, make: () => portrait('boss', 'summit', '#4a5a9c', '#9fd0ff', 1) },
  { name: 'hero', start: at(24, 2), frames: BEAT, grade: { vignette: 0.6 }, make: () => portrait('player', 'summit', '#c07860', '#ffd890', -1) },
  // beat 4 stays black: the breath before the drop

  // Act 4: everything
  clash('fire', at(25), { bg: 'snow', player: 'brandhorn', enemy: 'bernhardin', move: 'hoehenfeuer' }),
  clash('water', at(25, 2), { bg: 'water', player: 'dammbaron', enemy: 'erdwuehler', move: 'hochwasser' }),
  clash('spark', at(26), { bg: 'hall', player: 'voltmarder', enemy: 'seefuerst', move: 'bergewitter' }),
  clash('plant', at(26, 2), { bg: 'forest', player: 'dornachs', enemy: 'moormolch', move: 'waldeszorn' }),
  clash('earth', at(27), { bg: 'cave', player: 'erzborst', enemy: 'bergmaennli', side: 'enemy', move: 'bergsturz' }),
  clash('frost', at(27, 2), { bg: 'summit', player: 'sturmdohle', enemy: 'firngeist', side: 'enemy', move: 'gletscherwut' }),
  clash('spirit', at(28), { bg: 'forest', player: 'fratzgeist', enemy: 'steimandli', move: 'wilde_jagd' }),
  clash('light', at(28, 2), { bg: 'grass', player: 'edelwyss', enemy: 'foehngeier', move: 'gleisslicht' }),

  sprint('sprint-forest', at(29), 'fluesterwald', 11, 20, { glow: '#2e4a18' }),
  sprint('sprint-bridge', at(29, 1), 'pfad_3', 10, 26, { glow: '#46380c' }),
  sprint('sprint-cave', at(29, 2), 'glimmerhoehle_1', 17, 19, { bloom: 0.4 }),
  sprint('sprint-snow', at(29, 3), 'gipfelpfad', 16, 34, { tint: '#dbe6ff' }, snowfall),
  { name: 'jost', start: at(30), frames: BEAT, make: () => portrait('leader_earth', 'cave', '#a08858', '#ffcf80', 1, 'whoosh') },
  { name: 'undine', start: at(30, 1), frames: BEAT, make: () => portrait('leader_water', 'water', '#5a90b8', '#a0f0ff', -1, 'whoosh') },
  { name: 'zita', start: at(30, 2), frames: BEAT, make: () => portrait('leader_spark', 'hall', '#9a8850', '#ffe860', 1, 'whoosh') },
  { name: 'firna', start: at(30, 3), frames: BEAT, make: () => portrait('leader_frost', 'snow', '#7090c8', '#ffffff', -1, 'whoosh') },
  ...STARS.map((id, i): Shot => ({ name: id, start: at(31) + i * 15, frames: 15, grade: { bloom: 0.2 }, make: () => creatureTake(id, i) })),
  { name: 'everyone', start: at(32), frames: BAR_F, grade: { bloom: 0.2, vignette: 0.15 }, make: everyoneTake },
  {
    name: 'summit', start: at(33), frames: BAR_F, grade: { bloom: 0.36, vignette: 0.75 },
    make: () => {
      let guardian: Npc | null = null;
      return world({
        map: 'gipfelhorn', scale: 8, shade: '#a87f9c', player: { x: 10, y: 10, facing: 'up' }, flags: ['boss_done', 'rival4_done'],
        setup: (ow) => {
          guardian = ow.findNpc('lindglut');
          ow.npcs = [];
          void ow.player.walkPath(dirs('UUUU'), 16);
        },
        step: (t, ow) => {
          if (t === 78 && guardian) {
            ow.npcs = [guardian];
            cue({ sfx: 'heal_hp' }, 1);
          }
        },
        cam: (t) => ({ x: 168, y: lerp(142, 80, smooth(t / 100)), zoom: lerp(1, 1.25, smooth((t - 20) / 100)) }),
        over: (c, t, pos) => {
          const power = smooth(t / 90);
          flames(c, t, pos, 0.2 + power * 0.7);
          const [x, y] = pos(168, 68);
          light(c, x, y, 900, '#fff0c0', 0.95 * (1 - clamp(Math.abs(t - 80) / 16)));
          for (let i = 0; i < 40; i++) {
            const age = (t * 1.4 + rand(i) * 80) % 80;
            light(c, x + (rand(i + 5) - 0.5) * 700 + Math.sin(age / 8 + i) * 26, y + 160 - age * 7, 15, '#ffb050', power * (1 - age / 80));
          }
        },
      });
    },
  },
  {
    name: 'face-off', start: at(34), frames: 2 * BEAT, grade: { bloom: 0.36, vignette: 0.6 },
    make: () => battle({
      bg: 'summit', player: 'brandhorn', enemy: 'lindglut', level: 40,
      run: async (s) => {
        cue({ sfx: 'guardian_wakes' }, 0.75);
        await playMoveFx(s, 'enemy', 'halokranz');
      },
      cam: (t) => ({ x: 176, y: 40, zoom: lerp(1, 1.3, smooth(t / 60)) }),
    }),
  },
  { name: 'guardian', start: at(34, 2), frames: 2 * BEAT, grade: { bloom: 0.4 }, make: guardianTake },

  // Act 5: the title
  { name: 'title', start: at(35), frames: TOTAL - at(35), grade: { bloom: 0.2, vignette: 0.35 }, make: titleTake },
];

/** White flashes on the big hits: [frame, strength, length]. */
export const FLASHES: readonly (readonly [number, number, number])[] = [
  [at(9), 0.7, 22], [at(25), 1, 20], [at(31), 0.6, 10], [at(32), 0.5, 10], [at(35), 1, 46],
  ...[25.5, 26, 26.5, 27, 27.5, 28, 28.5].map((bar) => [at(bar), 0.35, 8] as const),
];
/** Dips to black: [from, to, back] – fades out from..to, then back in until `back`. */
export const DIPS: readonly (readonly [number, number, number])[] = [
  [-1, 0, 100], [at(20, 3), at(21) - 1, at(21) + 24], [at(24, 3) - 1, at(24, 3), at(25)], [TOTAL - 70, TOTAL - 6, TOTAL + 1],
];
/** The letterbox opens for the title. */
export const barHeight = (f: number) => Math.round(BAR * (1 - smooth((f - at(35)) / 70)));
