/**
 * The trailer music: the game's title theme (music-title.ts, D major) for a small synthetic orchestra, plus the mix
 * with the game's sound effects. npx tsx scripts/trailer/score.ts <sounds.f32> <out.wav>
 * 120 BPM, 39 bars, written in the game's own MML. Bars line up with shots.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { midiToHz, parseChannel } from '../../src/audio/mml';

const SR = 48000;
const BARS = 39;
const N = BARS * 2 * SR;
const TAU = Math.PI * 2;
const dry = [new Float32Array(N), new Float32Array(N)] as const;
const wet = [new Float32Array(N), new Float32Array(N)] as const;

let noiseState = 1;
const noise = () => {
  noiseState = (Math.imul(noiseState, 1664525) + 1013904223) | 0;
  return noiseState / 2147483648;
};
/** Seconds of a bar (1-based) and beat. */
const T = (bar: number, beat = 0) => ((bar - 1) * 4 + beat) * 0.5;

interface Mix { gain: number; pan?: number; send?: number }
/** Level per act: a quiet opening, a warm middle, the full orchestra from bar 25. */
const ACTS: readonly (readonly [bar: number, level: number])[] = [[1, 0.88], [9, 1.3], [20, 1], [21, 0.8], [25, 1.2], [35, 1.1], [36, 1.25]];
const level = (t: number) => ACTS.findLast(([bar]) => t >= T(bar) - 0.01)?.[1] ?? 0.6;
/** Runs a stereo generator into the mix. */
function put(t: number, dur: number, m: Mix, gen: (i: number, s: number) => number | readonly [number, number]): void {
  const start = Math.round(t * SR);
  const n = Math.min(Math.round(dur * SR), N - start);
  const pan = ((m.pan ?? 0) + 1) * Math.PI / 4;
  const g = m.gain * Math.SQRT2 * level(t);
  const l = Math.cos(pan) * g;
  const r = Math.sin(pan) * g;
  const send = m.send ?? 0.25;
  for (let i = 0; i < n; i++) {
    const v = gen(i, i / SR);
    const a = (typeof v === 'number' ? v : v[0]) * l;
    const b = (typeof v === 'number' ? v : v[1]) * r;
    const k = start + i;
    if (k < 0) continue;
    dry[0][k]! += a;
    dry[1][k]! += b;
    wet[0][k]! += a * send;
    wet[1][k]! += b * send;
  }
}

const env = (s: number, dur: number, a: number, r: number) => Math.min(1, s / a) * (s > dur ? Math.max(0, 1 - (s - dur) / r) : 1);
/** Band-limited saw step for a phase 0..1. */
function saw(p: number, d: number): number {
  let v = 2 * p - 1;
  if (p < d) { const x = p / d; v -= x + x - x * x - 1; }
  else if (p > 1 - d) { const x = (p - 1) / d; v -= x * x + x + x + 1; }
  return v;
}

/** Detuned saws, left and right decorrelated, through a two-pole low-pass that can open over time. */
function ensemble(t: number, dur: number, midi: number, m: Mix & { attack: number; release: number; cut: (s: number) => number; voices?: number; spread?: number; vibrato?: number; decay?: number }): void {
  const f = midiToHz(midi);
  const n = m.voices ?? 6;
  const phase = Array.from({ length: n }, () => (noise() + 1) / 2);
  const ratio = Array.from({ length: n }, (_, i) => 2 ** ((((i / (n - 1)) * 2 - 1) * (m.spread ?? 13) + noise() * 2) / 1200) / SR);
  const lp = [0, 0, 0, 0];
  let k = 0;
  put(t, dur + m.release, m, (i, s) => {
    if (i % 32 === 0) k = 1 - Math.exp((-TAU * Math.min(16000, m.cut(s))) / SR);
    const vib = 1 + (m.vibrato ?? 0.0022) * Math.sin(TAU * 5.3 * s) * Math.min(1, s / 0.5);
    let l = 0;
    let r = 0;
    for (let v = 0; v < n; v++) {
      const d = f * ratio[v]! * vib;
      let p = phase[v]! + d;
      if (p >= 1) p -= 1;
      phase[v] = p;
      const x = saw(p, d);
      if (v % 2) { l += x; r += x * 0.35; } else { r += x; l += x * 0.35; }
    }
    lp[0]! += (l - lp[0]!) * k; lp[1]! += (lp[0]! - lp[1]!) * k;
    lp[2]! += (r - lp[2]!) * k; lp[3]! += (lp[2]! - lp[3]!) * k;
    const e = env(s, dur, m.attack, m.release) * (m.decay ? Math.exp(-s / m.decay) : 1) / Math.sqrt(n);
    return [lp[1]! * e, lp[3]! * e];
  });
}

