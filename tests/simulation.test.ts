import { expect, it } from 'vitest';
import { chapter1, chapter2, chapter3, chapter4, newRun } from '../scripts/lib/chapters';
import { fight, Tally } from '../scripts/lib/sim';
import { createCreature } from '../src/creature';

it.each([0, 1])('uses the last legal zero-score move before Struggle (%i EN left)', (pp) => {
  const { s, rng } = newRun('sproessli', 7);
  const lead = s.party[0]!;
  lead.moves = [{ id: 'stupser', pp: 0 }, { id: 'brummbass', pp }];
  const outcome = fight(s, { kind: 'wild', enemy: [createCreature('chaeferli', 2, rng)] }, rng);
  expect(lead.moves[1]!.pp).toBe(0);
  expect(['win', 'lose']).toContain(outcome);
});

it('plays the chapter 4 seed that exhausted Steimandli against Luca with both story gifts', () => {
  const { s, rng } = newRun('sproessli', 3000);
  const opts = { wild: 8, catch: true };
  chapter1(s, rng, new Tally(), { ...opts, wild: 6 });
  chapter2(s, rng, new Tally(), opts);
  expect(s.party.at(-1)?.metLevel).toBe(15);
  chapter3(s, rng, new Tally(), opts);
  expect(s.party.at(-1)?.metLevel).toBe(24);
  const tally = new Tally();
  chapter4(s, rng, tally, opts);
  expect(tally.rows.has('pfad4_luca')).toBe(true);
});
