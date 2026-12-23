/**
 * Repeatable pictures of the built game: fixed clock and seed, frames advanced by hand, real GPU.
 * Used by scripts/render-capture.mjs (pictures, film) and scripts/render-bench.mjs (timings).
 */
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Without these flags headless Chromium draws WebGL in software. */
export const GPU_ARGS = ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'];

export async function openGame({ dist = 'dist', query = 'manual=1', width = 1920, height = 1080, dpr = 1, touch = false } = {}) {
  const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, bypassCSP: true });
  // the game seeds its random numbers from the clock
  await context.addInitScript(() => {
    Date.now = () => 1_700_000_012_345;
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('[page]', e.stack || e));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.error('[page]', m.text()));
  await page.goto(`${pathToFileURL(resolve(dist, 'index.html')).href}?${query}`);
  await page.waitForFunction(() => !!window.__game);
  const run = (code) => page.evaluate(`(async () => { const g = window.__game; ${code} })()`);
  const shot = async (path) => {
    // the same moment drawn a few times: haze gathers over several frames, and the compositor shows the last for certain
    await page.evaluate(async () => {
      for (let i = 0; i < 24; i++) {
        window.__game.game.render();
        await new Promise(requestAnimationFrame);
      }
    });
    return page.screenshot({ path });
  };
  return { browser, page, run, shot, close: () => browser.close() };
}

/** Page helpers for the places below: `place` puts the player on a map, `fight` runs a battle up to its command menu. */
const HELPERS = `
  const place = async (map, x, y, facing = 'down', wait = 150) => {
    if (!g.state.party.length) g.newGame({ starter: 'zuendli', level: 24 });
    for (const f of ['chapter1_done', 'chapter2_done', 'chapter3_done', 'rival4_done']) g.flag(f);
    g.warp(map, x, y, facing);
    await g.advance(wait);
  };
  const fight = async (background, foe, wait = 260) => {
    if (!g.state.party.length) g.newGame({ starter: 'zuendli', level: 24 });
    g.give(foe, 22);
    void g.battle({ kind: 'wild', enemy: [g.state.party.pop()], background });
    await g.advance(wait);
    for (let i = 0; i < 4; i++) await g.tap('a');
    await g.advance(170);
  };
  /** Chooses \`move\` and stops \`frames\` after its first spark. */
  const attack = async (background, foe, move, frames) => {
    g.newGame({ starter: 'zuendli', level: 40 });
    Object.assign(g.state.party[0].moves[0], { id: move, pp: 20 });
    await fight(background, foe);
    await g.tap('a');
    await g.advance(20);
    await g.tap('a');
    const battle = g.game.stack.at(-1);
    for (let i = 0; i < 600 && !battle.effects.length; i++) await g.advance(1);
    for (let i = 0; i < frames; i++) await g.advance(1);
  };
`;

