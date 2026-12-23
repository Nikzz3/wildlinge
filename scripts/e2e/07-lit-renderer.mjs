export const name = 'lit renderer: every kind of place, battle and effect draws without errors; interface stays pixel-exact';
/** Software browsers would pick the flat renderer by themselves. */
export const query = 'test=1&manual=1&gfx=3';

/** Colour of canvas pixel (x, y) in game pixels, read right after drawing. */
const PIXELS = `
  const pixels = (list) => {
    g.game.render();
    const c = document.querySelector('canvas');
    const copy = document.createElement('canvas');
    copy.width = c.width; copy.height = c.height;
    const ctx = copy.getContext('2d');
    ctx.drawImage(c, 0, 0);
    return list.map(([x, y]) => [...ctx.getImageData((x + 0.5) * c.width / 240, (y + 0.5) * c.height / 160, 1, 1).data].slice(0, 3));
  };`;

export async function run(h) {
  const lit = await h.run('return g.game.gfx.lit');
  if (!lit) throw new Error('the lit renderer did not start');

  const flatColors = await h.run(`${PIXELS}
    g.newGame({ starter: 'zuendli', level: 24 });
    const seen = [];
    for (const [map, x, y] of [['moosbach', 11, 12], ['fluesterwald', 11, 16], ['seewil', 15, 8], ['glimmerhoehle_1', 11, 12], ['funkenstadt', 14, 9], ['frostalp', 7, 18], ['gipfelhorn', 10, 6], ['player_house', 4, 4], ['seewil_hall', 5, 6]]) {
      g.warp(map, x, y);
      await g.advance(2);
      const all = pixels([[60, 40], [120, 100], [180, 130], [100, 60]]);
      seen.push({ map, bright: all.flat().reduce((a, b) => a + b, 0) });
    }
    return seen;
  `);
  const dark = flatColors.filter((s) => s.bright < 40);
  if (dark.length) throw new Error(`black pictures: ${JSON.stringify(dark)}`);

  // a window over the lit world keeps its exact colours
  const window = await h.run(`${PIXELS}
    g.warp('moosbach', 11, 12);
    await g.advance(2);
    void g.game.ui.message('Hallo!');
    await g.advance(4);
    const [fill] = pixels([[200, 130]]);
    await g.mash();
    return fill;
  `);
  if (window.join() !== '255,248,228') throw new Error(`message window is ${window}, expected 255,248,228`);

  // every arena once, then one attack through the glow and motion passes. advance(n) draws only its last frame.
  await h.run(`
    for (const background of ['forest', 'water', 'cave', 'indoor', 'hall', 'snow', 'summit', 'grass']) {
      g.warp('moosbach', 11, 12);
      g.give('bernhardin', 20);
      void g.battle({ kind: 'wild', enemy: [g.state.party.pop()], background });
      await g.advance(80);
    }
    await g.tap('a');
    await g.advance(10);
    await g.tap('a');
    const battle = g.game.stack.at(-1);
    let drawn = 0;
    for (let i = 0; i < 40 && drawn < 6; i++) {
      await g.advance(2);
      if (battle.effects.length) drawn++;
    }
    if (!drawn) throw new Error('no battle effect was drawn');
  `);
  await h.shot('out/e2e/07-lit.png');
}
