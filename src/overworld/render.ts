/** Draws the overworld: tiles (autotiled, animated), buildings, y-sorted characters/items, emotes, area banner. */
import { buildingBitmap, charFrame, icon, TILE_ANIM_TICKS, tileFrames, tileOverlay } from '../art';
import { canopy } from '../art/canopy';
import { hash, WOOD } from '../art/world-palette';
import { type Bitmap, bitmapFromRows } from '../core/bitmap';
import type { Gfx, Surface } from '../core/contracts';
import { type MoodId, MOODS, moodOf } from '../render/moods';
import { TILE_META, type TileId } from '../core/tiles-meta';
import { type Actor, TILE } from './actor';
import { drawAtmosphere, drawCrystalLight, drawWindowLight } from './atmosphere';
import { tileSurface } from './surfaces';
import type { MapModel } from './map-model';
import type { OverworldScene } from './scene';

/** Screen pixel of the player's tile (camera anchor). */
export const PLAYER_SCREEN_X = 112;
export const PLAYER_SCREEN_Y = 72;
/** Characters are drawn 4px above their tile so they appear to stand in it. */
const SPRITE_DY = -4;
const COLS = 16;
const ROWS = 11;
/** Area banner lifetime incl. slide in/out. */
export const BANNER_FRAMES = 120;

/** Area-name popup; `start` is the g.frame it appeared on. */
export interface Banner {
  text: string;
  start: number;
}
const BANNER_SLIDE = 12;
/** Smoke and the like: shown as painted. */
const AIR: Surface = { kind: 'glow', glow: 0 };

function animFrame(frames: readonly Bitmap[], clock: number, id: TileId, seed: number): Bitmap {
  const ticks = id === 'water' || id === 'flame' ? 9 : TILE_ANIM_TICKS;
  const phase = id === 'flowers' || id === 'flame' ? seed : 0;
  return frames[Math.floor((clock + phase) / ticks) % frames.length]!;
}

export function drawOverworld(gfx: Gfx, ow: OverworldScene, clock: number): void {
  if (ow.curtain) {
    gfx.clear('#000000');
    return;
  }
  const indoor = ow.map.kind === 'indoor';
  const camX = indoor && ow.model.w * TILE < gfx.width ? (ow.model.w * TILE - gfx.width) / 2 : ow.player.pixelX() - PLAYER_SCREEN_X;
  // Keep the roof in view in small rooms until the player would pass under the dialogue box.
  const camY = indoor
    ? Math.max(ow.player.pixelY() - (ow.model.h > 10 ? PLAYER_SCREEN_Y : 92), Math.min(-8, (ow.model.h * TILE - gfx.height) / 2))
    : ow.player.pixelY() - PLAYER_SCREEN_Y;
  const mood = moodOf({ id: ow.map.id, kind: ow.map.kind, base: ow.model.base });
  const windows = indoor ? windowsOf(ow.model).map((w) => ({ x: w.x - camX, y: w.y - camY })) : undefined;
  gfx.world({ mood, camX, camY, clock, windows }, () => {
    drawTiles(gfx, ow.model, camX, camY, clock);
    drawBuildings(gfx, ow.model, camX, camY, clock, mood);
    drawCharacters(gfx, ow, camX, camY, clock);
    if (!gfx.lit) drawEmotes(gfx, ow, camX, camY);
    drawAtmosphere(gfx, ow.model, camX, camY, clock);
  });
  // speech signs above heads stay clear of light and haze
  if (gfx.lit) drawEmotes(gfx, ow, camX, camY);
  drawBanner(gfx, ow.banner, clock);
}

/** Panes in the back wall, in map pixels: the middle of each window and the foot of its wall. */
function windowsOf(model: MapModel): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < model.h; y++) for (let x = 0; x < model.w; x++) if (model.tile(x, y) === 'wall_window') out.push({ x: x * TILE + 8, y: (y + 1) * TILE });
  return out;
}

/** One cell for the lit renderer: ground first, then whatever stands on it with its own surface and shadow. */
function drawCell(gfx: Gfx, model: MapModel, tx: number, ty: number, x: number, y: number, clock: number, seed: number): void {
  const id = model.tile(tx, ty) ?? model.border;
  const { ground, top } = model.layers(tx, ty);
  if (ground) gfx.surface(tileSurface(ground.id, y + TILE), () => gfx.drawBitmap(ground.bitmap, x, y));
  const foot = (model.footOf(tx, ty) + 1) * TILE - ty * TILE + y;
  gfx.surface(tileSurface(id, foot, model.def.kind === 'cave'), () => gfx.drawBitmap(animFrame(top, clock, id, seed), x, y));
  if (id === 'water' && model.tile(tx, ty - 1) === 'bridge') {
    // a bridge is flat for the light; its shade on the water stays painted
    gfx.fillRect(x, y, TILE, 5, '#0a2c5070');
    gfx.fillRect(x, y, TILE, 2, '#08203c70');
  }
}