/** Darker and softer the higher they play; the bow leans into each note. */
const strings = (t: number, dur: number, midi: number, gain: number, bright = 2400, attack = 0.16) => {
  const high = Math.max(0, midi - 69) / 24;
  const top = bright * (1 - 0.5 * Math.min(1, high));
  ensemble(t, dur, midi, {
    gain: gain * (1 - 0.35 * Math.min(1, high)), send: 0.45, attack: attack + 0.03 * high, release: 0.4, vibrato: 0.003,
    cut: (s) => top * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, (s + 0.1) / (dur + 0.2))) ** 0.7), pan: midi > 66 ? -0.2 : 0.2,
  });
};
const spiccato = (t: number, midi: number, gain: number, pan: number) =>
  ensemble(t, 0.16, midi, { gain, pan, send: 0.22, attack: 0.004, release: 0.08, decay: 0.09, voices: 4, spread: 9, cut: (s) => 700 + 4200 * Math.exp(-s / 0.05) });
const brass = (t: number, dur: number, midi: number, gain: number, top = 2600) =>
  ensemble(t, dur, midi, { gain, send: 0.35, attack: 0.03, release: 0.18, voices: 4, spread: 7, vibrato: 0.003, cut: (s) => 350 + top * Math.min(1, s / 0.07) * (0.55 + 0.45 * Math.exp(-s / 0.5)) });

/** Alphorn: warm harmonics that brighten as the note swells. */
function horn(t: number, dur: number, midi: number, gain: number, send = 0.6): void {
  const f = midiToHz(midi);
  let p = 0;
  put(t, dur + 0.35, { gain, send, pan: -0.08 }, (_i, s) => {
    const swell = Math.min(1, s / 0.22);
    p += (f * (1 - 0.012 * Math.exp(-s / 0.03)) * (1 + 0.003 * Math.sin(TAU * 4.8 * s) * Math.min(1, s))) / SR;
    let v = 0;
    let a = 1;
    for (let h = 1; h <= 9; h++) {
      if (h * f > 9000) break;
      v += Math.sin(TAU * p * h) * a;
      a *= (0.36 + 0.16 * swell) * (h === 1 ? 1.3 : 1);
    }
    return v * env(s, dur, 0.055, 0.35) * 0.6;
  });
}

/** Struck strings of a hackbrett (hammered dulcimer): two slightly detuned plucked strings. */
function pluck(t: number, midi: number, gain: number, pan = 0): void {
  for (const cents of [-4, 4]) {
    const len = Math.round(SR / (midiToHz(midi) * 2 ** (cents / 1200)));
    const buf = new Float32Array(len);
    let prev = 0;
    for (let i = 0; i < len; i++) prev = buf[i] = 0.55 * noise() + 0.45 * prev;
    let j = 0;
    put(t, 2.2, { gain, pan: pan + cents * 0.05, send: 0.4 }, (_i, s) => {
      const v = buf[j]!;
      const next = (j + 1) % len;
      buf[j] = (v + buf[next]!) * 0.4982;
      j = next;
      return v * Math.min(1, (2.2 - s) * 3);
    });
  }
}

