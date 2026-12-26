import { describe, expect, it } from 'vitest';
import { CREATURE_DEFS, CREATURE_VIEW_SIZE } from '../src/art/creatures';
import { trainerPortrait } from '../src/art/characters';
import { cellFrames, cellLayers, tileEdges, tileFrames } from '../src/art/tiles';
import { getPixel } from '../src/core/bitmap';
import { rampOf, renderCreature } from '../src/art/shapes';
import { SPECIES } from '../src/data/species';

describe('creature art', () => {
  it('every species has its own art (not the generic stand-in) that renders in all three views', () => {
    for (const s of SPECIES) {
      const def = CREATURE_DEFS[s.id];
      expect(def, `${s.id} has no art`).toBeDefined();
      for (const view of ['front', 'back', 'icon'] as const) {
        const b = renderCreature(def!, view);
        expect([b.w, b.h], `${s.id} ${view}`).toEqual([CREATURE_VIEW_SIZE[view], CREATURE_VIEW_SIZE[view]]);
      }
    }
  });
});

it('keeps gold buckles on both sides of the fisher vest', () => {
  const vest = trainerPortrait('fisher');
  for (const y of [42, 49]) {
    for (const x of [18, 29]) {
      // Both shaded and sunlit gold have strong red and green, unlike the red vest.
      const [r, g, b] = getPixel(vest, x, y);
      expect(r).toBeGreaterThan(g);
      expect(g - b).toBeGreaterThan(45);
    }
  }
});

it('shows Pfiffmungg’s inner ear lining on the front of the hood', () => {
  const def = CREATURE_DEFS.pfiffmungg!;
  const front = renderCreature(def, 'front');
  const lining = rampOf(def.pal.ear!).map((color) => color.join());
  const xs = new Set<number>();
  for (let y = 0; y < 12; y++) for (let x = 0; x < front.w; x++) {
    if (lining.includes(getPixel(front, x, y).join())) xs.add(x);
  }
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(6);
});

it('uses the local grass variant under paths and cached props in flat terrain', () => {
  const nb = { n: 'grass', e: 'grass', s: 'grass', w: 'grass' } as const;
  for (const id of ['path', 'sign'] as const) {
    let checked = 0;
    for (let x = 0; x < 4; x++) {
      const flat = cellFrames(id, nb, 'grass', x, 0)[0]!;
      const ground = cellLayers(id, nb, 'grass', x, 0).ground!.bitmap;
      const top = tileFrames(id, tileEdges(id, nb), id === 'path' ? x : 0)[0]!;
      for (let i = 0; i < top.data.length; i += 4) {
        if (top.data[i + 3] !== 0) continue; // painted shadows differ between renderers
        expect(flat.data.slice(i, i + 4)).toEqual(ground.data.slice(i, i + 4));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  }
});
