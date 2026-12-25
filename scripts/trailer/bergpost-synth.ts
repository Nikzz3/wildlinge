/** The little band for Bergpost. All voices render into the same sample clock as the effects. */
import { midiToHz } from '../../src/audio/mml';

export const rate = 48000;
export const frames = 78 * rate;
const mix = new Float32Array(frames * 2);
const room = new Float32Array(frames * 2);
const tau = Math.PI * 2;
const sin = (phase: number) => Math.sin(tau * phase);
let seed = 1948;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648);
export type Voice = (time: number, length: number, key: number, velocity: number) => void;

function sound(time: number, length: number, gain: number, pan: number, send: number, wave: (t: number) => number) {
  const start = Math.round(time * rate);
  const count = Math.min(Math.round(length * rate), frames - start);
  const left = gain * Math.sqrt(1 - pan), right = gain * Math.sqrt(1 + pan);
  for (let i = 0, j = start * 2; i < count; i++, j += 2) {
    const value = wave(i / rate) * Math.min(1, i / 42, (count - i) / 220);
    mix[j]! += left * value;
    mix[j + 1]! += right * value;
    room[j]! += left * value * send;
    room[j + 1]! += right * value * send;
  }
}

// Smooth the two edges of each pulse over a sample, then darken the sustain.
function ramp(p: number, step: number) {
  const edge = p < step ? (1 - p / step) ** 2 : p > 1 - step ? -((1 - (1 - p) / step) ** 2) : 0;
  return p * 2 - 1 + edge;
}

export function pipe(duty: number, pan: number, gain: number, echo = 0): Voice {
  return (time, length, key, velocity) => {
    const f = midiToHz(key);
    let phase = 0, high = 0, low = 0;
    sound(time, length + 0.037, gain * velocity * 0.121, pan, 0.2, t => {
      const vibrato = Math.min(1, Math.max(0, (t - 0.075) * 8)) * sin(t * 5.8);
      const step = f / rate * (1 + 0.0048 * vibrato - 0.032 * Math.exp(-t * 265));
      phase = (phase + step) % 1;
      const width = duty + 0.027 * Math.exp(-t * 38);
      const pulse = ramp(phase, step) - ramp((phase + width) % 1, step);
      const cutoff = 0.32 + 0.28 * Math.exp(-t * 26);
      high += (pulse - high) * cutoff;
      low += (high - low) * cutoff;
      const envelope = Math.min(1, t * 350) * (0.69 + 0.31 * Math.exp(-t * 15)) * Math.exp(-Math.max(0, t - length) * 108);
      return envelope * low;
    });
    if (echo) pipe(0.49, -0.4, gain * 0.155)(time + echo, length * 0.8, key, velocity);
  };
}

export const bass: Voice = (time, length, key, velocity) => {
  const f = midiToHz(key);
  sound(time, length + 0.039, 0.225 * velocity, 0, 0.035, t => {
    const p = f * t + 0.055 * (1 - Math.exp(-t * 240));
    const triangle = 2 / Math.PI * Math.asin(sin(p));
    const bite = (0.17 + 0.3 * Math.exp(-t * 30)) * sin(2 * p);
    return (triangle + bite + 0.09 * sin(3 * p)) * Math.min(1, t * 280) *
      (0.77 + 0.23 * Math.exp(-t * 8)) * Math.exp(-Math.max(0, t - length) * 102);
  });
};

// Two strings per course. Slightly stretched upper partials die faster than the fundamental.
export const hackbrett: Voice = (time, length, key, velocity) => {
  const f = midiToHz(key);
  const pan = Math.min(0.47, Math.max(-0.15, 0.21 + (key - 69) * 0.018));
  const ring = Math.min(0.56, length * 0.75 + 0.22) * (440 / f) ** 0.34;
  const strike = 0.57 + 0.09 * random();
  for (const side of [-1, 1]) {
    const pitch = f * (1 + side * 0.0026 + random() * 0.00075);
    for (let h = 1; h <= 13 && pitch * h < 15500; h++) {
      const freq = pitch * h * Math.sqrt(1 + 0.00023 * h * h);
      const decay = ring / (1 + 0.21 * (h - 1) ** 1.65);
      const amplitude = 0.125 * velocity * Math.sin(strike * h) / h ** 0.77;
      const phase = 0.035 * random() * h;
      sound(time + 0.00024 * (side + 1), decay * 5, amplitude, pan + side * 0.34, 0.41,
        t => sin(freq * t + phase) * Math.exp(-t / decay));
    }
  }
  // Felt mallet and the short, woody knock of the soundboard.
  let tap = 0;
  sound(time, 0.095, 0.12 * velocity, pan, 0.29, t => {
    tap += (random() - tap) * 0.42;
    return 1.7 * tap * Math.exp(-t * 185) + (0.54 * sin(283 * t) + 0.26 * sin(531 * t)) * Math.exp(-t * 67);
  });
};