function bell(t: number, midi: number, gain: number, pan = 0, soft = false): void {
  const f = midiToHz(midi);
  put(t, 3, { gain, pan, send: 0.7 }, (_i, s) =>
    (Math.sin(TAU * f * s) * Math.exp(-s / 0.9) + (soft ? 0.12 : 0.45) * Math.sin(TAU * f * 2.76 * s) * Math.exp(-s / 0.3) + (soft ? 0 : 0.2) * Math.sin(TAU * f * 5.4 * s) * Math.exp(-s / 0.1)) * Math.min(1, s * (soft ? 14 : 500)) * Math.min(1, (3 - s) * 4));
}

/** The console's own pulse wave carries the tune through the finale. */
function chip(t: number, dur: number, midi: number, gain: number): void {
  const f = midiToHz(midi);
  let p = 0;
  put(t, dur + 0.05, { gain, send: 0.3, pan: 0.12 }, (_i, s) => {
    const d = (f * (1 + 0.006 * Math.sin(TAU * 5.5 * s) * Math.min(1, Math.max(0, s - 0.2) * 5))) / SR;
    p = (p + d) % 1;
    return (saw(p, d) - saw((p + 0.25) % 1, d)) * 0.5 * env(s, dur, 0.004, 0.05) * (0.7 + 0.3 * Math.exp(-s / 0.12));
  });
}

function bass(t: number, dur: number, midi: number, gain: number): void {
  const f = midiToHz(midi);
  let p = 0;
  let lp = 0;
  put(t, dur + 0.08, { gain, send: 0.04 }, (_i, s) => {
    p = (p + f / SR) % 1;
    lp += (saw(p, f / SR) - lp) * 0.055;
    return (Math.sin(TAU * p) * 0.8 + lp * 0.9) * env(s, dur, 0.008, 0.08);
  });
}

/** Wordless choir: saws through three vowel resonances. */
function choir(t: number, dur: number, midi: number, gain: number): void {
  const f = midiToHz(midi);
  const n = 5;
  const phase = Array.from({ length: n }, () => (noise() + 1) / 2);
  const bands = [[700, 1], [1150, 0.6], [2700, 0.22]].map(([hz, g]) => ({ w: 2 * Math.sin((Math.PI * hz!) / SR), g: g!, low: 0, band: 0 }));
  put(t, dur + 0.6, { gain, send: 0.6 }, (_i, s) => {
    let x = 0;
    for (let v = 0; v < n; v++) {
      const d = (f * 2 ** (((v - 2) * 7) / 1200) * (1 + 0.004 * Math.sin(TAU * (4.6 + v * 0.3) * s + v))) / SR;
      phase[v] = (phase[v]! + d) % 1;
      x += saw(phase[v]!, d);
    }
    let out = 0;
    for (const b of bands) {
      b.low += b.w * b.band;
      b.band += b.w * (x * 0.2 - b.low - 0.16 * b.band);
      out += b.band * b.g;
    }
    return out * 0.5 * env(s, dur, 0.25, 0.6);
  });
}

// --- percussion -----------------------------------------------------------------------------------------------------

function drum(t: number, gain: number, from: number, to: number, decay: number, click = 0.25, pan = 0, send = 0.3): void {
  let p = 0;
  let lp = 0;
  put(t, decay * 6, { gain, pan, send }, (_i, s) => {
    p += (to + (from - to) * Math.exp(-s / 0.035)) / SR;
    lp += (noise() - lp) * 0.12;
    return Math.tanh(1.6 * Math.sin(TAU * p) * Math.exp(-s / decay)) + lp * click * 5 * Math.exp(-s / 0.018);
  });
}
const taiko = (t: number, g: number, pan = 0) => drum(t, g, 150, 62, 0.22, 0.3, pan, 0.4);
const kick = (t: number, g: number) => drum(t, g, 180, 48, 0.12, 0.2, 0, 0.05);
const tom = (t: number, g: number, hz: number, pan: number) => drum(t, g, hz * 2, hz, 0.16, 0.3, pan, 0.35);
const boom = (t: number, g: number) => drum(t, g, 110, 34, 0.75, 0.5, 0, 0.35);

