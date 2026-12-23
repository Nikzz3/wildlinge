/** What each map tile is made of for the lit renderer: its surface, how high it stands and the shadow it throws. */
import type { Surface, SurfaceKind } from '../core/contracts';
import type { TileId } from '../core/tiles-meta';

interface Make {
  kind: SurfaceKind;
  /** Height in px of a thing standing on the ground; flat tiles have none. */
  tall?: number;
  /** Depth in px of its footprint; without it the outline of the picture falls on the ground. */
  deep?: number;
  glow?: number;
}

const MAKE: Record<TileId, Make> = {
  grass: { kind: 'ground' }, tallgrass: { kind: 'ground' }, path: { kind: 'ground' }, flowers: { kind: 'ground' }, sand: { kind: 'ground' },
  tree: { kind: 'foliage', tall: 32 }, water: { kind: 'water' }, bridge: { kind: 'ground' },
  fence: { kind: 'object', tall: 12 }, rock: { kind: 'stone', tall: 13 }, ledge: { kind: 'ground' }, cliff: { kind: 'stone', tall: 22, deep: 16 },
  sign: { kind: 'object', tall: 14 }, snow: { kind: 'snow' }, snow_grass: { kind: 'snow' }, ice_rock: { kind: 'crystal', tall: 15, glow: 0 },
  cave_wall: { kind: 'stone', tall: 22, deep: 16 }, cave_floor: { kind: 'ground' }, cave_entrance: { kind: 'ground' },
  wall: { kind: 'object', tall: 16 }, wall_window: { kind: 'object', tall: 16 }, shelf: { kind: 'object', tall: 16 }, door: { kind: 'object', tall: 16 },
  floor_wood: { kind: 'floor' }, floor_tile: { kind: 'floor' }, hall_floor: { kind: 'floor' }, carpet: { kind: 'ground' }, mat: { kind: 'ground' },
  table: { kind: 'object', tall: 9, deep: 13 }, counter: { kind: 'object', tall: 11, deep: 13 }, heal_machine: { kind: 'metal', tall: 15, glow: 1 },
  pc: { kind: 'metal', tall: 15, glow: 1 }, bed: { kind: 'object', tall: 8 }, plant: { kind: 'foliage', tall: 15 }, stairs: { kind: 'object' },
  void: { kind: 'glow', glow: 0 }, statue: { kind: 'stone', tall: 15 }, lab_machine: { kind: 'metal', tall: 16, glow: 1 },
  flame: { kind: 'glow', glow: 0.6 },
};

const cache = new Map<string, Surface>();

/** `foot` = screen y where the thing meets the ground. Crystals give off light only in the dark of a cave. */
export function tileSurface(id: TileId, foot: number, dark = false): Surface {
  const { kind, tall, deep, glow } = MAKE[id];
  if (tall === undefined) {
    let flat = cache.get(id);
    if (!flat) cache.set(id, (flat = { kind, glow }));
    return flat;
  }
  return { kind, stand: foot, height: tall, cast: deep ? { depth: deep, height: tall } : 'sheet', glow: id === 'ice_rock' && dark ? 1 : glow };
}
