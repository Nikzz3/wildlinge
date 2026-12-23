/** Evolution sequence: white silhouettes alternate with an accelerating rhythm; B cancels. */
import { creatureSprite } from '../art';
import { type Bitmap, createBitmap, getPixel, setPixel } from '../core/bitmap';
import type { GameContext, Gfx, Scene, Surface } from '../core/contracts';
import { displayName, evolve, movesLearnedAt } from '../creature';
import { getSpecies } from '../data';
import { COLORS } from '../engine/gfx';
import { DIALOG } from '../engine/ui';
import { markCaught } from '../state';
import { learnMoveFlow } from '../ui/screens';
import { clamp01, drawCentered, fillEllipse, hash01, lazy, sparkle, withAlpha } from './fx';
import { morningValley } from './alvenland';
import { drawView } from './panorama';

const CX = 120;
const CY = 58;
const WATER_LINE = 87;
const SHINING: Surface = { kind: 'glow', glow: 0.7 };
const CREATURE: Surface = { kind: 'creature', stand: CY + 24, glow: 0.4 };

type Phase = 'idle' | 'morph' | 'cancel' | 'reveal' | 'done';

// The valley after dark. Vertical bands of light double back on themselves over the water.
const background = lazy(() => {
  const b = createBitmap(240, DIALOG.y);
  const valley = morningValley();
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const [r, g, blue] = getPixel(valley, x, y + 24);
      const t = x + y * 0.16;
      const band = 24 + 10 * Math.sin(t / 30) + 8 * Math.sin(t / 9 + Math.cos(t / 17));
      const d = y - band;
      const curtain = clamp01(1 - Math.abs(d) / (d > 0 ? 6 : 38)) * (0.35 + hash01(x) * 0.35);
      const light = Math.exp(-(((x - CX) / 48) ** 2 + ((y - CY) / 32) ** 2));
      const wave = y >= 87 ? hash01(Math.floor(x / 6) + y * 137) * 0.24 : 0;
      setPixel(b, x, y, [
        r * 0.08 + light * 43 + curtain * 32,
        g * (0.15 + wave) + light * 93 + curtain * 155,
        blue * (0.32 + wave) + light * 118 + curtain * 136, 255,
      ]);
    }
  }
  return b;
});

interface Timing {
  whiten: number;
  morph: number;
  settle: number;
}

/** Number of old/new switches after n morph frames (rate accelerates from every 30 to every 3 frames). */
function morphPhase(n: number, total: number): number {
  const r0 = 1 / 30;
  const r1 = 1 / 3;
  return r0 * n + ((r1 - r0) * n * n) / (2 * total);
}

class EvolutionScene implements Scene {
  readonly name = 'evolution';
  private phase: Phase = 'idle';
  private t = 0;
  private finish: ((evolved: boolean) => void) | null = null;
  /** After the sequence: show the new form (evolved) or the old one (canceled). */
  private showNew = false;

  constructor(
    private readonly from: Bitmap,
    private readonly to: Bitmap,
    private readonly timing: Timing,
    /** Display name (nickname kept) for the status line during the morph. */
    private readonly label: string,
  ) {}

  /** Runs the transformation; resolves true when complete, false if the player pressed B. */
  play(): Promise<boolean> {
    this.phase = 'morph';
    this.t = 0;
    return new Promise((resolve) => {
      this.finish = resolve;
    });
  }

  update(g: GameContext): void {
    this.t++;
    const { whiten, morph, settle } = this.timing;
    if (this.phase === 'morph') {
      if (g.input.pressed('b')) {
        g.audio.playSfx('cancel');
        this.phase = 'cancel';
        this.t = 0;
      } else if (this.t >= whiten + morph) {
        g.audio.playSfx('stat_up');
        this.phase = 'reveal';
        this.t = 0;
      }
    } else if ((this.phase === 'cancel' || this.phase === 'reveal') && this.t >= settle) {
      const evolved = this.phase === 'reveal';
      this.phase = 'done';
      this.showNew = evolved;
      this.finish?.(evolved);
      this.finish = null;
    }
  }