/** Noise with a one-pole high-pass. */
function hiss(t: number, dur: number, m: Mix, hp: number, amp: (s: number) => number): void {
  let l = 0;
  let r = 0;
  const k = 1 - Math.exp((-TAU * hp) / SR);
  put(t, dur, m, (_i, s) => {
    const a = noise();
    const b = noise();
    l += (a - l) * k;
    r += (b - r) * k;
    const e = amp(s);
    return [(a - l) * e, (b - r) * e];
  });
}
const crash = (t: number, g: number, len = 1.1) => hiss(t, len * 4, { gain: g, send: 0.3 }, 4200, (s) => Math.min(1, s * 900) * (0.6 * Math.exp(-s / len) + 0.4 * Math.exp(-s / 0.09)) * Math.min(1, len * 4 - s));
const swell = (end: number, dur: number, g: number) => hiss(end - dur, dur, { gain: g, send: 0.35 }, 3000, (s) => (s / dur) ** 3);
const shaker = (t: number, g: number) => hiss(t, 0.09, { gain: g, pan: 0.3, send: 0.1 }, 7000, (s) => Math.min(1, s * 160) * Math.exp(-s / 0.025));
function snare(t: number, g: number, pan = 0): void {
  hiss(t, 0.4, { gain: g, pan, send: 0.3 }, 1100, (s) => Math.exp(-s / 0.07));
  drum(t, g * 0.7, 330, 190, 0.05, 0, pan, 0.2);
}
function roll(from: number, to: number, g0: number, g1: number, step = 0.0625): void {
  for (let t = from, i = 0; t < to - 0.001; t += step, i++) snare(t, (g0 + (g1 - g0) * ((t - from) / (to - from)) ** 1.6) * (i % 2 ? 0.75 : 1), i % 2 ? 0.12 : -0.12);
}
function riser(from: number, to: number, g: number): void {
  const dur = to - from;
  let low = 0;
  let band = 0;
  let p = 0;
  put(from, dur, { gain: g, send: 0.3 }, (_i, s) => {
    const k = s / dur;
    const w = 2 * Math.sin((Math.PI * (300 * 22 ** k)) / SR);
    low += w * band;
    band += w * (noise() - low - 0.35 * band);
    p += (146.8 * 4 ** (k * k)) / SR;
    return (band * 0.5 + 0.12 * Math.sin(TAU * p)) * k * k;
  });
}
/** Low, snarling brass cluster of the Frostmantel. */
function braam(t: number, midi: number, g: number): void {
  for (const m of [midi, midi + 12, midi + 19]) {
    ensemble(t, 1.3, m, { gain: g * (m === midi ? 1 : 0.55), send: 0.5, attack: 0.02, release: 0.7, voices: 6, spread: 20, cut: (s) => 180 + 1700 * Math.exp(-s / 0.45) });
  }
  boom(t, g * 1.3);
}
const wind = (from: number, to: number, g: number) => {
  let a = 0;
  let b = 0;
  put(from, to - from, { gain: g, send: 0.5 }, (_i, s) => {
    const k = 0.012 + 0.008 * Math.sin(s * 0.9) + 0.004 * Math.sin(s * 2.3);
    a += (noise() - a) * k;
    b += (noise() - b) * k * 1.1;
    const e = Math.min(1, s / 2, (to - from - s) / 1.2);
    return [a * e, b * e];
  });
};

// --- the piece ------------------------------------------------------------------------------------------------------

type Note = (t: number, dur: number, midi: number) => void;
/** Plays an MML line starting at a bar. */
function play(bar: number, mml: string, note: Note): void {
  for (const e of parseChannel(mml, 'p1', `score bar ${bar}`).events) if (e.kind === 'note') note(T(bar) + e.tick / 96, (e.ticks / 96) * 0.95, e.midi);
}

