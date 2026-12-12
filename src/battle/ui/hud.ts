/** Battle HUD drawing: creature panels, HP/ERF bars, status badges, party indicator, level-up window. */
import { icon } from '../../art';
import type { Gfx, Side } from '../../core/contracts';
import { STAT_LABELS, type StatId, type Stats, STATUS_SHORT, type StatusId } from '../../core/types';
import { COLORS } from '../../engine/gfx';
import { HUD } from './layout';

/** What the HUD shows for one creature (kept in sync with battle events, not with live state). */
export interface ShadowMon {
  name: string;
  species: string;
  level: number;
  hp: number;
  maxHp: number;
  status: StatusId | null;
  /** Total experience points. */
  exp: number;
}

export const STATUS_COLORS: Record<StatusId, string> = {
  burn: '#e06030',
  poison: '#a050b0',
  paralysis: '#c8a020',
  sleep: '#8088a0',
};

const TAG_FILL = COLORS.darkFrame;
const EXP_COLOR = '#47aef5';

function drawStatusBadge(gfx: Gfx, x: number, y: number, status: StatusId): void {
  gfx.fillRect(x, y, 21, 10, STATUS_COLORS[status]);
  gfx.fillRect(x, y + 9, 21, 1, '#00000040');
  gfx.drawText(STATUS_SHORT[status], x + 2, y - 3, { color: '#ffffff', shadow: null });
}

/** Compact dark enamel plaques. Long nicknames expand the inner edge towards the field. */
function panel(gfx: Gfx, side: Side, mon: ShadowMon, hp: number, dx: number, expFrac?: number): void {
  const hud = HUD[side];
  const { y, h } = hud;
  const level = `Lv${mon.level}`;
  const w = Math.max(hud.w, gfx.measureText(mon.name) + gfx.measureText(level) + 18);
  const x = hud.x + dx - (side === 'player' ? w - hud.w : 0);
  const right = x + w - 7;
  gfx.drawWindow(x, y, w, h, 'dark');
  gfx.drawText(mon.name, x + 7, y + 1, { color: COLORS.textLight, shadow: COLORS.textLightShadow });
  gfx.drawText(level, right, y + 1, { color: COLORS.gold, shadow: COLORS.textLightShadow, align: 'right' });

  const frac = mon.maxHp > 0 ? hp / mon.maxHp : 0;
  const bx = x + (mon.status ? 32 : 24);
  if (mon.status) drawStatusBadge(gfx, x + 7, y + 15, mon.status);
  else gfx.drawText('LP', x + 7, y + 12, { color: '#9cdadd', shadow: null });
  gfx.fillRect(bx - 1, y + 16, right - bx + 2, 7, TAG_FILL);
  gfx.drawBar(bx, y + 17, right - bx, 5, frac, gfx.hpColor(frac), '#3c5463');
  if (expFrac !== undefined) {
    gfx.drawText(`${Math.round(hp)}/${mon.maxHp}`, right, y + 22, { align: 'right', color: COLORS.textLight, shadow: null });
    gfx.drawText('ERF', x + 7, y + 22, { color: '#8bd5ff', shadow: null });
    gfx.fillRect(x + 26, y + 27, w - 78, 5, TAG_FILL);
    gfx.drawBar(x + 27, y + 28, w - 80, 3, expFrac, EXP_COLOR);
  }
}

export function drawEnemyHud(gfx: Gfx, mon: ShadowMon, hp: number, dx: number): void {
  panel(gfx, 'enemy', mon, hp, dx);
}

export function drawPlayerHud(gfx: Gfx, mon: ShadowMon, hp: number, expFrac: number, dx: number): void {
  panel(gfx, 'player', mon, hp, dx, expFrac);
}

/** Row of 6 party indicator crystals (trainer battle intro). */
export function drawPartyBalls(gfx: Gfx, side: Side, team: readonly ShadowMon[], dx: number): void {
  const hud = HUD[side];
  const y = side === 'enemy' ? hud.y + 14 : hud.y + 24;
  const x0 = (side === 'enemy' ? hud.x + 12 : hud.x + 20) + dx;
  gfx.drawWindow(x0 - 6, y - 6, 80, 20, 'dark');
  for (let i = 0; i < 6; i++) {
    const m = team[i];
    const id = !m ? 'party_ball_empty' : m.hp <= 0 ? 'party_ball_fainted' : m.status ? 'party_ball_status' : 'party_ball';
    gfx.drawBitmap(icon(id), x0 + i * 12, y);
  }
}

export interface LevelUpView {
  before: Stats;
  after: Stats;
  /** 'delta' shows +gains, 'total' the new values. */
  phase: 'delta' | 'total';
}

const STAT_ORDER: readonly StatId[] = ['hp', 'atk', 'def', 'mag', 'res', 'spd'];

export function drawLevelUp(gfx: Gfx, v: LevelUpView): void {
  const x = 148;
  const y = 4;
  const w = 88;
  gfx.drawWindow(x, y, w, STAT_ORDER.length * gfx.lineHeight + 10);
  STAT_ORDER.forEach((stat, i) => {
    const rowY = y + 5 + i * gfx.lineHeight;
    gfx.drawText(STAT_LABELS[stat], x + 9, rowY);
    const value = v.phase === 'delta' ? `+${v.after[stat] - v.before[stat]}` : String(v.after[stat]);
    gfx.drawText(value, x + w - 9, rowY, { align: 'right', color: v.phase === 'delta' ? '#c04030' : COLORS.text });
  });
}
