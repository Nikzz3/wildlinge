import { deepStrictEqual } from 'node:assert';

// Each chapter runs independently. Carry over teams and inventory, with fresh HP, EN and IVs.
export function restoreTeam(end) {
  return `
    const make = ([species, level, moves]) => {
      g.give(species, level);
      const c = s.party.pop();
      c.moves = moves.split('/').map((id) => ({ id, pp: g.data.getMove(id).pp }));
      return c;
    };
    s.box = ${JSON.stringify(end.box)}.map(make);
    s.party = ${JSON.stringify(end.party)}.map(make);
    s.bag = ${JSON.stringify(end.bag)};
    s.money = ${end.money};
  `;
}

export async function checkTeam(h, expected) {
  const actual = await h.run(`
    const team = (c) => [c.species, c.level, c.moves.map((m) => m.id).join('/')];
    const { party, box, bag, money } = g.state;
    return { party: party.map(team), box: box.map(team), bag, money };
  `);
  deepStrictEqual(actual, expected);
}

export const CH1_END = {
  sproessli: {
    party: [
      ['sproessli', 13, 'stupser/brummbass/zweigschlag/saftzapfen'],
      ['chaeferli', 2, 'stupser/brummbass'],
    ],
    box: [],
    bag: { crystal: 7, potion: 1, super_potion: 2 },
    money: 4580,
  },
  zuendli: {
    party: [
      ['zuendli', 12, 'zuckfunke/jodelschall/flaemmchen/brandmal'],
      ['chaeferli', 12, 'stupser/faulhauch/gifttropfen/zweigschlag'],
    ],
    box: [],
    bag: { crystal: 7, super_potion: 2 },
    money: 2095,
  },
  biberli: {
    party: [
      ['bachbiber', 16, 'stupser/tropfenregen/spritzer/kellenschlag'],
      ['chaeferli', 2, 'stupser/brummbass'],
    ],
    box: [],
    bag: { crystal: 7, super_potion: 2 },
    money: 1648,
  },
};

export const CH2_END = {
  sproessli: {
    party: [
      ['moosdachs', 22, 'stupser/mohnduft/zweigschlag/distelhieb'],
      ['chaeferli', 2, 'stupser/brummbass'],
      ['laervli', 10, 'schauder/frechgrinsen/spukgriff/traumbann'],
      ['biberli', 15, 'brummbass/spritzer/kellenschlag/tropfenregen'],
    ],
    box: [],
    bag: { crystal: 3, super_potion: 2, revive: 2 },
    money: 10960,
  },
  zuendli: {
    party: [
      ['glutbock', 20, 'zuckfunke/jodelschall/fackelzug/brandmal'],
      ['chaeferli', 15, 'stupser/faulhauch/gifttropfen/zweigschlag'],
      ['laervli', 10, 'schauder/frechgrinsen/spukgriff/traumbann'],
      ['sproessli', 15, 'brummbass/zweigschlag/saftzapfen/mohnduft'],
    ],
    box: [],
    bag: { crystal: 3, super_potion: 2, revive: 2 },
    money: 8475,
  },
  biberli: {
    party: [
      ['bachbiber', 23, 'geroellwalze/tropfenregen/gischthieb/kellenschlag'],
      ['chaeferli', 2, 'stupser/brummbass'],
      ['laervli', 13, 'schauder/frechgrinsen/spukgriff/traumbann'],
      ['zuendli', 15, 'brandmal/jodelschall/zuckfunke/gluehstoss'],
    ],
    box: [],
    bag: { crystal: 2, super_potion: 2, revive: 2 },
    money: 8028,
  },
};

export const CH3_END = {
  sproessli: {
    party: [
      ['moosdachs', 29, 'geroellwalze/mohnduft/enzianregen/distelhieb'],
      ['laervli', 10, 'schauder/frechgrinsen/spukgriff/traumbann'],
      ['bachbiber', 17, 'pfotenwirbel/spritzer/kellenschlag/tropfenregen'],
      ['dohlerich', 20, 'bergbrise/flitzstoss/federhieb/federsalve'],
      ['stachli', 23, 'nietensalve/blechpanzer/stahlschnitt/quietschen'],
      ['guggerli', 24, 'bergbrise/flitzstoss/jodelschall/stahlschnitt'],
    ],
    box: [
      ['chaeferli', 2, 'stupser/brummbass'],
    ],
    bag: { crystal: 1, hyper_potion: 2, revive: 1, ether: 2 },
    money: 2740,
  },
  zuendli: {
    party: [
      ['glutbock', 28, 'zuckfunke/jodelschall/fackelzug/brandmal'],
      ['stinkkaefer', 20, 'saftzapfen/faulhauch/gifttropfen/zweigschlag'],
      ['sproessli', 15, 'brummbass/zweigschlag/saftzapfen/mohnduft'],
      ['dohlerich', 21, 'bergbrise/flitzstoss/federhieb/federsalve'],
      ['wuehli', 20, 'staubstrudel/pfotenwirbel/kieselstaub/kerbschnitt'],
      ['guggerli', 24, 'bergbrise/flitzstoss/jodelschall/stahlschnitt'],
    ],
    box: [
      ['laervli', 10, 'schauder/frechgrinsen/spukgriff/traumbann'],
    ],
    bag: { crystal: 6, revive: 1, ether: 2 },
    money: 2915,
  },
  biberli: {
    party: [
      ['bachbiber', 31, 'geroellwalze/wildbach/gischthieb/stahlschnitt'],
      ['chaeferli', 2, 'stupser/brummbass'],
      ['laervli', 13, 'schauder/frechgrinsen/spukgriff/traumbann'],
      ['zuendli', 15, 'brandmal/jodelschall/zuckfunke/gluehstoss'],
      ['zwitschli', 19, 'bergbrise/flitzstoss/federhieb/federsalve'],
      ['guggerli', 24, 'bergbrise/flitzstoss/jodelschall/stahlschnitt'],
    ],
    box: [],
    bag: { hyper_potion: 3, super_potion: 1, ether: 2 },
    money: 4107,
  },
};