/** Root, third, fifth (MIDI) per bar. */
const D = [50, 54, 57], G = [55, 59, 62], Bm = [59, 62, 66], A = [57, 61, 64], FSm = [54, 57, 61], Dm = [50, 53, 57], Bb = [58, 62, 65], Gm = [55, 58, 62], Em = [52, 55, 59];
const CHORDS: number[][] = [
  D, D, G, D, D, G, Bm, A,
  D, G, Bm, A, D, G, Em, D, Bm, G, A, D,
  Dm, Bb, Gm, A,
  D, G, Bm, A, Bm, FSm, G, D, G, A,
  D, D, G, D, D,
];
const chord = (bar: number) => CHORDS[bar - 1]!;
const low = (midi: number) => (midi >= 53 ? midi - 24 : midi - 12);

const THEME_A = 'o4 a4. > d8 f+4 a4 | b4. a8 g4 d4 | f+4. e8 d4 f+8 e8 |';
const THEME_A2 = '> d4. f+8 a4 > d4 | < b4. a8 g8 a8 b4 | g4. f+8 e4 c+4 | d1';
const THEME_B = 'o5 f+2 e8 d8 c+8 d8 | c+2. < a4 | b4 > d8 g8 ^4 f+8 g8 | a2. f+4 | g4. f+8 e4 d4 | e4. f+8 a4 > c+4 | d1';

// Act 1 – wonder (bars 1–8)
wind(0, T(9), 0.9);
for (const m of [38, 45, 50, 57, 64]) strings(0.2, 7.6, m, 0.06, 1100, 3);
bell(T(1, 1), 69, 0.034, -0.4, true);
bell(T(1, 2.75), 74, 0.028, 0.4, true);
bell(T(2, 1.5), 86, 0.035, 0.1);
play(2, 'o4 a4. > d8 f+4 a4 | b2. a4 | f+1', (t, d, m) => horn(t, d, m, 0.14, 0.9));
const HACKBRETT = [0, 2, 3, 4, 5, 4, 3, 2];
const step = (c: readonly number[], i: number) => c[i % 3]! + 12 * Math.floor(i / 3);
for (let bar = 5; bar <= 20; bar++) {
  for (let i = 0; i < 8; i++) if (bar < 20 || i === 0) pluck(T(bar, i / 2), step(chord(bar), HACKBRETT[i]!) + 12, (bar < 9 ? 0.13 : 0.1) * (0.85 + 0.2 * noise() + (i % 4 ? 0 : 0.15)), i % 2 ? 0.45 : -0.45);
}
for (let bar = 5; bar <= 8; bar++) {
  const [r, x, f] = chord(bar) as [number, number, number];
  for (const m of [low(r), r, x, f]) strings(T(bar), 1.95, m, 0.05 + (bar - 5) * 0.012, 1500 + (bar - 5) * 300, 0.3);
}
play(5, `${THEME_A} e1`, (t, d, m) => {
  horn(t, d, m, 0.13);
  strings(t, d, m + 12, 0.045, 3000, 0.12);
});
swell(T(9), 2, 0.12);
roll(T(8, 2), T(9), 0.01, 0.1);

