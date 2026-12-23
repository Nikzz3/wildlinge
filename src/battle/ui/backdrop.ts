/** Original alpine battle stages. Each scene is painted once at game resolution. */
import { type Bitmap, getPixel, mix } from '../../core/bitmap';
import type { Gfx, Side, Stage, Surface, SurfaceKind } from '../../core/contracts';
import type { BattleBg } from '../../core/types';
import { BATTLE_MOOD } from '../../render/moods';
import { FIELD_H, PLATFORM } from './layout';
import { Painter } from './paint';

const W = 240;
const SUN_X = 133;

/** Jagged, fluted faces. Ridge folds fan out from each peak into the valley haze. */
function mountains(p: Painter, sunset: boolean, snowy: boolean): void {
  const { rng } = p;
  p.gradient(0, 24, sunset ? '#373065' : '#318ac6', sunset ? '#f47b74' : '#9de1ef');
  p.gradient(24, 58, sunset ? '#f47b74' : '#9de1ef', sunset ? '#ffdf88' : '#fff1c8');
  p.glow(SUN_X, 19, 49, '#ffdf92', 0.96);
  p.oval(SUN_X, 19, 8, 8, '#ffffdf');
  for (let i = 0; i < 13; i++) {
    const x = rng.int(0, W);
    const y = Math.abs(x - SUN_X) < 32 ? rng.int(0, 5) : rng.int(4, 30);
    const color = sunset ? '#ffb27d' : '#fffce0';
    for (let j = 0; j < 8; j++) {
      const r = rng.int(1, 5);
      p.oval(x + rng.int(-12, 12), y, r * 2, r, color);
    }
    const shade = sunset ? '#dc7177' : '#d0ecec';
    p.oval(x - 6, y + 1, 15, 2, shade);
    p.oval(x + 5, y + 2, 11, 2, shade);
    p.rect(x - 19, y + 3, 37, 1, color);
    p.rect(x - 24, y + 1, 12, 1, color);
  }
  const haze = sunset ? '#ffab83' : '#b2dae8';
  for (let x = 0; x < W; x++) {
    const y = 32 + Math.sin(x / 13) * 5 + Math.sin(x / 5) * 3 + rng.int(-1, 1);
    p.rect(x, y, 1, 58 - y, sunset ? '#b26980' : '#97c1dc');
  }
  const rock = sunset ? ['#bd5d62', '#633463', '#402959'] : ['#92aab9', '#507da4', '#395882'];
  const snow = sunset ? ['#ffe4a2', '#f79178', '#95547b'] : ['#fffcde', '#bde1f7', '#93b9e0'];
  for (const [cx, top, width] of [[8, 12, 64], [55, 25, 45], [98, 28, 36], [159, 23, 43], [229, 6, 60], [190, 22, 49], [69, 10, 53]] as const) {
    const height = 57 - top;
    for (let d = 0; d < height; d++) {
      const radius = width * d / height;
      const left = cx - Math.round(radius + Math.sin(d / 3) * 2 + rng.next());
      const right = cx + Math.round(radius * 0.86 + Math.sin(d / 4) * 2 + rng.next());
      for (let x = left; x <= right; x++) {
        const s = (x - cx + 1.3 * Math.sin(d / 4) + rng.next()) / (radius + 1);
        const fold = Math.sin(s * 14 + cx) + Math.sin(s * 29 + d / 5) * 0.55;
        const slope = s + fold * 0.26;
        const tone = slope < -0.22 ? 0 : fold < 0 ? 1 : 2;
        const ice = d < height * (snowy ? 0.5 : 0.26) - 6 * fold + rng.int(-2, 2);
        p.px(x, top + d, mix((ice ? snow : rock)[tone]!, haze, 0.8 * (d / height) ** 2));
      }
    }
  }
  p.glow(SUN_X, 19, 33, '#fff3bc', 0.5);
}