  render(gfx: Gfx, g: GameContext): void {
    gfx.world({ mood: 'night', camX: 0, camY: 0, clock: g.frame, horizon: WATER_LINE }, () => this.drawStage(gfx, g));
    this.drawDialog(gfx, g.frame);
    if (this.phase === 'reveal') gfx.overlay('#ffffff', 1 - this.t / this.timing.settle);
  }

  private drawStage(gfx: Gfx, g: GameContext): void {
    drawView(gfx, background(), WATER_LINE);
    const { whiten, morph, settle } = this.timing;
    const intensity =
      this.phase === 'morph' ? clamp01(this.t / (whiten + morph)) : this.phase === 'reveal' ? 1 - this.t / settle : 0;
    gfx.light({ x: CX, y: CY + 32, z: 32, radius: 110, color: '#7fe8ff', power: 0.35 + intensity * 1.3 });
    gfx.surface({ kind: 'painted' }, () => this.drawRays(gfx, g.frame, intensity));
    gfx.surface(SHINING, () => this.drawStarsAndRipples(gfx, g.frame));
    this.drawForm(gfx, intensity);
  }

  private drawStarsAndRipples(gfx: Gfx, frame: number): void {
    for (let i = 0; i < 60; i++) {
      const twinkle = Math.sin(frame / 22 + i * 3.4);
      const x = hash01(i + 809) * 240;
      const y = hash01(i + 239) * 51;
      if (twinkle > 0.9 && i % 3 === 0) sparkle(gfx, x, y, 1, '#80dafa');
      else gfx.fillRect(x, y, 1, 1, withAlpha('#bcffff', 0.48 + twinkle * 0.42));
    }
    // Ripples spread beneath the levitating creature.
    for (let i = 0; i < 3; i++) {
      const t = ((frame + i * 36) % 108) / 108;
      const width = 12 + 51 * t;
      fillEllipse(gfx, CX, CY + 34, width, width / 6, withAlpha('#75f2ff', 0.72 * (1 - t)));
      fillEllipse(gfx, CX, CY + 34, width - 2, width / 6 - 1, withAlpha('#124578', 0.95 * (1 - t)));
    }

  }

  private drawForm(gfx: Gfx, intensity: number): void {
    const { whiten, morph, settle } = this.timing;
    const wildling = (b: Bitmap) => gfx.surface(CREATURE, () => drawCentered(gfx, b, CX, CY));
    const silhouette = (b: Bitmap, alpha = 1) => gfx.surface(SHINING, () => drawCentered(gfx, b, CX, CY, { tint: '#ffffff', alpha }));
    switch (this.phase) {
      case 'idle':
        wildling(this.from);
        break;
      case 'done':
        wildling(this.showNew ? this.to : this.from);
        break;
      case 'morph': {
        if (this.t < whiten) {
          wildling(this.from);
          silhouette(this.from, this.t / whiten);
        } else {
          const n = this.t - whiten;
          const showNew = Math.floor(morphPhase(n, morph)) % 2 === 1;
          silhouette(showNew ? this.to : this.from);
        }
        gfx.surface(SHINING, () => this.drawConverging(gfx, this.t, intensity));
        break;
      }
      case 'cancel':
        wildling(this.from);
        silhouette(this.from, 1 - this.t / settle);
        break;
      case 'reveal': {
        const p = this.t / settle;
        wildling(this.to);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const r = 12 + p * 90;
          sparkle(gfx, CX + Math.cos(a) * r, CY + Math.sin(a) * r * 0.8, p < 0.5 ? 2 : 1, withAlpha('#ffe890', 1 - p));
        }
        break;
      }
    }
  }

  /** The dialog window stays on screen; while morphing it says what is happening and that B stops it. */
  private drawDialog(gfx: Gfx, frame: number): void {
    const { x, y, w, h } = DIALOG;
    gfx.drawWindow(x, y, w, h);
    if (this.phase !== 'morph') return;
    const dots = '.'.repeat(1 + (Math.floor(frame / 20) % 3));
    gfx.drawText(`${this.label} entwickelt sich${dots}`, x + 10, y + 7);
    gfx.drawText('B: Abbrechen', x + w - 12, y + 23, { color: COLORS.windowFrame, align: 'right' });
  }

  private drawRays(gfx: Gfx, frame: number, intensity: number): void {
    if (intensity <= 0) return;
    const rays = 12;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + frame * 0.01;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      for (let r = 18; r < 150; r++) {
        const alpha = intensity * 0.45 * (1 - r / 150);
        const thickness = Math.round(1 + r * 0.08);
        gfx.fillRect(CX + cos * r - thickness / 2, CY + sin * r - thickness / 2, thickness, thickness, withAlpha('#9af5ff', alpha / 5));
      }
    }
  }

  /** Sparkles drawn into the creature from all sides. */
  private drawConverging(gfx: Gfx, t: number, intensity: number): void {
    for (let i = 0; i < 20; i++) {
      const a = hash01(i + 31) * Math.PI * 2;
      const k = (t * (0.012 + hash01(i + 77) * 0.01) + hash01(i + 5)) % 1;
      const r = 100 * (1 - k);
      const color = i % 3 === 0 ? '#fff0a0' : '#c8e0ff';
      sparkle(gfx, CX + Math.cos(a) * r, CY + Math.sin(a) * r * 0.8, k > 0.7 ? 1 : 0, withAlpha(color, intensity));
    }
  }
}

