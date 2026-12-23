import { describe, expect, it } from 'vitest';
import { charFrame, creatureSprite } from '../src/art';
import { cellFrames, cellLayers } from '../src/art/tiles';
import { createBitmap, getPixel } from '../src/core/bitmap';
import { TILE_IDS } from '../src/core/tiles-meta';
import { tileSurface } from '../src/overworld/surfaces';
import { irradiance, moodOf, MOODS, type MoodId, skyLight } from '../src/render/moods';
import { bakeSurface, MAT } from '../src/render/surface';
import { MAPS } from '../src/world';

const luminance = ([r, g, b]: readonly [number, number, number]) => r * 0.2126 + g * 0.7152 + b * 0.0722;

describe('surfaces', () => {
  it('a plain sheet faces the viewer everywhere', () => {
    const b = createBitmap(8, 8);
    b.data.fill(255);
    const s = bakeSurface(b, 'ground');
    for (let i = 0; i < s.length; i += 4) expect([s[i], s[i + 1]]).toEqual([128, 128]);
  });

  it('the sides of a figure turn away to their own side', () => {
    const b = creatureSprite('munggli', 'front');
    const s = bakeSurface(b, 'creature');
    let left = 0;
    let right = 0;
    for (let y = 0; y < b.h; y++) {
      const row = Array.from({ length: b.w }, (_, x) => x).filter((x) => getPixel(b, x, y)[3] > 127);
      if (row.length < 8) continue;
      left += s[(y * b.w + row[0]!) * 4]! - 128;
      right += s[(y * b.w + row.at(-1)!) * 4]! - 128;
    }
    expect(left).toBeLessThan(0);
    expect(right).toBeGreaterThan(0);
  });

  it('marks everything upright as an object', () => {
    expect(bakeSurface(charFrame('player', 'down', 0), 'figure')[2]! >> 4).toBe(MAT.object);
    expect(tileSurface('water', 0).kind).toBe('water');
    for (const id of TILE_IDS) expect(tileSurface(id, 16).kind, id).toBeTruthy();
  });
});

describe('cell layers', () => {
  it('hold the same art as the flat cell, without its painted shadow', () => {
    const nb = { n: 'grass', e: 'grass', s: 'grass', w: 'grass' } as const;
    for (const id of ['rock', 'sign', 'fence', 'ice_rock'] as const) {
      const flat = cellFrames(id, nb, 'grass', 1, 2)[0]!;
      const { ground, top } = cellLayers(id, nb, 'grass', 1, 2);
      expect(ground?.id).toBe('grass');
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const p = getPixel(top[0]!, x, y);
          expect([0, 255]).toContain(p[3]);
          if (p[3]) expect(p).toEqual(getPixel(flat, x, y));
        }
    }
  });
});

describe('moods', () => {
  it.each(Object.keys(MOODS) as MoodId[])('%s lights level ground as bright as it says', (id) => {
    const { shade, sunlit, sun } = MOODS[id] as { shade: number; sunlit: number; sun: unknown };
    const light = skyLight(id);
    const soft = luminance(irradiance(light.sh, [0, 0, 1]));
    expect(soft).toBeCloseTo(shade, 2);
    expect(soft + luminance(light.sun)).toBeCloseTo(sun ? sunlit : shade, 2);
    for (const l of light.levels) expect(l.data.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  });

  it('every map has one', () => {
    for (const map of Object.values(MAPS)) expect(MOODS[moodOf({ id: map.id, kind: map.kind, base: map.baseTile ?? '' })], map.id).toBeTruthy();
  });
});