function fir(p: Painter, x: number, base: number, h: number, shade: string, light: string): void {
  p.rect(x, base - h, 1, h, shade);
  for (let i = 2; i < h; i++) {
    const r = Math.floor(i * 0.27 * (i % 4 === 0 ? 0.55 : 1));
    const y = base - h + i;
    p.rect(x - r, y, 2 * r + 1, 1, shade);
    if (i % 4 !== 3) p.rect(x - r, y, Math.ceil(r / 2), 1, light);
  }
}

function treeline(p: Painter, snow: boolean): void {
  for (let x = 0; x < W; x++) {
    const top = 39 + Math.sin(x / 23) * 4 + Math.sin(x / 11) + p.rng.int(-1, 1);
    p.rect(x, top, 1, 55 - top, snow ? '#7196be' : '#4c9393');
    const near = 44 - Math.cos(x / 30) * 4;
    p.rect(x, near, 1, 55 - near, snow ? '#45648e' : '#2f7069');
    if (p.rng.chance(0.6)) fir(p, x, 48, Math.round(51 - near) + p.rng.int(0, 4), snow ? '#45648e' : '#2e716b', snow ? '#d0ebfa' : '#72ab83');
  }
  for (const x of [32, 204, 17, 220, 12, 231, 4, 238]) {
    fir(p, x, 52, Math.round(35 - Math.min(x, W - x) * 0.7), snow ? '#284268' : '#16505b', snow ? '#d0ebfa' : '#639977');
  }
}

/** Layered reflections, broken horizontally by ripples which widen towards shore. */
function lake(p: Painter): void {
  const { rng } = p;
  for (let y = 49; y < FIELD_H; y++) {
    const dy = y - 49;
    const tilt = Math.round(Math.sin(y * 2.5) * (1 + dy / 7));
    const water = mix('#67e1ce', '#0c6383', dy / 60);
    for (let x = 0; x < W; x++) {
      const rx = Math.max(0, Math.min(239, x + tilt + rng.int(-1, 1)));
      const reflected = getPixel(p.bitmap, rx, Math.max(0, 48 - dy));
      const shimmer = Math.abs(x - SUN_X - tilt) < 12 + dy * 0.25;
      const c = mix(reflected, water, 0.42 + dy / 90);
      p.px(x, y, shimmer ? mix(c, '#fff5b5', 0.25) : c);
    }
    for (let i = 0; i < 5; i++) p.rect(rng.int(0, W), y, rng.int(2, 4 + Math.floor(dy / 6)), 1, rng.pick(['#3abdbb', '#7ce3d1', '#268ba1']));
    p.rect(SUN_X + rng.int(-15, 18) + tilt, y, rng.int(2, 11), 1, rng.pick(['#fff8df', '#aceee2', '#f5e5ad']));
  }
  for (let i = 0; i < 15; i++) {
    const x = rng.int(-5, 26);
    const y = rng.int(68, 104);
    p.oval(x, y + 1, 7, 2, '#104c63');
    p.oval(x, y, 7, 2, '#499575');
    p.rect(x - 5, y - 1, 8, 1, '#9cd971');
    if (i % 4 === 0) {
      p.rect(x - 2, y - 3, 5, 2, '#ff9fb1');
      p.rect(x - 1, y - 4, 3, 2, '#ffebce');
    }
  }
  for (let i = 0; i < 20; i++) {
    const x = rng.int(0, 18);
    const y = rng.int(75, 110);
    p.line(x, 111, x + rng.int(-7, 7), y, rng.pick(['#11445a', '#206c5a', '#b1cd62']));
  }
}

function tuft(p: Painter, x: number, y: number, h: number, shade: string, light: string, flower = false): void {
  p.line(x, y, x - h, y - h + 1, shade);
  p.line(x, y, x + 1, y - h, light);
  p.line(x, y, x + h, y - h + 1, shade);
  if (flower) {
    p.rect(x, y - h - 1, 3, 2, p.rng.pick(['#fff6d2', '#ff8d62', '#ffd466']));
    p.px(x + 1, y - h - 2, '#fff9c6');
    p.px(x + 1, y - h, '#ffb542');
  }
}