function drawTiles(gfx: Gfx, model: MapModel, camX: number, camY: number, clock: number): void {
  const x0 = Math.floor(camX / TILE);
  const y0 = Math.floor(camY / TILE);
  const trees: { image: Bitmap; x: number; y: number }[] = [];
  const lights: { id: TileId; x: number; y: number; seed: number }[] = [];
  // Extra margin for overhanging branches and cast shadows.
  for (let ty = y0 - 1; ty < y0 + ROWS + 2; ty++)
    for (let tx = x0 - 1; tx < x0 + COLS + 1; tx++) {
      const id = model.tile(tx, ty) ?? model.border;
      const x = tx * TILE - camX;
      const y = ty * TILE - camY;
      const seed = Math.floor(hash(tx, ty, 1) * 16);
      if (id === 'tree') {
        const winter = model.base === 'snow' || (model.id === 'pfad_4' && ty < 16);
        const short = (model.tile(tx, ty - 1) ?? model.border) !== 'tree';
        const image = canopy(seed, winter, short);
        const jitter = Math.floor(hash(tx, ty, 5) * 5) - 2;
        const ground = (model.tile(tx, ty + 1) ?? model.border) !== 'tree';
        const floor = winter ? '#26415d' : '#1b4942';
        const beside = gfx.lit && [[0, 1], [1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => (model.tile(tx + dx!, ty + dy!) ?? model.border) !== 'tree');
        if (beside) {
          // the edge of a wood stands on open ground; the light darkens it by itself
          gfx.drawBitmap(tileFrames(winter ? 'snow' : 'grass', 0, seed)[0]!, x, y);
        } else gfx.fillRect(x, y, TILE, TILE, floor);
        if (ground && !gfx.lit) {
          gfx.fillRect(x, y + 11, TILE, 5, winter ? '#91afd2' : '#4d9049');
          gfx.fillRect(x, y + 14, TILE, 2, winter ? '#cce3fa' : '#68a14c');
        }
        const base = ground ? 16 : 14 + Math.floor(hash(tx, ty, 6) * 5);
        trees.push({ image, x: x - 5 + jitter, y: y + base - image.h });
      } else if (gfx.lit) {
        // also just outside the screen: shadows and lamplight reach in
        drawCell(gfx, model, tx, ty, x, y, clock, seed);
      } else if (x > -TILE && x < gfx.width && y > -TILE && y < gfx.height) {
        gfx.drawBitmap(animFrame(model.frames(tx, ty), clock, id, seed), x, y);
      }
      if (id === 'wall_window' || id === 'flame' || (id === 'ice_rock' && model.def.kind === 'cave'))
        lights.push({ id, x, y, seed });
    }

  if (!gfx.lit) drawTileShadows(gfx, model, x0, y0, camX, camY);
  if (!gfx.lit) for (const t of trees) gfx.drawBitmap(t.image, t.x + 7, t.y + 10, { tint: '#0d2a43', alpha: 0.35 });
  for (const t of trees) gfx.surface({ kind: 'foliage', stand: t.y + t.image.h, cast: 'sheet' }, () => gfx.drawBitmap(t.image, t.x, t.y));
  if (model.def.kind === 'indoor') gfx.surface({ kind: 'object' }, () => drawCutaway(gfx, model, camX, camY));
  for (const light of lights) {
    const { id, x, y, seed } = light;
    if (id === 'wall_window') drawWindowLight(gfx, x, y);
    else drawCrystalLight(gfx, x, y, clock + seed * 12, id === 'flame');
  }
}

/** Painted shadows of the flat renderer. */
function drawTileShadows(gfx: Gfx, model: MapModel, x0: number, y0: number, camX: number, camY: number): void {
  for (let ty = y0 - 1; ty < y0 + ROWS; ty++)
    for (let tx = x0 - 1; tx < x0 + COLS; tx++) {
      const id = model.tile(tx, ty);
      if (!id || id === 'void') continue;
      const x = tx * TILE - camX;
      const y = ty * TILE - camY;
      const below = model.tile(tx, ty + 1);
      if (below && !TILE_META[below].solid) {
        if (id === 'cliff' || id === 'cave_wall' || id === 'wall' || id === 'wall_window' || id === 'shelf') {
          gfx.fillRect(x, y + 16, 16, 4, '#14203c47');
          gfx.fillRect(x, y + 16, 16, 1, '#15213945');
        } else if (id === 'table' || id === 'counter') {
          gfx.fillRect(x + 3, y + 16, 16, 3, '#33233460');
        }
      }
      if (id === 'rock' || id === 'ice_rock' || id === 'sign' || id === 'fence' || id === 'plant') {
        gfx.drawBitmap(icon('shadow'), x + 5, y + 12, { alpha: 0.69 });
      } else if (id === 'bridge' && below === 'water') {
        gfx.fillRect(x, y + 16, 16, 6, '#12345c65');
        gfx.fillRect(x, y + 16, 16, 2, '#15223770');
      }
      if (id === 'table' && model.tile(tx + 1, ty) !== 'table') gfx.fillRect(x + 16, y + 3, 3, 13, '#33233460');
    }
}

/** Timber wall caps and beams around a cutaway interior, leaving the exit mat open. */
function drawCutaway(gfx: Gfx, model: MapModel, camX: number, camY: number): void {
  const x = -camX;
  const y = -camY;
  const w = model.w * TILE;
  const h = (model.h - 1) * TILE;
  const log = (left: number, top: number, width: number, height: number) => {
    gfx.fillRect(left, top, width, height, WOOD.deep);
    gfx.fillRect(left + 1, top + 1, width - 2, height - 2, WOOD.dark);
    gfx.fillRect(left + 1, top + 1, width - 3, 1, WOOD.light);
    gfx.fillRect(left + 1, top + 2, 1, height - 4, WOOD.mid);
  };
  log(x - 5, y - 6, w + 10, 6);
  for (const left of [x - 5, x + w]) {
    log(left, y, 5, h + 7);
    for (let j = 0; j <= h; j += 32) log(left - 1, y + j - 2, 7, 7);
  }
  for (let i = 0; i < model.w; i++) {
    if (model.tile(i, model.h - 1) === 'void') log(x + i * TILE, y + h, TILE, 6);
  }
  if (gfx.lit) return;
  gfx.fillRect(x, y + TILE, 4, h - TILE, '#161b3c38');
  gfx.fillRect(x + w - 4, y + TILE, 4, h - TILE, '#161b3c38');
}

function drawBuildings(gfx: Gfx, model: MapModel, camX: number, camY: number, clock: number, mood: MoodId): void {
  for (const b of model.def.buildings ?? []) {
    const sx = b.x * TILE - camX;
    const sy = b.y * TILE - camY;
    if (sx >= gfx.width || sy > gfx.height + 20 || sx + b.w * TILE + 40 < 0 || sy + b.h * TILE + 40 < 0) continue;
    const image = buildingBitmap(b.style, b.w, b.h, b.door.dx, model.base === 'snow');
    if (!gfx.lit) {
      gfx.drawBitmap(image, sx + 10, sy + 8, { tint: '#13233f', alpha: 0.32 });
      gfx.drawBitmap(image, sx + 3, sy + 3, { tint: '#142138', alpha: 0.31 });
    }
    const house: Surface = { kind: 'building', stand: sy + image.h, height: 44, cast: { depth: image.h * 0.55, height: Math.min(34, image.h * 0.45) } };
    gfx.surface(house, () => gfx.drawBitmap(image, sx, sy));
    // the lit doorway spills onto the step
    gfx.light({ x: sx + b.door.dx * TILE + 8, y: sy + image.h + 5, z: 7, radius: 34, color: MOODS[mood].window, power: MOODS[mood].lamps * 0.2 });
    if (b.style.startsWith('house_') && b.w >= 4) {
      const chimney = sx + (b.door.dx >= b.w / 2 ? 1 : b.w - 2) * TILE + 7;
      for (let i = 0; i < 5; i++) {
        const age = ((clock + 20 * i + b.x * 7) % 100) / 100;
        const x = chimney + age * 9 + Math.sin(age * 10) * 2;
        const y = sy + 2 - age * 20;
        gfx.surface(AIR, () => gfx.fillRect(x, y, 2 + age * 4, 2 + age * 3, `rgba(253,239,219,${0.57 * (1 - age)})`));
      }
    }
  }
}

interface Drawable {
  y: number;
  draw: () => void;
}

function drawCharacters(gfx: Gfx, ow: OverworldScene, camX: number, camY: number, clock: number): void {
  const model = ow.model;
  const tallOverlay = (tx: number, ty: number) => {
    const id: TileId | null = model.tile(tx, ty);
    const over = id && TILE_META[id].tall ? tileOverlay(id, tx, ty) : null;
    if (over) gfx.surface(tileSurface(id!, 0), () => gfx.drawBitmap(over, tx * TILE - camX, ty * TILE - camY));
  };
  const list: Drawable[] = [];
  const itemBall = charFrame('item_ball', 'down', 0);
  for (const item of ow.map.items ?? []) {
    if (ow.itemAt(item.x, item.y) !== item) continue;
    list.push({
      y: item.y * TILE,
      draw: () => {
        const y = item.y * TILE - camY;
        gfx.surface({ kind: 'crystal', stand: y + 13, cast: 'sheet' }, () => gfx.drawBitmap(itemBall, item.x * TILE - camX, y + SPRITE_DY));
        tallOverlay(item.x, item.y);
      },
    });
  }
  const actors: Actor[] = [...ow.npcs, ow.player];
  for (const a of actors) {
    list.push({
      y: a.pixelY(),
      draw: () => {
        const sx = a.pixelX() - camX;
        const sy = a.pixelY() - camY;
        const sprite = charFrame(a.sprite, a.facing, a.frame(clock));
        const tx = Math.round(a.pixelX() / TILE);
        const ty = Math.round(a.pixelY() / TILE);
        if (!gfx.lit && model.tile(tx, ty + 1) === 'water' && !a.jumping) {
          // Broken reflection, clipped to the water directly south of the bank.
          const bank = (ty + 1) * TILE - camY;
          gfx.clipped(tx * TILE - camX, bank, TILE, TILE, () => {
            for (let row = 0; row < 8; row++) {
              const dx = Math.sin(clock / 10 + row * 1.7) * 1.5;
              const src = { x: 0, y: sprite.h - 2 - 2 * row, w: sprite.w, h: 2 };
              gfx.drawBitmap(sprite, sx + dx, bank + row * 2, { src, alpha: 0.42 - row * 0.04 });
            }
          });
        }
        if (!gfx.lit) gfx.drawBitmap(icon('shadow'), sx + (a.jumping ? 0 : 2), sy + 9);
        const figure: Surface = { kind: 'figure', stand: sy + sprite.h + SPRITE_DY - 1, cast: 'sheet' };
        gfx.surface(figure, () => gfx.drawBitmap(sprite, sx, sy + SPRITE_DY - a.lift()));
        if (a.sprite === 'legend') gfx.light({ x: sx + 8, y: sy + 14, z: 8, radius: 48, color: '#ff9a3c', power: 0.2 });
        if (a.jumping) return;
        tallOverlay(a.x, a.y);
        if (a.moving) tallOverlay(a.fromX, a.fromY);
      },
    });
  }
  list.sort((a, b) => a.y - b.y);
  for (const d of list) d.draw();
}

function drawEmotes(gfx: Gfx, ow: OverworldScene, camX: number, camY: number): void {
  for (const a of [...ow.npcs, ow.player]) {
    if (!a.emote) continue;
    gfx.drawBitmap(icon(`emote_${a.emote.kind}`), a.pixelX() - camX, a.pixelY() - camY + SPRITE_DY - 15 - a.lift());
  }
}

const mountains = bitmapFromRows([
  '...........yy...',
  '.....w....yyyy..',
  '....wwc....yy...',
  '...wwwcc........',
  '...wwbcc...w....',
  '..wbabbbc.wwc...',
  '..aaabbbcwbbc...',
  '.aabbbbbbaabbc..',
  '.abbbaaaabbbbbc.',
  'abbaaaaaabbbbbbc',
  '...yyyyyyyyyy...',
], { w: '#fff8d5', c: '#abd4d3', a: '#74c5ae', b: '#398292', y: '#ffc567' });

/** The banner runs on the global frame clock, so it keeps sliding while a dialog covers the overworld. */
function drawBanner(gfx: Gfx, banner: Banner | null, clock: number): void {
  const t = banner ? clock - banner.start : BANNER_FRAMES;
  if (!banner || t >= BANNER_FRAMES) return;
  const w = gfx.measureText(banner.text) + 37;
  const h = 24;
  const hidden = t < BANNER_SLIDE ? 1 - t / BANNER_SLIDE : t > BANNER_FRAMES - BANNER_SLIDE ? (t - (BANNER_FRAMES - BANNER_SLIDE)) / BANNER_SLIDE : 0;
  const y = 3 - Math.round(hidden * (h + 4));
  gfx.drawWindow(3, y, w, h, 'dark');
  gfx.drawBitmap(mountains, 10, y + 6);
  gfx.drawText(banner.text, 30, y + 4, { color: '#fff5d6', shadow: '#0e2131' });
}
