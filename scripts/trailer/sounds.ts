/** Sounds made for the film: the game's own effects are written for a small speaker and one hit at a time. */
import { cryVoices } from '../../src/audio/cry';
import type { Envelope, TimedVoice, Wave } from '../../src/audio/synth';

const perc = (d: number, a = 0.004): Envelope => ({ a, d, s: 0, r: 0.04 });
const v = (at: number, wave: Wave, freq: number, dur: number, gain: number, extra: Partial<TimedVoice> = {}): TimedVoice =>
  ({ at, wave, freq, dur, gain, env: perc(dur), ...extra });
const lowpass = (freq: number, to?: number) => ({ type: 'lowpass' as const, freq, to });
const bandpass = (freq: number, to?: number, q = 1) => ({ type: 'bandpass' as const, freq, to, q });
const thump = (from: number, to: number, d: number, gain: number) => v(0, 'triangle', from, d, gain, { to, slide: d * 0.6 });

export const FILM_SOUNDS: Readonly<Record<string, readonly TimedVoice[]>> = {
  // one impact per type, all without the bright crack of the game's hit_super
  impact_fire: [thump(130, 44, 0.3, 0.42), v(0, 'noise', 0.5, 0.45, 0.3, { env: perc(0.45, 0.03), filter: lowpass(1700, 350) })],
  impact_water: [
    thump(110, 55, 0.2, 0.28), v(0, 'noise', 0.8, 0.5, 0.26, { env: perc(0.5, 0.05), filter: bandpass(1100, 320) }),
    ...[0.04, 0.11, 0.19].map((at, i) => v(at, 'sine', 420 + i * 130, 0.09, 0.12, { to: 800 + i * 160 })),
  ],
  impact_spark: [
    thump(170, 60, 0.12, 0.28),
    ...[0, 0.05, 0.12, 0.2].map((at, i) => v(at, 'pulse12', 950 - i * 170, 0.06, 0.055, { to: 210, filter: lowpass(3200) })),
    v(0, 'metal', 320, 0.25, 0.05, { filter: lowpass(2600) }),
  ],
  impact_plant: [
    v(0, 'triangle', 240, 0.12, 0.3, { to: 120 }),
    ...[0, 0.08, 0.17].map((at, i) => v(at, 'noise', 0.9, 0.12, 0.17, { env: perc(0.12, 0.03), filter: bandpass(1500 + i * 500, 900, 1.2) })),
  ],
  impact_earth: [
    thump(95, 32, 0.5, 0.6), v(0, 'noise', 0.16, 0.4, 0.45, { filter: lowpass(480) }), v(0.1, 'triangle', 75, 0.3, 0.35, { to: 36 }),
    v(0.12, 'noise', 0.22, 0.35, 0.28, { filter: lowpass(650) }),
  ],
  impact_frost: [
    thump(140, 62, 0.14, 0.24), ...[1175, 1568, 1976, 1480].map((hz, i) => v(i * 0.045, 'triangle', hz, 0.32, 0.075)),
    v(0, 'noise', 1, 0.2, 0.06, { filter: bandpass(3200, 1800) }),
  ],
  impact_spirit: [
    v(0, 'sine', 330, 0.6, 0.24, { to: 98, vibrato: { cents: 60, rate: 8, delay: 0 } }), v(0, 'triangle', 104, 0.5, 0.2, { to: 73 }),
    v(0, 'triangle', 111, 0.5, 0.2, { to: 77 }),
  ],
  impact_light: [
    thump(150, 73, 0.16, 0.22), ...[587, 880, 1175].map((hz, i) => v(i * 0.02, 'sine', hz, 0.6, 0.12)),
    v(0, 'noise', 0.9, 0.4, 0.08, { env: perc(0.4, 0.06), filter: bandpass(2200, 900) }),
  ],
  whoosh: [
    v(0, 'noise', 0.8, 0.34, 0.75, { env: perc(0.24, 0.1), filter: bandpass(320, 1250, 1.1) }),
    v(0.02, 'noise', 0.3, 0.3, 0.4, { env: perc(0.2, 0.09), filter: lowpass(500) }),
  ],
  snow_step: [
    v(0, 'noise', 0.7, 0.09, 0.3, { env: perc(0.08, 0.012), filter: bandpass(1300, 700, 0.9) }),
    v(0.07, 'noise', 0.5, 0.09, 0.2, { env: perc(0.08, 0.02), filter: bandpass(900, 500, 0.9) }), v(0, 'triangle', 85, 0.08, 0.3, { to: 50 }),
  ],
  // a big animal breathing in, then the roar: beating low voices, a throat of dark noise, the game's cry an octave down
  guardian_wakes: [
    v(0, 'noise', 0.25, 0.95, 0.5, { env: { a: 0.6, d: 0.3, s: 0.2, r: 0.1 }, filter: lowpass(260, 700) }),
    v(0.1, 'triangle', 49, 0.85, 0.35, { to: 65, env: { a: 0.5, d: 0, s: 1, r: 0.15 }, vibrato: { cents: 90, rate: 17, delay: 0 } }),
  ],
  guardian_roar: [
    ...([[98, 0.13], [103, 0.13], [147, 0.08]] as const).map(([hz, gain]) => v(0, 'pulse50', hz, 1.05, gain, {
      to: hz * 0.6, env: { a: 0.05, d: 0.7, s: 0.75, r: 0.35 }, vibrato: { cents: 130, rate: 23, delay: 0 }, filter: { type: 'lowpass', freq: 1500, to: 420, q: 2 },
    })),
    v(0, 'triangle', 73, 1.05, 0.5, { to: 41, env: { a: 0.03, d: 0.8, s: 0.6, r: 0.35 } }),
    v(0, 'noise', 0.35, 1.05, 0.5, { env: { a: 0.05, d: 0.8, s: 0.55, r: 0.35 }, filter: bandpass(620, 240, 1.3) }),
    ...cryVoices('lindglut', { pitch: 0.5 }).map((x) => ({ ...x, gain: x.gain * 1.1, filter: lowpass(1800) })),
  ],
};

/** A creature's cry squeezed into `seconds`, starting at `hz`. */
export function chirp(species: string, hz: number, seconds: number): TimedVoice[] {
  const cry = cryVoices(species);
  const k = seconds / Math.max(...cry.map((x) => x.at + x.dur));
  const p = hz / cry[0]!.freq;
  return cry.map((x) => ({
    ...x, at: x.at * k, dur: x.dur * k, freq: x.wave === 'noise' ? x.freq : x.freq * p, to: x.to && x.to * p,
    env: { a: 0.005, d: x.env.d * k, s: x.env.s, r: 0.025 },
  }));
}