/** A series of terraces, broken into little clusters of wildflowers. */
function meadow(p: Painter, forest: boolean): void {
  const { rng } = p;
  const grass = forest ? ['#82ba72', '#378573', '#29645a', '#1f5651', '#173c47'] : ['#bfd871', '#8fc35f', '#65ac64', '#4a9664', '#367c63'];
  for (let i = 0; i < grass.length; i++) {
    for (let x = 0; x < W; x++) {
      const y = 51 + 12 * i + Math.sin(x / 32 + i * 5) * (3 + i) + Math.sin(x / 11) + rng.int(-1, 1);
      p.rect(x, y, 1, FIELD_H - y, grass[i]!);
    }
  }
  for (let i = 0; i < 100; i++) {
    const x = rng.int(0, W);
    const y = rng.int(55, 110);
    const c = rng.pick(forest ? ['#1c4d4a', '#4c9561', '#84b756'] : ['#5aa756', '#aacc54', '#cbda72']);
    for (let j = 0; j < 9; j++) p.rect(x + rng.int(-9, 9), y + rng.int(-2, 2), rng.int(1, 6), 1, c);
  }
  for (let i = 0; i < 180; i++) {
    const x = rng.int(0, W);
    const y = rng.int(54, 110);
    const near = y > 75;
    tuft(p, x, y, near ? 3 : 2, near ? '#28685a' : '#4a9858', '#d3e578', rng.chance(0.12));
  }
  for (let i = 0; i < 60; i++) {
    const x = rng.int(0, 48);
    tuft(p, x, rng.int(90, 104) + x / 3, rng.int(4, 10), '#154e4c', '#7dba58', i % 6 === 0);
  }
}

function glacier(p: Painter, sunset: boolean): void {
  const { rng } = p;
  const colors = sunset
    ? ['#613764', '#f58c7d', '#b6657e', '#77487d', '#40295e']
    : ['#a5cbee', '#fff9de', '#c3e6f9', '#99c8ec', '#5c94cb'];
  for (let i = 0; i < colors.length; i++) {
    for (let x = 0; x < W; x++) {
      const y = 47 + 12 * i + Math.sin(x / 33 + 2 * i) * 6 + Math.sin(x / 11);
      p.rect(x, y, 1, FIELD_H - y, colors[i]!);
      if (i > 0) p.px(x, y, sunset ? '#ffa183' : '#e2f8ff');
    }
  }
  for (let i = 0; i < 100; i++) {
    const x = rng.int(0, W);
    const y = rng.int(54, FIELD_H);
    p.rect(x, y, rng.int(1, 7), 1, colors[rng.int(1, 3)]!);
    if (i % 8 === 0) p.px(x + 2, y - 2, '#ffffff');
  }
  for (let i = 0; i < 17; i++) {
    const x = rng.int(-12, 26);
    const y = rng.int(78, 116);
    const r = rng.int(4, 15);
    p.oval(x, y, r, 5, sunset ? '#321d44' : '#2c4d80');
    p.oval(x - 2, y - 3, r - 1, 3, colors[2]!);
    p.rect(x - r, y - 4, r, 2, colors[1]!);
  }
}

function outdoors(p: Painter, bg: BattleBg): void {
  const sunset = bg === 'summit';
  mountains(p, sunset, bg === 'snow' || sunset);
  if (!sunset) treeline(p, bg === 'snow');
  if (bg === 'grass') meadow(p, false);
  else if (bg === 'water') lake(p);
  else glacier(p, sunset);
}

/** Dappled daylight through the high windows and forest canopy. */
function sunbeams(p: Painter, intensity: number): void {
  for (let y = 0; y < FIELD_H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x + 0.51 * y;
      const ray = (u + 17) % 62;
      const alpha = ray < 13 ? 0.23 : ray > 16 && ray < 19 ? 0.14 : 0;
      if (alpha) p.px(x, y, mix(getPixel(p.bitmap, x, y), '#fff4b4', alpha * intensity * (1 - y / 124)));
    }
  }
}

