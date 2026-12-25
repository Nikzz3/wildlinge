/**
 * Bergpost • a separate score for the 4,680-frame trailer.
 * From the repo root, run node --import tsx scripts/trailer/bergpost.ts
 * Requires ffmpeg and the existing out/trailer/{video.mp4,sounds.f32}.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { parseChannel } from '../../src/audio/mml';
import { bass, bell, box, finish, frames, hackbrett, horn, kit, pipe, rate, type Voice } from './bergpost-synth';

const dir = 'out/trailer/bergpost';
mkdirSync(dir, { recursive: true });
// Pin the effects to this cut. The other mix renderer rewrites sounds.f32.
if (!existsSync(dir + '/effects.f32')) copyFileSync('out/trailer/sounds.f32', dir + '/effects.f32');
const data = readFileSync(dir + '/effects.f32');
if (data.length !== frames * 8) throw new Error('Expected 78 seconds of stereo float effects');
const fx = new Float32Array(data.buffer, data.byteOffset, frames * 2);

// Each checked MML bar contains six eighths. In the dance, group them 3+3.
// The combat music regroups them 2+2+2 and puts a new downbeat on every cut.
function line(at: number, bar: number, voice: Voice, gain: number, music: string) {
  const part = parseChannel('l8 q7 ' + music, 'p1', 'Bergpost ' + at, 3);
  for (const e of part.events) {
    if (e.kind === 'note') voice(at + bar * e.tick / 144, bar * e.ticks / 144 * e.gate / 8,
      e.midi, gain * e.vol / 12);
  }
}
const lead = pipe(0.25, 0.075, 1, 0.158);
const round = pipe(0.49, -0.045, 0.91, 0.125);
const reply = pipe(0.125, 0.31, 0.66);
const chords = {
  G: [43, 38, 55, 59, 62], D: [38, 45, 54, 57, 62], D7: [38, 45, 54, 60, 62],
  C: [36, 43, 55, 60, 64], Em: [40, 47, 55, 59, 64], Am: [45, 40, 57, 60, 64],
  B: [35, 42, 54, 59, 63], Bm: [35, 42, 54, 59, 62],
} as const;
type Chord = keyof typeof chords;
function chop(at: number, chord: Chord, length: number, gain: number) {
  chords[chord].slice(2).forEach((key, i) => box(at + 0.006 * i, length, key, gain * (i === 1 ? 1.05 : 0.79)));
}
function dance(at: number, bar: number, changes: Chord[], level: number, drums: number) {
  const u = bar / 6;
  changes.forEach((chord, i) => {
    const t = at + i * bar;
    const [root, fifth] = chords[chord];
    bass(t, u * 1.94, root, level);
    bass(t + 3 * u, u * 1.36, fifth, level * 0.85);
    chop(t + 1.92 * u, chord, 0.73 * u, level * 0.68);
    chop(t + 4.94 * u, chord, 0.62 * u, level * 0.55);
    if (i % 2) bass(t + 5 * u, u * 0.73, root + 12, level * 0.57);
    if (!drums) return;
    kit(t, 'kick', 0.85 * drums);
    kit(t + 2 * u, 'tick', 0.48 * drums);
    kit(t + 3 * u, 'snare', (i % 2 ? 0.48 : 0.63) * drums);
    if (i % 4 === 3) kit(t + 4.5 * u, 'snare', 0.28 * drums);
    else kit(t + 4 * u, 'tick', 0.25 * drums);
    kit(t + 5 * u, i % 4 === 3 ? 'brush' : 'tick', 0.53 * drums);
  });
}

// From the lake to the pass. The short-long leap and the descending answer
// trade places between pulse, struck strings, reeds and a horn across the valley.
const hook = 'o4 b4 > d f+32 g8. ^32 d | < b4. g4 r |';
const answer = 'o4 a4 > c e4 c | < a4. d4 r |';
const bar = 16 / 15;
const valley = (voice: Voice, gain: number, start: number, notes: string) => line(bar * start, bar, voice, gain, notes);
valley(lead, 1, 0, hook);
valley(hackbrett, 0.8, 0, 'o4 g d b > d4 r | r4. d < b g |');
valley(horn, 0.83, 1, 'o3 r4. d4. | a4. > c4. | < a4. f+4. | g2. |');
valley(hackbrett, 1.06, 2, answer);
valley(round, 0.77, 3, 'o4 r4. d e f+ |');
bell(0.055, 74, 0.74, -0.62);
bell(0.715, 67, 0.58, -0.5);
bell(1.31, 74, 0.43, -0.67);
dance(0, bar, ['G', 'G', 'Am', 'D7'], 0.62, 0.24);
dance(4 * bar, bar, ['G', 'G', 'C', 'D7', 'Em', 'Bm', 'C', 'G', 'Am', 'D7'], 0.94, 0.9);
valley(lead, 1.06, 4, hook + 'o4 a4 > c e4 g | f+4. d4 r | e4 d < b4 g | f+4. r4 d |');
valley(box, 0.88, 4, 'o4 g4 b > d4 < b | g4. d4 r | e4 a > c4 e | d4. < a4 r |');
valley(hackbrett, 0.75, 5, 'o4 r4. g b > d | e4 r r4 c | r4. < a > d f+ | g4 r r4 e | d < b f+ d f+ b |');
valley(box, 1.16, 10, 'o4 e4 g > c4 < g | b4. g4 d | e f+ g a4 b | > c4. < a4 r |');
valley(hackbrett, 0.95, 10, 'o5 e4 r c4 r | r4. < b > d g | c4 r < a4 r | f+ a > c d f+ a |');
valley(round, 1, 12, 'o4 a4 > c e4 c | < a4. f+4 d | g4. r4. |');
valley(horn, 0.72, 12, 'o3 e4. a4. | d4. f+4. | g2. |');
bass(bar * 14, 0.54, 43, 0.9);
chop(bar * 14, 'G', 0.4, 0.54);
valley(hackbrett, 0.68, 14, 'o5 g d < b g d r |');

// Out the door. At the lab the three partners each get a beat to sing.
dance(16, 1, ['G', 'G', 'C', 'D7'], 1, 1.03);
line(16, 1, lead, 1.08, hook + 'o5 e4 c < a4 g | f+4. r4. |');
line(16, 1, hackbrett, 0.83, 'o4 r4. g b > d | r4. d < b g | > c4 r < g4 r | d a > d r4. |');
for (const [i, chord] of (['C', 'G', 'D'] as const).entries()) {
  bass(20 + i / 2, 0.23, chords[chord][0], 0.94);
  chop(20 + i / 2, chord, 0.13, 0.63);
}
line(21.5, 1, hackbrett, 0.96, 'o4 d g a');
dance(22, 1, ['G', 'C', 'D'], 1, 1.04);
line(22, 1, lead, 1, 'o4 b4 > d g4 d | e4 g a4 g | f+ d < a > d4 r |');
line(22, 1, reply, 0.66, 'o4 g4 b > d4 < b | > c4 e e4 c | < a4 f+ a4 r |');
line(25, 1, bass, 1, 'o2 b4 b > d+4 r |');
line(25.45, 1, round, 0.86, 'o4 l16 b a f+ d+ f+ a');
kit(25.84, 'snare', 0.75);
kit(25.92, 'snare', 0.53);

// E minor, 180 BPM. Each attack gets a gap in the lead on the fourth eighth.
const duel = 'o5 e4 < b16 > e16 r g f+ | e4 c16 e16 r < b a | b4 g16 b16 r > d < b | a16 b16 > c < a r f+ d+ |';
function battle(at: number, changes: Chord[], melody: string) {
  line(at, 1, round, 1.22, melody);
  line(at, 1, pipe(0.25, -0.22, 0.44), 1, 'k-12 q5 ' + melody);
  changes.forEach((chord, i) => {
    const t = at + i;
    const [root, fifth, third, mid, top] = chords[chord];
    const off = [root, root + 12, fifth, root, root + 12, fifth];
    for (const [j, key] of off.entries()) {
      bass(t + j / 6, j === 0 ? 0.15 : 0.109, key, j % 3 === 0 ? 1.04 : 0.78);
    }
    for (const [j, key] of [third, mid, top, mid].entries()) {
      reply(t + j / 12, 0.068, key, 0.77);
    }
    chop(t + 0.322, chord, 0.1, 0.67);
    hackbrett(t + 2 / 3, 0.14, mid + 12, 0.52);
    hackbrett(t + 5 / 6, 0.14, third + 12, 0.46);
    kit(t, 'kick', 0.97);
    kit(t + 1 / 6, 'tick', 0.58);
    kit(t + 1 / 3, 'snare', 0.81);
    kit(t + 0.5, 'tick', 0.39);
    kit(t + 2 / 3, 'kick', 0.59);
    kit(t + 5 / 6, i % 2 ? 'brush' : 'tick', 0.63);
  });
}
battle(26, ['Em', 'C', 'G', 'B'], duel);

// Crystal shakes and transformation. Wait for the catch before finishing the cadence.
line(30, 1, hackbrett, 0.91, 'o4 e b > e g e < b | a4 r > c4 r | d4 r f+4 r | g4 d < b4 g |');
line(30, 1, bass, 0.83, 'o2 e4. b4. | a4. e4. | d4. a4. | g2. |');
line(30.5, 1, reply, 0.82, 'o5 b4 g e4. | r4. r4. | r4. r4. |');
line(32.75, 1, lead, 0.95, 'o4 d16 g16 b16 > d4 < b g4 r');
dance(34, 1, ['C', 'D', 'Em', 'D7'], 0.76, 0.55);
line(34, 1, hackbrett, 0.86, 'o4 c g > c e c < g | d a > d f+ d < a | e b > e g e < b | f+ a > c d16 e16 f+16 g16 a16 b16 |');
line(34, 1, round, 0.91, 'o4 r4. e4 g | a4. f+4 a | b4. > e4 g | f+4. d4 r |');
bass(38, 0.93, 43, 1.04);
chop(38, 'G', 0.63, 0.86);
line(38, 1, hackbrett, 1, 'o4 g16 b16 > d16 g16 b4 r4 |');
line(38.53, 1, horn, 0.76, 'o3 b4. g4. |');

// Six quick footsteps per shot. Let the last half second of black breathe.
line(40, 2, bass, 0.85, 'o2 e4. b4. | c4. g4. | a4. e4. | b4. b8 r4 |');
line(40, 2, box, 0.98, 'o4 b4 > d g4 f+ | e4. c4 < b | a4 > c e4 d | d+4. e8 r4 |');
line(40, 2, hackbrett, 0.82, 'o4 e b > e r < b > e | < c g > c r e c | < a > c e r e a | f+ d+ < b > e r4 |');
line(44, 2, lead, 0.9, 'o4 a4 > c e4 d | d+4. e8 r4 |');
for (let i = 0; i < 4; i++) {
  const t = 40 + 2 * i;
  kit(t, 'kick', 0.72);
  kit(t + 1, 'snare', 0.49);
  if (i !== 3) kit(t + 5 / 3, 'tick', 0.55);
}
chop(46, 'B', 0.54, 0.69);
chop(47, 'Em', 0.21, 0.85);

battle(48, ['Em', 'C', 'G', 'B', 'Em', 'C', 'Am', 'D7'], duel +
  'o5 e4 < b16 > e16 r g b | a4 g16 e16 r d c | < a > c16 e16 a r g e | f+4 d16 f+16 r a f+ |');
dance(56, 1, ['G', 'C', 'Am', 'D7'], 1, 1.05);
line(56, 1, lead, 1.07, 'o5 g4 d < b4 > d | e4 c < g4 > c | < a4 > c e4 g | f+4. d4 r |');
line(56, 1, hackbrett, 0.81, 'o4 g b > d < b > d g | < g > c e c e g | < a > c e c e a | d c < a f+ d r |');

// Creature chirps form their own G arpeggio. Hand the opening tune back to the horn.
line(60, 1, bass, 0.84, 'o2 g4. d4. | g4. b4. |');
for (let t = 60; t < 62; t += 0.5) kit(t, t % 1 ? 'snare' : 'kick', 0.57);
dance(62, 1, ['G', 'G'], 0.96, 0.87);
line(62, 1, lead, 1.07, hook);
line(62, 1, box, 0.93, 'o4 g4 b > d4 < b | g4. d4 r |');
line(63, 1, hackbrett, 0.81, 'o5 r4. d < b g |');
line(64, 1.5, horn, 1.05, 'o3 a4 > c e4 c | < a4. d4 r |');
line(64, 1.5, hackbrett, 0.75, 'o4 a > c e a4 r | < d a > d r4. |');
bass(64, 0.72, 45, 0.82);
bass(65.5, 0.62, 38, 0.74);

// Title. The subtitle's C-major save sound at 69.30 answers the first leap.
// Return to the opening tempo, then a two-second handheld victory cadence.
dance(68, bar, ['G', 'C', 'Am', 'D7', 'G', 'C'], 1.04, 0.98);
line(68, bar, lead, 1.12, 'o4 b4 > d g4 d | e4 r r4. |' + answer + 'o4 b4 > d g4 d | e4. c4 r |');
line(68, bar, box, 0.91, 'o4 g4 b > d4 < b | > c4. < g4 r | e4 a > c4 < a | f+4. d4 r | g4 b > d4 < b | > c4. < g4 r |');
line(68, bar, hackbrett, 0.87, 'o4 g16 b16 > d16 g16 b4 r4 | c4 r r4. | < a4 r > e4 r | r4. < d f+ a | g4 r b4 r | > c e g e c < g |');
line(74.4, 1, lead, 1.11, 'o5 d16 e16 f+ a4 r f+16 d16 | g4. ^4 r |');
line(74.4, 1, round, 0.79, 'o4 a16 b16 > c d4 r c16 < a16 | b4. ^4 r |');
line(74.4, 1, bass, 1, 'o2 d4 a > d4 < d | g2. |');
kit(74.4, 'kick', 0.82);
kit(74.9, 'snare', 0.77);
kit(75.4, 'kick', 0.9);
chop(74.4, 'D7', 0.27, 0.71);
chop(75.4, 'G', 0.77, 0.89);
line(75.4, 1.5, hackbrett, 0.89, 'o4 g16 b16 > d16 g16 b16 > d16 g4. |');
bell(76.15, 79, 0.44, -0.36);

// Ride effects at their original timestamps. Leave a little more room for cries,
// catch, the eight impacts and Lindglut. Ramps avoid steps during the roar.
const music = finish();
function windowAt(t: number, start: number, end: number, ramp = 0.072) {
  return Math.max(0, Math.min(1, 1 + (t - start) / ramp, 1 + (end - t) / ramp));
}
const mix = new Float32Array(frames * 2);
for (let i = 0; i < frames; i++) {
  const t = i / rate;
  const action = windowAt(t, 48, 55.92);
  const hit = action * windowAt(t % 1, 0.49, 0.63);
  const roar = windowAt(t, 66.85, 68.35, 0.27);
  const dip = 0.21 * windowAt(t, 19.99, 21.49) + 0.16 * windowAt(t, 26.77, 28.57)
    + 0.13 * windowAt(t, 29.6, 30.48) + 0.17 * hit + 0.14 * windowAt(t, 69.3, 69.65);
  const sfx = 0.79 - 0.27 * action - 0.37 * roar - 0.16 * windowAt(t, 28.26, 30.45)
    - 0.15 * windowAt(t, 58, 59.91) + 0.25 * windowAt(t, 69.27, 69.9);
  for (let j = 2 * i; j < 2 * i + 2; j++) {
    music[j]! *= Math.min(1, (78 - t) / 0.67);
    mix[j] = music[j]! * (1 - dip) + fx[j]! * sfx;
  }
}

function ffmpeg(args: string[], input?: Float32Array) {
  const source = input ? ['-f', 'f32le', '-ar', String(rate), '-ac', '2', '-i', 'pipe:0'] : [];
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...source, ...args],
    { input, encoding: 'utf8', cwd: dir });
  if (result.status !== 0) throw result.error ?? new Error(result.stderr);
  return result.stderr;
}
function loudness(audio: Float32Array | string) {
  const raw = typeof audio !== 'string';
  const log = ffmpeg([...(raw ? [] : ['-i', audio]), '-vn', '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'],
    raw ? audio : undefined);
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const level = Number(summary.match(/I:\s+(-?[\d.]+)/)?.[1]);
  const peak = Number(summary.match(/Peak:\s+(-?[\d.]+)/)?.[1]);
  if (!Number.isFinite(level + peak)) throw new Error(summary);
  console.log(raw ? 'raw' : audio, level, 'LUFS,', peak, 'dBTP');
  return level;
}
function master(audio: Float32Array, file: string) {
  const gain = -14 - loudness(audio);
  // Compensate limiter lookahead so the effects stay on the same video samples.
  ffmpeg(['-af', 'aresample=192000,volume=' + gain + 'dB,alimiter=limit=0.80:attack=3:release=65:level=false:latency=true,aresample=48000',
    '-c:a', 'pcm_s24le', file], audio);
  loudness(file);
}
master(mix, 'Bergpost.wav');
master(music, 'Bergpost-music.wav');
for (const name of ['Bergpost', 'Bergpost-music']) {
  ffmpeg(['-i', name + '.wav', '-c:a', 'libmp3lame', '-b:a', '256k', name + '.mp3']);
  loudness(name + '.mp3');
}
ffmpeg(['-i', '../video.mp4', '-i', 'Bergpost.wav', '-map', '0:v:0', '-map', '1:a:0',
  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '384k', '-movflags', '+faststart', 'Wildlinge-Bergpost.mp4']);
loudness('Wildlinge-Bergpost.mp4');