// Act 2 – the journey (bars 9–20)
play(9, `${THEME_A} e2. r8 < a8 | ${THEME_A2}`, (t, d, m) => {
  const full = t >= T(13);
  strings(t, d, m + 12, full ? 0.085 : 0.065, 3600, 0.05);
  horn(t, d, m, full ? 0.15 : 0.12, 0.35);
  chip(t, d, m + 12, full ? 0.03 : 0.018);
});
play(17, 'o5 f+2 e8 d8 c+8 d8 | < b4 > d8 g8 ^4 f+8 g8 | a2. > c+4 | d1', (t, d, m) => {
  strings(t, d, m + 12, 0.075, 3800, 0.06);
  strings(t, d, m, 0.07, 3000, 0.06);
  horn(t, d, m - 12, 0.12, 0.4);
});
for (let bar = 9; bar <= 19; bar++) {
  const c = chord(bar);
  const lift = bar >= 13 ? 1.25 : 1;
  for (let i = 0; i < 8; i++) {
    spiccato(T(bar, i / 2), step(c, [0, 2, 3, 2, 4, 2, 3, 2][i]!), 0.15 * lift * (i % 4 ? 0.8 : 1), i % 2 ? 0.35 : -0.35);
    shaker(T(bar, i / 2), i % 2 ? 0.05 : 0.03);
    bass(T(bar, i / 2), 0.2, low(c[0]!) + (i === 6 && bar >= 13 ? 12 : 0), 0.13 * lift);
  }
  for (const m of c) strings(T(bar), 1.95, m, 0.035 * lift, 1700, 0.2);
  taiko(T(bar), 0.26 * lift);
  taiko(T(bar, 1.5), 0.13 * lift, -0.3);
  taiko(T(bar, 2.5), 0.17 * lift, 0.3);
  if (bar >= 12) {
    for (const b of [0, 2]) kick(T(bar, b), 0.3);
    for (const b of [1, 3]) snare(T(bar, b), 0.09);
  }
}
crash(T(9), 0.2);
crash(T(13), 0.16);
for (const b of [0, 1, 2]) { taiko(T(11, b), 0.45); brass(T(11, b), 0.3, 47 + 12, 0.07); }
swell(T(14), 0.6, 0.1);
crash(T(14), 0.14, 0.7);
taiko(T(15), 0.4);
// caught!
[74, 78, 81, 86, 90, 93].forEach((m, i) => bell(T(17, 2) + i * 0.0625, m, 0.06, (i % 3 - 1) * 0.5));
// the evolution winds up
riser(T(18), T(20), 0.23);
roll(T(19), T(20), 0.02, 0.17);
for (let i = 0; i < 16; i++) spiccato(T(19, i / 4), step(A, i % 8) + 12, 0.08 + i * 0.006, i % 2 ? 0.5 : -0.5);
swell(T(20), 1.5, 0.2);
for (const m of [26, 38, 50, 57, 62, 66, 69]) brass(T(20), 1.5, m, 0.07);
for (const m of [62, 66, 69, 74]) choir(T(20), 1.3, m, 0.09);
boom(T(20), 1);
taiko(T(20), 0.6);
crash(T(20), 0.3, 1.4);

// Act 3 – the Frostmantel (bars 21–24)
wind(T(20, 3), T(24, 3), 2.2);
for (let bar = 21; bar <= 24; bar++) {
  const [r, x, f] = chord(bar) as [number, number, number];
  const len = bar === 24 ? 1.45 : 1.98;
  for (const m of [low(r), low(r) + 12, x, f, x + 12]) strings(T(bar), len, m, 0.055 + (bar - 21) * 0.008, 800 + (bar - 21) * 420, 0.12);
  const beats = bar === 24 ? 3 : 4;
  for (let i = 0; i < beats * 4; i++) spiccato(T(bar, i / 4), low(r) + 24 + (i % 4 === 2 ? 1 : 0), 0.06 + (bar - 21) * 0.025, i % 2 ? 0.4 : -0.4);
  for (let b = 0; b < beats; b++) {
    boom(T(bar, b), b % 2 ? 0.16 : 0.3);
    boom(T(bar, b + 0.5), 0.12);
    shaker(T(bar, b), 0.05);
  }
}
braam(T(21), 26, 0.24);
braam(T(22), 22, 0.22);
braam(T(23), 31, 0.24);
braam(T(24), 33, 0.26);
for (const [bar, m] of [[21, 81], [22, 82], [23, 79], [24, 85]] as const) bell(T(bar, 1), m, 0.05, 0.3);
riser(T(23), T(24, 3), 0.4);
roll(T(24), T(24, 3), 0.03, 0.2);
taiko(T(24, 2), 0.7);
for (let i = 0; i < 4; i++) tom(T(24, 2 + i / 4), 0.3, 120 - i * 12, i * 0.2 - 0.3);
// beat 4: silence

