/** Runs in the browser: plays the cut and hands finished frames (or the sound effects) to scripts/trailer.mjs. */
import { cryVoices } from '../../src/audio/cry';
import { SFX } from '../../src/audio/sfx';
import { Synth } from '../../src/audio/synth';
import type { SfxId } from '../../src/core/types';
import { chirp, FILM_SOUNDS } from './sounds';
import { barHeight, DIPS, FLASHES, SHOTS, TOTAL } from './shots';
import { canvas, clamp, clock, cues, grade, H, type Shot, smooth, type Take, W } from './stage';

const out = canvas(W, H);
const layer = canvas(W, H);
const takes = new Map<Shot, { take: Take; t: number }>();

/** Shots on screen at frame f, stepped up to f. */
async function advance(f: number): Promise<Shot[]> {
  const live = SHOTS.filter((s) => f >= s.start && f < s.start + s.frames);
  for (const s of [...takes.keys()]) if (!live.includes(s)) takes.delete(s);
  for (const s of live) {
    let entry = takes.get(s);
    if (!entry) {
      clock.frame = s.start; // sounds made while the scene is set up belong to its first frame
      entry = { take: await s.make(), t: -1 };
      takes.set(s, entry);
    }
    while (entry.t < f - s.start) {
      entry.t++;
      clock.frame = s.start + entry.t;
      await entry.take.step?.(entry.t);
    }
  }
  clock.frame = null;
  return live;
}

function draw(f: number, live: readonly Shot[]): void {
  out.globalAlpha = 1;
  out.fillStyle = '#000';
  out.fillRect(0, 0, W, H);
  for (const s of live) {
    const { take, t } = takes.get(s)!;
    layer.save();
    layer.globalAlpha = 1;
    layer.fillStyle = '#000';
    layer.fillRect(0, 0, W, H);
    take.draw(layer, t);
    layer.restore();
    grade(layer, s.grade);
    out.globalAlpha = s.dissolve ? smooth((t + 1) / s.dissolve) : 1;
    out.drawImage(layer.canvas, 0, 0);
  }
  out.globalAlpha = 1;
  for (const [at, strength, frames] of FLASHES) {
    const a = f < at ? 0 : strength * (1 - clamp((f - at) / frames)) ** 2;
    if (a > 0) {
      out.fillStyle = `rgba(255,250,238,${a})`;
      out.fillRect(0, 0, W, H);
    }
  }
  for (const [from, to, back] of DIPS) {
    const a = f <= to ? clamp((f - from) / Math.max(1, to - from)) : 1 - smooth((f - to) / (back - to));
    if (f >= from && a > 0 && f <= back) {
      out.fillStyle = `rgba(0,0,0,${a})`;
      out.fillRect(0, 0, W, H);
    }
  }
  const bar = barHeight(f);
  out.fillStyle = '#000';
  out.fillRect(0, 0, W, bar);
  out.fillRect(0, H - bar, W, bar);
}

const api = {
  total: TOTAL,
  /** Frames where a new hard cut starts: safe places to split the work. */
  cuts: SHOTS.filter((s) => !s.dissolve).map((s) => s.start),
  shots: SHOTS.map((s) => ({ name: s.name, start: s.start, frames: s.frames })),
  /** Posts frames [from, to) to /frame/<job>. */
  async film(from: number, to: number, job: number): Promise<void> {
    for (let f = from; f < to; f++) {
      draw(f, await advance(f));
      await fetch(`/frame/${job}`, { method: 'POST', body: out.getImageData(0, 0, W, H).data as Uint8ClampedArray<ArrayBuffer> });
    }
  },
  async still(f: number): Promise<string> {
    draw(f, await advance(f));
    return out.canvas.toDataURL('image/png');
  },
  /** The game's own sound effects at the frames they happen; stereo float PCM, 48 kHz. */
  async sounds(): Promise<number> {
    takes.clear();
    cues.length = 0;
    for (let f = 0; f < TOTAL; f++) await advance(f);
    const ctx = new OfflineAudioContext(2, (TOTAL / 60) * 48000, 48000);
    const synth = new Synth(ctx as unknown as AudioContext);
    synth.setVolumes(0, 1);
    for (const c of cues) {
      const voices = 'sfx' in c ? (FILM_SOUNDS[c.sfx] ?? SFX[c.sfx as SfxId]) : 'cry' in c ? cryVoices(c.cry, { faint: c.faint }) : chirp(c.chirp, c.hz, c.seconds);
      synth.playAll(voices, c.frame / 60, synth.sfx, c.gain);
    }
    const buf = await ctx.startRendering();
    const pcm = new Float32Array(buf.length * 2);
    for (let ch = 0; ch < 2; ch++) buf.getChannelData(ch).forEach((v, i) => (pcm[i * 2 + ch] = v));
    await fetch('/sounds', { method: 'POST', body: pcm });
    return cues.length;
  },
};
Object.assign(window, { trailer: api });
export type TrailerApi = typeof api;