/** Every kind of place, battle and screen in the game. */
export const PLACES = {
  title: `await g.advance(260);`,
  moosbach: `await place('moosbach', 11, 12);`,
  moosbach_pond: `await place('moosbach', 15, 13);`,
  pfad1_pond: `await place('pfad_1', 5, 14, 'left');`,
  kieselstadt: `await place('kieselstadt', 12, 8);`,
  pfad2_bridge: `await place('pfad_2', 25, 10, 'right');`,
  wald: `await place('fluesterwald', 11, 16);`,
  wald_pond: `await place('fluesterwald', 7, 12, 'left');`,
  seewil: `await place('seewil', 15, 8);`,
  seewil_pier: `await place('seewil', 20, 15);`,
  pfad3: `await place('pfad_3', 12, 26, 'right');`,
  ausruf: `await place('fluesterwald', 11, 16); g.game.stack[0].player.emote = { kind: 'exclaim', frames: 400 }; await g.advance(5);`,
  hoehle: `await place('glimmerhoehle_1', 11, 12, 'up');`,
  hoehle2: `await place('glimmerhoehle_2', 6, 9);`,
  funkenstadt: `await place('funkenstadt', 14, 9);`,
  funkenstadt_brunnen: `await place('funkenstadt', 14, 14, 'up');`,
  funkenwerk: `await place('funken_werk', 5, 5);`,
  pfad4: `await place('pfad_4', 12, 11);`,
  frostalp: `await place('frostalp', 12, 9);`,
  frostalp_lake: `await place('frostalp', 7, 18, 'up');`,
  gipfelpfad: `await place('gipfelpfad', 11, 12);`,
  gipfelhorn: `await place('gipfelhorn', 10, 6, 'up');`,
  haus: `await place('player_house', 4, 4);`,
  labor: `await place('arven_lab', 5, 5);`,
  heilstation: `await place('kiesel_center', 5, 5);`,
  laden: `await place('kiesel_shop', 4, 4);`,
  halle1: `await place('kiesel_hall', 5, 4);`,
  halle2: `await place('seewil_hall', 5, 6);`,
  halle3: `await place('funken_hall', 5, 5);`,
  halle4: `await place('frostalp_hall', 5, 5);`,
  kampf_wiese: `await fight('grass', 'glutbock');`,
  kampf_wald: `await fight('forest', 'farnwicht');`,
  kampf_see: `await fight('water', 'seefuerst');`,
  kampf_hoehle: `await fight('cave', 'erzborst');`,
  kampf_innen: `await fight('indoor', 'munggli');`,
  kampf_halle: `await fight('hall', 'voltmarder');`,
  kampf_schnee: `await fight('snow', 'bernhardin');`,
  kampf_gipfel: `await fight('summit', 'lindglut');`,
  angriff_feuer: `await attack('grass', 'bernhardin', 'fackelzug', 18);`,
  angriff_blitz: `await attack('hall', 'seefuerst', 'kugelblitz', 26);`,
  angriff_frost: `await attack('cave', 'erdwuehler', 'eisnebel', 24);`,
  angriff_licht: `await attack('summit', 'firngeist', 'schimmer', 18);`,
  angriff_wasser: `await attack('water', 'glutbock', 'wildbach', 20);`,
  menue: `await place('moosbach', 11, 12); await g.tap('start'); await g.advance(5);`,
  dialog: `await place('moosbach', 11, 12); void g.game.ui.message('Grüezi! Die Alpenglut leuchtet heute besonders schön.'); await g.advance(120);`,
  lexikon: `await place('moosbach', 11, 12); g.state.dexSeen = ['sproessli', 'zuendli', 'munggli']; g.state.dexCaught = ['zuendli']; void g.screens.openDex(g.game); await g.advance(20);`,
  entwicklung: `g.newGame({ starter: 'zuendli', level: 24 }); void g.scenes.runEvolution(g.game, 0, 'glutbock'); await g.advance(120); for (let i = 0; i < 3; i++) await g.tap('a'); await g.advance(120);`,
  abspann: `g.newGame({ starter: 'zuendli', level: 24 }); void g.scenes.runCredits(g.game); await g.advance(180);`,
  intro: `void g.scenes.runIntro(g.game); await g.advance(200); for (let i = 0; i < 6; i++) await g.tap('a'); await g.advance(60);`,
};

/**
 * The film: pieces of real play, cut together. `start` sets up the place, `keys` presses ('+') and releases ('-')
 * buttons at a frame of the piece.
 */
export const FILM = [
  { name: 'lake', start: `await place('seewil', 13, 11, 'down', 40);`, frames: 200, keys: { 4: '+b +down', 34: '-down +right', 98: '-right', 130: '+left', 170: '-left -b' } },
  { name: 'cave', start: `await place('glimmerhoehle_1', 8, 10, 'right', 40);`, frames: 170, keys: { 4: '+right', 40: '-right +down', 84: '-down +right', 150: '-right' } },
  { name: 'dusk', start: `await place('funkenstadt', 9, 9, 'right', 40);`, frames: 130, keys: { 4: '+b +right', 100: '-right -b' } },
  { name: 'battle', start: `await fight('grass', 'bernhardin'); Object.assign(g.state.party[0].moves[0], { id: 'fackelzug', pp: 20 });`, frames: 340, keys: { 20: '+a', 22: '-a', 50: '+a', 52: '-a' } },
];

export async function goTo(game, name) {
  const code = PLACES[name] ?? FILM.find((p) => p.name === name)?.start;
  if (!code) throw new Error(`unknown place "${name}": ${Object.keys(PLACES).join(', ')}`);
  await game.run(HELPERS + code);
}