function forest(p: Painter): void {
  const { rng } = p;
  p.gradient(0, 60, '#34877b', '#c9e59d');
  for (let x = 0; x < W; x += rng.int(3, 10)) fir(p, x, 52, rng.int(18, 58), '#488970', '#8fc784');
  meadow(p, true);
  for (const [x, y, w] of [[6, 75, 19], [48, 56, 12], [65, 53, 6], [122, 52, 8], [213, 54, 8], [233, 69, 17]] as const) {
    p.oval(x, y, w * 2, 4, '#244d45');
    for (let j = 0; j < 16; j++) {
      const dx = x + rng.int(-w, w);
      p.line(x, y - 12, dx + (dx - x), y, '#254240');
    }
    for (let i = -w; i < w; i++) {
      const bark = i < -w * 0.5 ? ['#77945b', '#5e7950'] : i < 0 ? ['#4c5842', '#3f5744'] : ['#243e3a', '#2c473e'];
      p.rect(x + i, 0, 1, y - rng.int(0, 4), rng.pick(bark));
    }
    for (let i = 0; i < 44; i++) {
      const cx = x + rng.int(-w * 2, w * 2);
      const cy = rng.int(-4, 17);
      const r = rng.int(3, 9);
      p.oval(cx, cy, r, 5, rng.pick(['#183f40', '#236555', '#38815d']));
      p.rect(cx - r, cy - 1, 3, 1, '#8bb656');
      p.px(cx - r - 1, cy, '#beda71');
    }
    for (let i = 0; i < 22; i++) tuft(p, x + rng.int(-w * 2, w * 2), y + rng.int(-2, 5), rng.int(2, 6), '#214d42', '#9fcd61', i % 11 === 0);
  }
  sunbeams(p, 1.2);
  p.glow(155, 7, 65, '#faffb4', 0.72);
}

function crystal(p: Painter, x: number, y: number, h: number, lean: number): void {
  const w = Math.ceil(h / 5);
  const cyan = lean < 2;
  for (let i = 0; i < h; i++) {
    const r = Math.min(w, (h - i) / 2);
    const u = x + lean * i / h;
    const t = (i / h) ** 2;
    p.rect(u - r, y - i, r, 1, mix(cyan ? '#0c669b' : '#6545be', '#84ffff', t));
    p.rect(u, y - i, r, 1, mix('#2c2776', cyan ? '#33afde' : '#df7ff7', t));
    p.px(u - r, y - i, '#57dedc');
    if (i > h - 2 * w) p.px(u, y - i, '#e4ffff');
  }
  p.glow(x + lean, y - h, 12, '#7edff8', 0.48);
}

