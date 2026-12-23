/**
 * Repeatable pictures and film of a build. The same command on two builds gives matching frames.
 *   node scripts/render-capture.mjs survey <out dir> [place …]   one PNG per place (default: all)
 * Options: --dist <dir> (default dist), --query <extra query>, --size 1920x1080, --dpr 1, --touch
 */
import { mkdirSync } from 'node:fs';
import { goTo, openGame, PLACES } from './lib/capture.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args.splice(i, 1).length > 0;
};
const [width, height] = option('size', '1920x1080').split('x').map(Number);
const extra = option('query', '');
const opts = { dist: option('dist', 'dist'), query: `manual=1${extra ? `&${extra}` : ''}`, width, height, dpr: Number(option('dpr', 1)), touch: flag('touch') };
const [mode, out, ...names] = args;
mkdirSync(out, { recursive: true });

if (mode === 'survey') {
  const game = await openGame(opts);
  for (const name of names.length ? names : Object.keys(PLACES)) {
    await game.page.reload();
    await game.page.waitForFunction(() => !!window.__game);
    await goTo(game, name);
    await game.shot(`${out}/${name}.png`);
    const errors = await game.run('return g.errors.slice()');
    if (errors.length) console.error(name, errors);
  }
  await game.close();
}
