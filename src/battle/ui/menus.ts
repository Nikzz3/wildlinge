/** Bottom 48px of the battle screen: message box, command menu (2×2) and move menu (2×2 + info panel). */
import { bagIcon, icon } from '../../art';
import { type Bitmap, bitmapFromRows } from '../../core/bitmap';
import type { GameContext, Gfx } from '../../core/contracts';
import { getMove } from '../../data';
import { COLORS } from '../../engine/gfx';
import { drawRowHighlight } from '../../engine/ui';
import { drawTypePill } from '../../ui/screens';
import type { BattleScene } from '../scene';
import { BOX_Y } from './layout';

const COMMANDS = ['Kampf', 'Beutel', 'Team', 'Flucht'] as const;
const palette = { k: '#18293a', r: '#df4931', g: '#ffc248', w: '#ffffcd', t: '#50b5b2', c: '#2b7c90' };
const MARKS = [
  bitmapFromRows([
    '....k.......', '...kgk...kk.', '...krgk.krk.', '.k.krggkgrk.', '.kkrrggggrk.', '.krggwggggrk',
    'krggwwwgggrk', 'krggwwwwwgrk', 'krggwwwggrk.', '.krrggggrrk.', '..kkrrrrkk..', '....kkkk....',
  ], palette),
  bagIcon,
  icon('crystal_throw'),
  bitmapFromRows([
    '............', '......kkkkkk', '....kkwwwwtk', '...kwwwwtck.', '..kwwttckkk.', '.kwwcwwwwtk.',
    '.kwtwwttck..', 'ktcwtckkk...', 'kctwwttk....', 'kgcttck.....', '.kkkkk......', '............',
  ], palette),
];

const ROW_Y = [BOX_Y + 6, BOX_Y + 25] as const;
const LIGHT = { color: COLORS.textLight, shadow: COLORS.textLightShadow } as const;

/** 2×2 grid target (index = row * 2 + col) for a direction; absolute, so holding a direction never flips back. */
export function gridTarget(index: number, dir: 'up' | 'down' | 'left' | 'right'): number {
  const row = index >> 1;
  const col = index & 1;
  if (dir === 'left') return row * 2;
  if (dir === 'right') return row * 2 + 1;
  if (dir === 'up') return col;
  return 2 + col;
}

/** 2×2 cursor movement; ignores targets ≥ count. */
export function navigateGrid(g: GameContext, index: number, count: number): number {
  const input = g.input;
  const dir = (['left', 'right', 'up', 'down'] as const).find((d) => input.repeat(d));
  if (!dir) return index;
  const next = gridTarget(index, dir);
  if (next === index || next >= count) return index;
  g.audio.playSfx('cursor');
  return next;
}

function grid(gfx: Gfx, labels: readonly string[], cursor: number, x: number, colW: number, marks?: readonly Bitmap[]): void {
  labels.forEach((label, i) => {
    const tx = x + (i % 2) * colW;
    const ty = ROW_Y[i < 2 ? 0 : 1];
    if (i === cursor) {
      drawRowHighlight(gfx, tx, ty - 1, colW - 1, 18);
      gfx.drawBitmap(icon('cursor'), tx + 1, ty + 4);
    }
    if (marks) gfx.drawBitmap(marks[i]!, tx + 10, ty + 2);
    gfx.drawText(label, tx + (marks ? 25 : 10), ty, label === '-' ? { color: '#80755f' } : {});
  });
}

export function drawBottom(gfx: Gfx, g: GameContext, s: BattleScene): void {
  const mode = s.bottom;
  switch (mode.kind) {
    case 'empty':
      gfx.drawWindow(0, BOX_Y, 240, 48, 'dark');
      return;
    case 'message':
      s.box.render(gfx, g);
      if (s.awaitingA) {
        const bob = Math.floor(g.frame / 16) % 2;
        gfx.drawBitmap(icon('arrow_down'), 240 - 10 - 6, BOX_Y + 48 - 14 + bob, { tint: '#f8f8f8' });
      }
      return;
    case 'command': {
      gfx.drawWindow(0, BOX_Y, 100, 48, 'dark');
      gfx.drawText('Was tut', 8, ROW_Y[0], LIGHT);
      gfx.drawText(`${mode.name}?`, 8, ROW_Y[1], { ...LIGHT, color: COLORS.gold });
      gfx.drawWindow(100, BOX_Y, 140, 48);
      grid(gfx, COMMANDS, s.cmdCursor, 105, 65, MARKS);
      return;
    }
    case 'moves': {
      gfx.drawWindow(0, BOX_Y, 182, 48);
      const names = [0, 1, 2, 3].map((i) => {
        const slot = mode.moves[i];
        return slot ? getMove(slot.id).name : '-';
      });
      grid(gfx, names, s.moveCursor, 5, 86);
      gfx.drawWindow(182, BOX_Y, 58, 48);
      const slot = mode.moves[s.moveCursor];
      if (!slot) return;
      const def = getMove(slot.id);
      const color = slot.pp === 0 ? '#d03020' : slot.pp <= def.pp / 4 ? '#d07818' : COLORS.text;
      gfx.drawText('EN', 190, ROW_Y[0]);
      gfx.drawText(`${slot.pp}/${def.pp}`, 232, ROW_Y[0], { align: 'right', color });
      drawTypePill(gfx, 190, BOX_Y + 26, def.type);
      return;
    }
  }
}