function cave(p: Painter): void {
  const { rng } = p;
  p.gradient(0, 52, '#10112b', '#5476b4');
  p.gradient(52, FIELD_H, '#465f94', '#181632');
  for (let x = 0; x < W; x++) {
    const h = Math.round(14 + 6 * Math.sin(x / 19) + Math.sin(x / 6) * 4 + rng.int(-2, 2));
    p.rect(x, 0, 1, h, '#1a1837');
    if (x % 6 === 0) {
      const height = rng.int(8, 27);
      for (let j = 0; j < height; j++) {
        const radius = Math.floor(j * 0.24);
        p.rect(x - radius, 53 - height + j, radius * 2 + 1, 1, '#33316b');
        p.px(x - radius, 53 - height + j, '#4b549c');
      }
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = rng.int(0, W);
    const y = rng.int(56, FIELD_H);
    p.rect(x, y, rng.int(1, 13), 1, rng.pick(['#214270', '#577bb0', '#235787', '#342955']));
  }
  for (const [x, y, h] of [[81, 54, 21], [137, 57, 35], [223, 61, 44], [25, 65, 40], [9, 108, 32], [116, 94, 14]] as const) {
    p.oval(x, y + 1, h, 4, '#1c193e');
    p.oval(x, y + 5, Math.floor(h / 2), 1, '#497eb6');
    for (const lean of [-9, 3, 7, -1]) crystal(p, x + lean, y, Math.round(h * (1 - Math.abs(lean) / 15)), lean);
    for (let i = 0; i < 5; i++) p.rect(x + rng.int(-15, 10), y + rng.int(4, 17), rng.int(1, 9), 1, '#43bacd');
  }
}

function chamber(p: Painter, hall: boolean): void {
  const { rng } = p;
  const wall = hall ? '#253760' : '#673d3b';
  const trim = hall ? '#98aabb' : '#e39959';
  const floor = hall ? '#3a5879' : '#a76143';
  mountains(p, hall, false);
  for (let x = -14; x < W; x += 62) {
    p.rect(x, 0, 16, 49, wall);
    p.rect(x + 2, 0, 10, 49, hall ? '#45608a' : '#935344');
    p.rect(x + 3, 0, 2, 49, trim);
    p.rect(x - 2, 38, 20, 10, wall);
    p.rect(x - 2, 38, 20, 2, trim);
    p.rect(x - 2, 0, 20, 6, wall);
    p.rect(x + 37, 0, 3, 48, wall);
    p.rect(x + 16, 13, 46, 2, wall);
    if (hall) {
      for (let i = 0; i < 15; i++) {
        const h = 25 + Math.min(i, 14 - i);
        p.rect(x + i, 0, 1, h, i < 2 || i > 12 ? '#e9a74b' : '#a53147');
        p.px(x + i, h - 3, '#ffbd56');
      }
      for (let i = 0; i < 9; i++) p.rect(x + 7 - Math.min(i, 8 - i), 10 + i, 1 + 2 * Math.min(i, 8 - i), 1, '#ffdc75');
    } else {
      p.line(x + 16, 5, x + 27, 15, wall);
      p.line(x + 61, 5, x + 50, 15, wall);
      p.rect(x + 27, 0, 1, 43, '#ad7149');
      p.rect(x + 49, 0, 1, 43, '#ad7149');
      p.rect(x + 16, 26, 46, 1, '#ad7149');
    }
  }
  p.rect(0, 41, W, 8, wall);
  p.rect(0, 42, W, 2, trim);
  p.rect(0, 47, W, 1, '#201d32');
  p.gradient(49, FIELD_H, mix(floor, '#ffdf92', 0.32), floor);
  for (let y = 49; y < FIELD_H;) {
    const h = Math.round((y - 24) / 6);
    p.rect(0, y, W, 1, wall);
    p.rect(0, y + 1, W, 1, mix(trim, floor, 0.55));
    for (let j = -8; j <= 8; j++) {
      const slope = (j + (y % 2) * 0.5) * (hall ? 0.48 : 0.79);
      p.line(120 + slope * (y - 24), y, 120 + slope * (y + h - 24), y + h, wall);
    }
    for (let i = 0; i < 24; i++) p.rect(rng.int(0, W), y + rng.int(2, h - 1), rng.int(2, 10), 1, mix(floor, trim, rng.next() * 0.4));
    y += h;
  }
  sunbeams(p, 0.88);
  p.glow(140, 26, 52, '#ffdf95', 0.53);
}

const backdrops = new Map<BattleBg, Bitmap>();
const platforms = new Map<string, Bitmap>();

export function backdrop(bg: BattleBg): Bitmap {
  const cached = backdrops.get(bg);
  if (cached) return cached;
  const p = new Painter(W, FIELD_H, bg.length * 7919 + bg.charCodeAt(0));
  if (bg === 'forest') forest(p);
  else if (bg === 'cave') cave(p);
  else if (bg === 'indoor' || bg === 'hall') chamber(p, bg === 'hall');
  else outdoors(p, bg);
  backdrops.set(bg, p.bitmap);
  return p.bitmap;
}

const GROUND: Record<BattleBg, readonly [string, string, string, string]> = {
  grass: ['#eff38d', '#acdc61', '#548f46', '#286247'],
  forest: ['#d1ec77', '#86bd54', '#36764a', '#153e40'],
  water: ['#e7fcf5', '#a9e7db', '#469fb0', '#134275'],
  cave: ['#83f3ff', '#678bd4', '#4d4d9a', '#19163d'],
  indoor: ['#ffcf65', '#c2463d', '#872136', '#531e2f'],
  hall: ['#ffe896', '#5796ab', '#315581', '#13254b'],
  snow: ['#ffffff', '#eafaff', '#80bfe7', '#466593'],
  summit: ['#ffe2b7', '#ffad91', '#b86879', '#482656'],
};

/** Foreshortened patches of turf, glacier ice, stone and inlaid floors. */
export function platform(bg: BattleBg, side: Side): Bitmap {
  const key = bg + side;
  const cached = platforms.get(key);
  if (cached) return cached;
  const { rx, ry } = PLATFORM[side];
  const [light, mid, shade, rim] = GROUND[bg];
  const p = new Painter(rx * 2 + 1, ry * 2 + 5, rx * 31 + bg.length);
  const { rng } = p;
  const indoor = bg === 'indoor' || bg === 'hall';
  const grass = bg === 'grass' || bg === 'forest';
  for (let x = -rx; x <= rx; x++) {
    const r = Math.round(ry * Math.sqrt(1 - (x / rx) ** 2));
    const edge = indoor ? r : r + Math.round(0.6 * Math.sin(x / 2) + rng.next() * 0.6);
    p.rect(rx + x, ry - r, 1, r + edge + 4, rim);
    p.rect(rx + x, ry - r, 1, r + edge + 2, shade);
    for (let y = -r; y <= edge; y++) {
      const d = (x / rx) ** 2 + (y / ry) ** 2;
      const ring = indoor && (d > 0.88 || (d < 0.73 && d > 0.64));
      const color = ring ? light : d > 0.76 && y >= 0 ? shade : mid;
      p.px(rx + x, ry + y, color);
    }
    if (!indoor) {
      p.rect(rx + x, ry - r, 1, rng.int(1, 3), light);
      if (x % 5 === 0) p.rect(rx + x, ry + edge + 1, 1, 2, rim);
    }
    if (bg === 'water') p.px(rx + x, ry + edge + 3, '#a1edde');
  }
  if (!indoor) {
    for (let i = 0; i < 48; i++) {
      const x = rng.int(-rx + 5, rx - 5);
      const r = Math.floor(ry * 0.7 * Math.sqrt(1 - (x / rx) ** 2));
      const y = rng.int(-r, r);
      p.rect(rx + x, ry + y, rng.int(1, 4), 1, rng.pick([light, mid, shade]));
      if (grass && Math.abs(x) > 21) tuft(p, rx + x, ry + y, 3, shade, light, i % 4 === 0);
    }
  }
  platforms.set(key, p.bitmap);
  return p.bitmap;
}

export function platformPos(side: Side): { x: number; y: number } {
  const p = PLATFORM[side];
  return { x: p.cx - p.rx, y: p.cy - p.ry };
}

/** First row of the ground; everything above is distance. */
const HORIZON = 49;
const GROUND_KIND: Record<BattleBg, SurfaceKind> = {
  grass: 'ground', forest: 'ground', water: 'water', cave: 'floor', indoor: 'floor', hall: 'floor', snow: 'snow', summit: 'snow',
};
/** Big crystals painted into the cave: x, foot, height. */
const CAVE_CRYSTALS = [[81, 54, 21], [137, 57, 35], [223, 61, 44], [25, 65, 40], [9, 108, 32], [116, 94, 14]] as const;

export function battleStage(bg: BattleBg, frame: number): Stage {
  const indoor = bg === 'indoor' || bg === 'hall';
  const sky = bg !== 'cave' && bg !== 'forest' && !indoor;
  return { mood: BATTLE_MOOD[bg], camX: 0, camY: 0, clock: frame, horizon: HORIZON, windows: indoor ? [] : undefined, glare: sky ? { x: SUN_X, y: 19 } : bg === 'forest' ? { x: 155, y: 0 } : undefined };
}

/** The painted stage: the distance as it is, the ground as a surface that takes shadows, light and reflections. */
export function drawBackdrop(gfx: Gfx, bg: BattleBg, frame: number): void {
  const b = backdrop(bg);
  gfx.surface({ kind: 'painted' }, () => gfx.drawBitmap(b, 0, 0, { src: { x: 0, y: 0, w: W, h: HORIZON } }));
  gfx.surface({ kind: GROUND_KIND[bg] }, () => gfx.drawBitmap(b, 0, HORIZON, { src: { x: 0, y: HORIZON, w: W, h: FIELD_H - HORIZON } }));
  if (bg !== 'cave') return;
  CAVE_CRYSTALS.forEach(([x, y, h], i) => {
    gfx.light({ x, y: y + 4, z: h * 0.6, radius: 30 + h, color: i % 2 ? '#8a70ff' : '#40d0ff', power: 0.75 + 0.12 * Math.sin(frame / 40 + i * 2) });
  });
}

export function drawPlatform(gfx: Gfx, bg: BattleBg, side: Side, dx: number): void {
  const at = platformPos(side);
  const kind = bg === 'water' ? 'ground' : GROUND_KIND[bg];
  gfx.surface({ kind }, () => gfx.drawBitmap(platform(bg, side), at.x + dx, at.y));
}

const FLECK: Surface = { kind: 'glow', glow: 1.2 };
const FLAKE: Surface = { kind: 'glow', glow: 0 };

/** Dust through the windows, lit pollen and snow. All movement is independent of gameplay RNG. */
export function drawAtmosphere(gfx: Gfx, bg: BattleBg, frame: number): void {
  const snow = bg === 'snow' || bg === 'summit';
  gfx.surface(snow ? FLAKE : FLECK, () => drawFlecks(gfx, bg, frame, snow));
}

function drawFlecks(gfx: Gfx, bg: BattleBg, frame: number, snow: boolean): void {
  const lake = bg === 'water';
  const color = bg === 'cave' ? '#7be9ff' : snow ? '#ecffff' : '#fff8a9';
  if (lake && !gfx.lit) {
    // Shear every other band of the reflection. Keep the reeds on the near bank rooted.
    const water = backdrop(bg);
    for (let y = 50; y < FIELD_H; y += 3) {
      const drift = Math.sin(frame / 22 + y * 0.72) * (y - 36) / 15;
      gfx.drawBitmap(water, 41 + drift, y, { src: { x: 41, y, w: 193, h: 2 } });
    }
  }
  for (let i = 0; i < (snow ? 44 : 18); i++) {
    const phase = frame / (22 + i % 6) + i * 19;
    const glint = Math.sin(phase);
    const speed = 0.1 + (i % 5) * 0.06;
    if (lake) {
      const x = (i * 113) % W + Math.sin(phase * 0.4) * 4;
      const y = 50 + i * 17 % 60;
      if (glint > 0.35) gfx.fillRect(x, y, 2 + glint * 5, 1, '#fffce7');
      if (glint > 0.93) gfx.fillRect(x + 2, y - 1, 1, 3, '#fffce7');
    } else {
      const x = (i * 103 + frame * speed) % W + Math.sin(phase) * 2;
      const y = (i * 53 + frame * speed * (snow ? 1 : 0.48)) % FIELD_H;
      if (snow || glint > -0.15) gfx.fillRect(x, y, snow && i % 4 === 0 ? 2 : 1, 1, color);
      if (!snow && glint > 0.9) {
        gfx.fillRect(x - 1, y, 3, 1, color + '99');
        gfx.fillRect(x, y - 1, 1, 3, color + '99');
      }
    }
  }
}
