/** A crystal of warm light expands from the player, then closes to black. */
import type { GameContext, Gfx, Scene } from '../../core/contracts';
import { line } from './effects';

export class BattleTransition implements Scene {
  readonly name = 'battle-transition';
  readonly overlay = true;
  private frame = 0;
  private readonly glowFrames: number;
  private readonly wipeFrames: number;

  /** onDone runs inside update() on the last (fully black) frame — replace this scene there. */
  constructor(
    private readonly g: GameContext,
    private readonly onDone: () => void,
  ) {
    this.glowFrames = g.testMode ? 2 : 36;
    this.wipeFrames = g.testMode ? 3 : 30;
  }

  onEnter(): void {
    this.g.audio.playSfx('encounter');
  }

  update(): void {
    this.frame++;
    if (this.frame === this.glowFrames + this.wipeFrames) this.onDone();
  }

  render(gfx: Gfx): void {
    const cx = gfx.width / 2;
    const cy = gfx.height / 2;
    if (this.frame < this.glowFrames) {
      const t = this.frame / this.glowFrames;
      gfx.overlay('#fff3bf', Math.sin(Math.PI * t) * 0.36);
      for (const radius of [2 * t * t, 2 * t * t - 0.1]) {
        if (radius <= 0) continue;
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
          line(gfx, cx, cy + dy * radius * cy, cx + dx * radius * cx, cy, '#fff5c9');
        }
      }
      return;
    }
    const t = (this.frame - this.glowFrames) / this.wipeFrames;
    for (let y = 0; y < gfx.height; y++) {
      const x = Math.round(cx * (2 * t - 1 + Math.abs(y - cy) / cy) + 7 * t);
      for (const [inset, color] of [[0, '#ffc46b'], [2, '#18525b'], [7, '#000000']] as const) {
        const w = x - inset;
        if (w <= 0) continue;
        gfx.fillRect(0, y, w, 1, color);
        gfx.fillRect(gfx.width - w, y, w, 1, color);
      }
    }
  }
}