// Two tremolo reeds with a few cents between them and a faint pallet click.
export const box: Voice = (time, length, key, velocity) => {
  const f = midiToHz(key);
  for (const side of [-1, 1]) {
    const pitch = f + side * Math.min(2.2, f * 0.0039);
    const start = time + 0.005 + random() * 0.004;
    sound(start, length + 0.085, velocity * 0.053, -0.29 + side * 0.14, 0.24, t => {
      const p = pitch * t + 0.015 * sin(t * 4);
      const reed = sin(p) + 0.52 * sin(2 * p) - 0.36 * sin(3 * p) + 0.31 * sin(4 * p)
        - 0.23 * sin(5 * p) - 0.12 * sin(6 * p) + 0.12 * sin(8 * p) + 0.085 * sin(9 * p);
      const breath = (1 - Math.exp(-t * 85)) * (0.79 + 0.21 * sin(0.36 * t / length));
      return (reed * breath + random() * 0.15 * Math.exp(-t * 150)) * Math.exp(-Math.max(0, t - length) * 57);
    });
  }
};

export const horn: Voice = (time, length, key, velocity) => {
  const f = midiToHz(key);
  sound(time, length + 0.26, velocity * 0.157, -0.12, 0.83, t => {
    const p = f * (t - 0.0018 * (1 - Math.exp(-t * 29))) + 0.012 * sin(t * 5);
    const air = (1 - Math.exp(-t * 25)) * Math.exp(-Math.max(0, t - length) * 20);
    return air * (sin(p) + air * (0.62 * sin(2 * p) + 0.31 * sin(3 * p) + 0.19 * sin(4 * p)
      + 0.09 * sin(5 * p) + random() * 0.019));
  });
};

export function bell(time: number, key: number, velocity: number, pan: number) {
  const f = midiToHz(key);
  sound(time, 1.25, velocity * 0.088, pan, 0.62, t =>
    (sin(f * t) + 0.7 * sin(1.462 * f * t) + 0.39 * sin(2.68 * f * t) * Math.exp(-t * 19)) * Math.exp(-t * 4.8));
}

export function kit(time: number, drum: 'kick' | 'snare' | 'tick' | 'brush', velocity: number) {
  const kick = drum === 'kick', snare = drum === 'snare', hat = drum === 'tick';
  const decay = kick ? 0.059 : snare ? 0.043 : hat ? 0.015 : 0.066;
  let low = 0, high = 0, noise = 0, index = 0;
  sound(time, decay * 6, velocity, kick ? 0 : snare ? -0.11 : 0.22, kick ? 0.02 : 0.15, t => {
    if (t * rate >= index) {
      noise = random();
      index += snare ? 4 : 2;
    }
    low += (noise - low) * (snare ? 0.17 : 0.56);
    high += (noise - high) * 0.68;
    const tone = kick ? 0.29 * sin(62 * t + 1.75 * (1 - Math.exp(-t * 95))) :
      snare ? 0.121 * sin(207 * t + 0.52 * (1 - Math.exp(-t * 115))) * Math.exp(-t * 17) : 0;
    const hiss = kick ? 0.19 * high * Math.exp(-t * 310) :
      snare ? 0.47 * (high - low) : (hat ? 0.49 : 0.33) * (noise - low);
    return (tone + hiss) * Math.exp(-t / decay);
  });
}

/** Short stereo reflections and a damped, four-line feedback delay for the longer alpine echo. */
export function finish() {
  const lines = [2963, 3539, 4567, 5563].map(n => new Float32Array(n));
  const state = [0, 0, 0, 0];
  for (let i = 0; i < frames; i++) {
    const j = 2 * i;
    const left = room[j]!, right = room[j + 1]!;
    const sum = (state[0]! + state[1]! + state[2]! + state[3]!) / 2;
    for (const [k, line] of lines.entries()) {
      const index = i % line.length;
      const out = line[index]!;
      line[index] = (k === 0 ? left : k === 1 ? right : k === 2 ? -right : left) + (sum - state[k]!) * 0.69;
      state[k]! += (out - state[k]!) * 0.42;
    }
    mix[j]! += 0.29 * (state[0]! + state[2]!) + 0.24 * (room[j - 3263] ?? 0);
    mix[j + 1]! += 0.29 * (state[1]! + state[3]!) + 0.24 * (room[j - 2338] ?? 0);
  }
  return mix;
}
