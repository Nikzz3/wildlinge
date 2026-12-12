/** Regenerate the website's key art and field guide from the in-game illustrations. */
import { badgeIcon, creatureSprite, FONT, icon } from '../src/art';
import { hikerFigure } from '../src/art/characters';
import { type Bitmap, blit, createBitmap, flipX, parseColor, scaleNearest, setPixel } from '../src/core/bitmap';
import { SPECIES } from '../src/data';
import { alvenland, onRidge, shorePines } from '../src/scenes/alvenland';
import { hash01 } from '../src/scenes/fx';
import { titleLogo } from '../src/scenes/logo';
import { writePng } from './lib/png';

const asset = (name: string, bitmap: Bitmap) => writePng(`website/assets/${name}.png`, bitmap);

const logo = titleLogo();
const wordmark = createBitmap(logo.w, logo.h);
for (const letter of logo.letters) blit(wordmark, letter.full, letter.x, 0);
asset('wildlinge', wordmark);
const subtitle = [...'Alpenglühen'].map((char) => FONT.glyphs[char]!);
const sub = createBitmap(subtitle.reduce((w, glyph) => w + glyph.w + 2, -2), FONT.height);
let pen = 0;
for (const glyph of subtitle) {
  glyph.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '#') setPixel(sub, pen + x, y, parseColor('#fff2cd'));
  }));
  pen += glyph.w + 2;
}
asset('alpengluehen', sub);

const b = alvenland(640, 320);
blit(b, shorePines(b.w, b.h), 0, 0);
const glints = [createBitmap(b.w, b.h), createBitmap(b.w, b.h)];
for (let i = 0; i < 200; i++) {
  const x = Math.floor(hash01(i) * b.w);
  const y = Math.floor(hash01(i + 432) ** 1.8 * 112);
  const star = parseColor(i % 4 === 0 ? '#ffe8a9' : '#9cb6d3');
  setPixel(b, x, y, star);
  if (i % 17 === 0) for (const d of [-1, 1]) {
    setPixel(b, x + d, y, star);
    setPixel(b, x, y + d, star);
    const flare = glints[i % 2]!;
    setPixel(flare, x + 2 * d, y, parseColor('#ffeec0'));
    setPixel(flare, x, y + 2 * d, parseColor('#ffeec0'));
  }
}

// The reflected light spreads into longer flecks towards the near shore.
glints.forEach((layer, phase) => {
  for (let i = 0; i < 120; i++) {
    const seed = i * 2 + phase;
    const x = Math.floor(hash01(seed) * 450) - 225;
    const depth = Math.floor(hash01(seed + 591) * 48);
    if (Math.abs(x) < 90 + depth * 2.5) continue;
    const width = Math.round(1 + hash01(seed + 172) * (2 + depth / 7));
    for (let j = 0; j < width; j++) setPixel(layer, 320 + x + j, 224 + depth, [255, 210, 154, 230 - Math.abs(x) * 0.7]);
  }
  asset('glints-' + phase, layer);
});

// The low sun catches the upper edges of the ridge and its tall grass.
for (let x = 0; x < b.w; x++) {
  const d = Math.abs(x - b.w / 2);
  const base = 243 + Math.min(46, Math.max(0, d - 70) * 0.4) + Math.sin(x / 12) * 2;
  const top = Math.round(base - hash01(x * 91) * 4 - Math.sin(x / 4) * 2);
  for (let y = top; y < b.h; y++) {
    const depth = y - top;
    const n = hash01(Math.floor(x / 3) + Math.floor(y / 2) * 79);
    const color = depth < 2 ? '#ec9752' : depth < 7 + n * 6 ? '#774557' : depth < 11 + n * 14 ? '#392f4b' : '#07192c';
    setPixel(b, x, y, parseColor(color));
  }
  if (d < 66 || hash01(x) < 0.4) continue;
  const height = 2 + hash01(x * 14) ** 3 * 15;
  for (let j = 0; j < height; j++) {
    const offset = Math.floor(Math.sin(x) * j * 0.5);
    setPixel(b, x + offset, top - j, parseColor(j > height - 2 ? '#ffba5a' : '#3e3042'));
  }
}

onRidge(b, flipX(scaleNearest(creatureSprite('sproessli', 'back'), 0.76)), 259, 249);
onRidge(b, scaleNearest(creatureSprite('zuendli', 'back'), 0.8), 296, 245);
onRidge(b, scaleNearest(hikerFigure('player'), 1.2), 326, 244);
onRidge(b, flipX(scaleNearest(creatureSprite('biberli', 'back'), 0.88)), 363, 247);
asset('alvenland', b);

// Social previews need the lettering baked into the image.
const cx = b.w / 2;
blit(b, scaleNearest(wordmark, 2), cx - wordmark.w, 30);
for (let y = -14; y <= 14; y++) {
  const half = sub.w + 20 - Math.abs(y);
  for (let x = -half; x < half; x++) setPixel(b, cx + x, 108 + y, parseColor('#151b39'));
}
blit(b, scaleNearest(sub, 2), cx - sub.w, 94);
writePng('website/assets/title.png', b, 2);

for (let i = 0; i < 4; i++) asset('badge-' + (i + 1), badgeIcon(i));
asset('crystal', icon('crystal_throw'));
for (const s of SPECIES) {
  const sprite = creatureSprite(s.id, 'front');
  asset('dex/' + String(s.dexNo).padStart(3, '0'), sprite);
  if (['sproessli', 'zuendli', 'biberli', 'lindglut'].includes(s.id)) asset('sprite-' + s.id, sprite);
}