// Act 4 – everything (bars 25–34)
const tune: Note = (t, d, m) => {
  strings(t, d, m + 12, 0.1, 5200, 0.03);
  strings(t, d, m, 0.09, 4200, 0.03);
  brass(t, d, m - 12, 0.13, 3200);
  horn(t, d, m, 0.12, 0.3);
  chip(t, d, m + 12, 0.045);
};
play(25, `${THEME_A} e2. < a4`, tune);
play(29, THEME_B.slice(0, THEME_B.lastIndexOf('|')), tune);
for (let bar = 25; bar <= 34; bar++) {
  const c = chord(bar);
  const [r, x, f] = c as [number, number, number];
  for (let i = 0; i < 16; i++) spiccato(T(bar, i / 4), step(c, [0, 2, 3, 2, 4, 2, 3, 2][i % 8]!) + 12, 0.12 * (i % 4 ? 0.75 : 1.1), i % 2 ? 0.5 : -0.5);
  for (let i = 0; i < 8; i++) bass(T(bar, i / 2), 0.21, low(r) + (i % 4 === 3 ? 12 : 0), 0.2);
  for (const m of [r, x, f]) { brass(T(bar), 1.9, m, 0.05, 1500); choir(T(bar), 1.85, m + 12, 0.075); }
  // big drums: four on the floor, taiko gallop, backbeat
  for (const b of [0, 1, 2, 3]) kick(T(bar, b), 0.42);
  for (const [b, g] of [[0, 0.5], [0.75, 0.25], [1.5, 0.35], [2, 0.42], [2.75, 0.25], [3.5, 0.35]] as const) taiko(T(bar, b), g, (b % 1.5) * 0.4 - 0.3);
  // in the battle montage the attacks themselves are the backbeat
  for (const b of [1, 3]) snare(T(bar, b), bar <= 28 ? 0.07 : 0.17);
  for (let i = 0; i < 8; i++) shaker(T(bar, i / 2), i % 2 ? 0.09 : 0.05);
  if (bar % 2) crash(T(bar), 0.26);
  if (bar === 28 || bar === 30 || bar === 32) for (let i = 0; i < 8; i++) tom(T(bar, 2 + i / 4), 0.34, 170 - i * 13, i * 0.15 - 0.5);
}
boom(T(25), 0.8);
boom(T(29), 0.6);
boom(T(31), 0.6);
boom(T(33), 0.7);
roll(T(34), T(35), 0.05, 0.2);
riser(T(33), T(35), 0.15);
swell(T(35), 2, 0.16);
for (let i = 0; i < 8; i++) taiko(T(34, 2 + i / 4), 0.3 + i * 0.05, i % 2 ? 0.3 : -0.3);

// Act 5 – the title (bars 35–39)
for (const m of [26, 38, 50, 57, 62, 66, 69, 74]) brass(T(35), 3.8, m, 0.08);
for (const m of [62, 66, 69, 74, 78]) choir(T(35), 5.6, m, 0.13);
for (const m of [38, 50, 57, 62, 66, 69, 74, 81]) strings(T(35), 6, m, 0.1, 3800, 0.05);
play(35, 'o6 d1', (t, d, m) => { chip(t, d, m, 0.04); horn(t, d + 1, m - 12, 0.16); });
boom(T(35), 1.25);
taiko(T(35), 0.7);
crash(T(35), 0.42, 2.2);
[62, 66, 69, 74, 78, 81, 86].forEach((m, i) => pluck(T(36, 1) + i * 0.09, m, 0.12, i * 0.15 - 0.45));
// the alphorn answers from far away
play(37, 'o4 a4. > d8 f+4 a4 | > d1', (t, d, m) => horn(t, d, m, 0.13, 1));
for (const m of [43, 55, 59, 62]) strings(T(37), 2, m, 0.045, 1800, 0.4);
for (const m of [38, 50, 57, 62, 66]) strings(T(38), 3, m, 0.055, 1700, 0.4);
[86, 90, 93, 98].forEach((m, i) => bell(T(38, i / 2), m, 0.045, i * 0.3 - 0.45));
boom(T(38), 0.3);

// --- reverb and mix -------------------------------------------------------------------------------------------------

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((TAU * i) / n); sin[i] = -Math.sin((TAU * i) / n); }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const stride = n / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0, w = 0; k < half; k++, w += stride) {
        const a = i + k;
        const b = a + half;
        const tr = re[b]! * cos[w]! - im[b]! * sin[w]!;
        const ti = re[b]! * sin[w]! + im[b]! * cos[w]!;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti;
        re[a]! += tr; im[a]! += ti;
      }
    }
  }
}

