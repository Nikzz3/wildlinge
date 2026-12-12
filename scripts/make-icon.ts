/** Zündli at sunset. Regenerate the desktop and browser icons with npx tsx scripts/make-icon.ts. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { creatureSprite } from '../src/art';
import { type Bitmap, blit, createBitmap, getPixel, mix, parseColor, scaleNearest, setPixel } from '../src/core/bitmap';
import { alvenland } from '../src/scenes/alvenland';
import { encodePng, writePng } from './lib/png';

const N = 64;
const INSET = 4;
const RADIUS = 13;
const valley = alvenland(240, 160);

function insideRounded(x: number, y: number, inset: number, r: number): boolean {
  const lo = inset;
  const hi = N - 1 - inset;
  if (x < lo || x > hi || y < lo || y > hi) return false;
  const cx = Math.min(Math.max(x, lo + r), hi - r);
  const cy = Math.min(Math.max(y, lo + r), hi - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r + r * 0.6;
}

function drawIcon(closeUp: boolean): Bitmap {
  const b = createBitmap(N, N);
  for (let y = INSET; y < N - INSET; y++) {
    for (let x = INSET; x < N - INSET; x++) {
      const shade = getPixel(valley, Math.round(120 + (x - 32) * 3.45), Math.round((y - 3) * 2.55));
      const glow = 1 - Math.hypot(x - 31, y - 29) / 21;
      setPixel(b, x, y, mix(shade, '#fff0ae', glow));
    }
  }
  for (const [x, y] of [[12, 15], [17, 10], [44, 14], [49, 11], [38, 9], [54, 21]] as const) {
    setPixel(b, x, y, parseColor('#fff5bf'));
    if (x % 2) for (const d of [-1, 1]) {
      setPixel(b, x + d, y, parseColor('#ffcf74'));
      setPixel(b, x, y + d, parseColor('#ffcf74'));
    }
  }
  const sprite = creatureSprite('zuendli', 'front');
  if (closeUp) blit(b, scaleNearest(sprite, 2), -6, -3);
  else blit(b, sprite, 8, 8);
  for (let y = 0; y < N; y++) {
    const gold = parseColor(y < 26 ? '#ffea98' : y < 40 ? '#ffac53' : '#c56a35');
    for (let x = 0; x < N; x++) {
      if (!insideRounded(x, y, INSET, RADIUS)) setPixel(b, x, y, [0, 0, 0, 0]);
      else if (!insideRounded(x, y, INSET + 1, RADIUS - 1)) setPixel(b, x, y, parseColor('#0c1b36'));
      else if (!insideRounded(x, y, INSET + 2, RADIUS - 2)) setPixel(b, x, y, gold);
    }
  }
  return b;
}

const icon = drawIcon(false);
const portrait = drawIcon(true);
const pngAt = (px: number) => px < N ? encodePng(scaleNearest(portrait, px / N)) : encodePng(icon, px / N);
mkdirSync('build', { recursive: true });
writePng('build/icon.png', icon, 1024 / N);
writePng('build/icon-256.png', icon, 256 / N);
writePng('website/assets/icon.png', portrait);

// ICNS stores each resolution in a tagged chunk with a big-endian length, including the header.
function chunk(tag: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(tag);
  header.writeUInt32BE(8 + data.length, 4);
  return Buffer.concat([header, data]);
}
const sizes = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024,
  ic11: 32, ic12: 64, ic13: 256, ic14: 512 };
const chunks = Object.entries(sizes).map(([tag, px]) => chunk(tag, pngAt(px)));
writeFileSync('build/icon.icns', chunk('icns', Buffer.concat(chunks)));

// Windows .ico: PNG-compressed entries.
const images = [16, 32, 48, 64, 128, 256].map((px) => ({ px, data: pngAt(px) }));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ px, data }, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(px % 256, e); // 0 means 256
  header.writeUInt8(px % 256, e + 1);
  header.writeUInt16LE(1, e + 4); // planes
  header.writeUInt16LE(32, e + 6); // bits per pixel
  header.writeUInt32LE(data.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += data.length;
});
writeFileSync('build/icon.ico', Buffer.concat([header, ...images.map((i) => i.data)]));
console.log('wrote build/icon.png (1024 px), build/icon-256.png, build/icon.icns and build/icon.ico');
