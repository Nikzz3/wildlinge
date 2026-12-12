/** Trainer pass with a lakeside portrait and four inset badge mounts. */
import { badgeIcon, trainerPortrait } from '../../art';
import type { GameContext, Gfx } from '../../core/contracts';
import { playTime } from '../../state';
import { alpineView } from './alpine';
import { drawBackdrop, labelText, lightText, PAL, peaks, Screen, text } from './common';
import { badgeSlots, trainerNumber } from './logic';

const CARD = { x: 6, y: 6, w: 228, h: 148 } as const;

class TrainerCardScreen extends Screen {
  readonly name = 'trainer-card';

  constructor(private readonly close: () => void) {
    super();
  }

  protected step(g: GameContext): void {
    if (g.input.pressed('a') || g.input.pressed('b') || g.input.pressed('start')) {
      g.audio.playSfx('cancel');
      this.close();
    }
  }

  render(gfx: Gfx, g: GameContext): void {
    drawBackdrop(gfx, g, 'violet');
    const { x, y, w, h } = CARD;
    const s = g.state;
    gfx.drawWindow(x, y, w, h);
    gfx.fillRect(x + 3, y + 3, w - 6, 18, PAL.frame);
    gfx.fillRect(x + 3, y + 11, w - 6, 10, '#15404d');
    gfx.fillRect(x + 3, y + 21, w - 6, 1, PAL.gold);
    gfx.drawBitmap(peaks, x + 10, y + 7);
    lightText(gfx, 'TRAINERPASS', x + 29, y + 4);
    gfx.drawText(`ID-Nr. ${trainerNumber(s.playerName)}`, x + w - 10, y + 4, {
      align: 'right', color: '#ffe6ad', shadow: PAL.lightShadow,
    });

    const rows: readonly [string, string][] = [
      ['Name', s.playerName],
      ['Geld', `${s.money} Fr.`],
      ['Lexikon', String(s.dexCaught.length)],
      ['Spielzeit', playTime(s)],
    ];
    rows.forEach(([label, value], i) => {
      const ry = y + 26 + i * 17;
      labelText(gfx, label, x + 12, ry);
      text(gfx, value, x + 131, ry, 'right');
      gfx.fillRect(x + 12, ry + 15, 119, 1, '#e6d8bb');
    });

    const px = x + 141;
    const py = y + 27;
    gfx.fillRect(px + 1, py + 2, 76, 66, '#bfae85');
    gfx.strokeRect(px, py, 76, 66, PAL.frame);
    gfx.drawBitmap(alpineView(74, 64, '#ffd696'), px + 1, py + 1);
    const portrait = trainerPortrait('player');
    gfx.clipped(px + 1, py + 1, 74, 64, () =>
      gfx.drawBitmap(portrait, px + 38 - Math.floor(portrait.w / 2), py + 65 - portrait.h),
    );

    // The dark velvet strip leaves the crest colours readable at a glance.
    gfx.fillRect(x + 3, y + 100, w - 6, 45, PAL.ink);
    gfx.fillRect(x + 3, y + 101, w - 6, 1, PAL.gold);
    gfx.fillRect(x + 3, y + 103, w - 6, 40, '#15404d');
    lightText(gfx, 'Abzeichen', x + 12, y + 108);
    gfx.drawText(`${s.badges.length}/4`, x + 12, y + 123, { color: PAL.gold, shadow: PAL.lightShadow });
    badgeSlots(s.badges).forEach((has, i) => {
      const bx = x + 82 + i * 36;
      const by = y + 108;
      gfx.fillRect(bx + 2, by, 24, 29, PAL.ink);
      gfx.fillRect(bx, by + 2, 28, 25, PAL.ink);
      gfx.fillRect(bx + 1, by + 2, 26, 24, has ? '#da8b39' : '#31606c');
      gfx.fillRect(bx + 2, by + 1, 24, 26, has ? PAL.gold : '#31606c');
      gfx.fillRect(bx + 3, by + 3, 22, 22, has ? '#fff0ba' : '#102f41');
      gfx.drawBitmap(badgeIcon(i), bx + 6, by + 6, has ? {} : { tint: '#28505e' });
      if (has) {
        const t = Math.floor(g.frame / 8 + i * 7) % 30;
        if (t < 4) {
          gfx.fillRect(bx + 21, by + 4, 5, 1, PAL.light);
          gfx.fillRect(bx + 23, by + 2, 1, 5, PAL.light);
        }
      }
    });
  }
}

export function runTrainerCard(g: GameContext): Promise<void> {
  return g.open<void>((close) => new TrainerCardScreen(() => close()));
}