/**
 * Evolution sequence for state.party[partyIndex] → `to`. B cancels. Returns true if it evolved
 * (species changed, Lexikon updated, new moves offered). Keeps the nickname.
 * fadeIn: false leaves the screen faded out at the end (the caller fades in, e.g. after a battle).
 */
export async function runEvolution(g: GameContext, partyIndex: number, to: string, opts: { fadeIn?: boolean } = {}): Promise<boolean> {
  const c = g.state.party[partyIndex];
  if (!c) return false;
  const name = displayName(c);
  const prevMusic = g.audio.currentMusic();
  const timing: Timing = g.testMode ? { whiten: 10, morph: 60, settle: 20 } : { whiten: 40, morph: 240, settle: 40 };
  const scene = new EvolutionScene(creatureSprite(c.species, 'front'), creatureSprite(to, 'front'), timing, name);

  await g.fadeOut(16);
  g.push(scene);
  g.audio.playMusic('evolution');
  await g.fadeIn(16);
  g.audio.playCry(c.species);
  await g.ui.message(`Nanu? ${name} entwickelt sich!`);
  const evolved = await scene.play();

  if (evolved) {
    const from = c.species;
    // A late evolution (e.g. the creature fainted at its evolution level) must still teach the new
    // form's moves from the evolution level up to now.
    const fromLevel = Math.min(getSpecies(from).evolves?.level ?? c.level, c.level);
    evolve(c, to);
    markCaught(g.state, to);
    g.audio.playCry(to);
    await g.wait(40);
    const jingle = g.audio.playJingle('evolved');
    await g.ui.message(`Glückwunsch! ${name} hat sich zu ${getSpecies(to).name} entwickelt!`);
    if (!g.testMode) await jingle; // real-time audio; test runs advance frames only
    for (let level = fromLevel; level <= c.level; level++) {
      const known = level < c.level ? movesLearnedAt(from, level) : [];
      for (const move of movesLearnedAt(to, level)) {
        if (!known.includes(move) && !c.moves.some((m) => m.id === move)) await learnMoveFlow(g, c, move);
      }
    }
  } else {
    await g.ui.message(`${name} hat sich nicht entwickelt.`);
  }

  await g.fadeOut(16);
  g.pop(scene);
  g.audio.playMusic(prevMusic);
  if (opts.fadeIn ?? true) await g.fadeIn(16);
  return evolved;
}