/** Convolves with a 3-second hall (noise that darkens as it decays), block by block. */
function hall(x: Float32Array): Float32Array {
  const size = 2 ** 19;
  const len = 3 * SR;
  const block = size - len;
  const ir = [new Float64Array(size), new Float64Array(size)] as const;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const s = i / SR;
    if (s < 0.018) continue;
    lp += (noise() - lp) * (0.12 + 0.6 * Math.exp(-s / 0.35));
    ir[0][i] = lp * Math.exp(-s / 0.62) * 0.022;
  }
  fft(...ir);
  const out = new Float32Array(N);
  // the signal is real, so two blocks fit into one complex transform
  for (let at = 0; at < N; at += 2 * block) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    re.set(x.subarray(at, at + block));
    im.set(x.subarray(at + block, at + 2 * block));
    fft(re, im);
    for (let i = 0; i < size; i++) {
      const v = re[i]! * ir[0][i]! - im[i]! * ir[1][i]!;
      im[i] = -(re[i]! * ir[1][i]! + im[i]! * ir[0][i]!); // conjugate: the next forward transform inverts
      re[i] = v;
    }
    fft(re, im);
    for (let i = 0; i < size; i++) {
      if (at + i < N) out[at + i]! += re[i]! / size;
      if (at + block + i < N) out[at + block + i]! -= im[i]! / size;
    }
  }
  return out;
}

/** The orchestra steps back for a moment: [from, to, level]. */
const DUCKS: readonly (readonly [number, number, number])[] = [[T(30), T(31), 0.93], [T(31), T(32), 0.8], [T(34) + 0.05, T(34, 2), 0.8], [T(34, 2), T(35) - 0.12, 0.62]];
for (const [from, to, amount] of DUCKS) {
  for (let i = Math.round(from * SR); i < to * SR; i++) {
    const s = i / SR;
    const k = 1 - (1 - amount) * Math.min(1, (s - from) / 0.04, (to - s) / 0.08);
    for (const bus of [dry, wet]) for (const ch of [0, 1] as const) bus[ch][i]! *= k;
  }
}

const [soundsFile, outFile] = process.argv.slice(2);
if (!soundsFile || !outFile) throw new Error('usage: score.ts <sounds.f32> <out.wav>');
const raw = readFileSync(soundsFile);
const fx = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const FX_GAIN = 1;
for (let i = 0; i < Math.min(N, fx.length / 2); i++) {
  for (const ch of [0, 1] as const) {
    const v = fx[i * 2 + ch]! * FX_GAIN;
    dry[ch][i]! += v;
    wet[ch][i]! += v * 0.3;
  }
}
const pcm = Buffer.alloc(44 + N * 4);
const rev = [hall(wet[0]), hall(wet[1])] as const;
for (const ch of [0, 1] as const) {
  let dc = 0;
  let air = 0;
  for (let i = 0; i < N; i++) {
    const v = dry[ch][i]! + rev[ch][i]!;
    dc += (v - dc) * 0.0035; // 27 Hz high-pass
    const end = Math.min(1, (N - i) / (1.2 * SR));
    air += (v - air) * 0.48; // the part above 5 kHz is lifted by 3 dB
    pcm.writeInt16LE(Math.round(Math.tanh((v - dc + (v - air) * 0.41) * 0.6) * end * 32000), 44 + i * 4 + ch * 2);
  }
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
console.log(`dry ${rms(dry[0]).toFixed(3)}, reverb ${rms(rev[0]).toFixed(3)}, effects ${(rms(fx) * FX_GAIN).toFixed(3)}`);
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + N * 4, 4); pcm.write('WAVEfmt ', 8);
pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22); pcm.writeUInt32LE(SR, 24);
pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(N * 4, 40);
writeFileSync(outFile, pcm);
