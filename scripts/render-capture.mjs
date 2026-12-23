/**
 * Repeatable pictures and film of a build. The same command on two builds gives matching frames.
 *   node scripts/render-capture.mjs survey <out dir> [place …]   one PNG per place (default: all)
 *   node scripts/render-capture.mjs stills <out dir> <prefix>    the four comparison pictures, <prefix>-1.png …
 *   node scripts/render-capture.mjs film <out dir>/<name>.mp4 [piece …]   about 14 seconds of play, 60 fps, H.264 (needs ffmpeg)
 * Options: --dist <dir> (default dist), --query <extra query>, --size 1920x1080, --dpr 1, --touch
 */
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname } from 'node:path';
import { FILM, goTo, openGame, PLACES } from './lib/capture.mjs';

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
mkdirSync(mode === 'film' ? dirname(out) : out, { recursive: true });

/** The comparison pictures: light under trees, reflections, glow in the dark, a battle. */
const STILLS = ['wald', 'seewil_pier', 'hoehle', 'angriff_feuer'];

if (mode === 'survey' || mode === 'stills') {
  const prefix = mode === 'stills' ? names.splice(0, 1, ...STILLS)[0] : null;
  const game = await openGame(opts);
  for (const name of names.length ? names : Object.keys(PLACES)) {
    await game.page.reload();
    await game.page.waitForFunction(() => !!window.__game);
    await goTo(game, name);
    await game.shot(prefix ? `${out}/${prefix}-${STILLS.indexOf(name) + 1}.png` : `${out}/${name}.png`);
    const errors = await game.run('return g.errors.slice()');
    if (errors.length) console.error(name, errors);
  }
  await game.close();
}

if (mode === 'film') {
  const ffmpeg = spawn('ffmpeg', [
    '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-r', '60', '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-threads', '4',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const game = await openGame(opts);
  const cdp = await game.page.context().newCDPSession(game.page);
  let count = 0;
  for (const piece of FILM.filter((p) => !names.length || names.includes(p.name))) {
    await game.page.reload();
    await game.page.waitForFunction(() => !!window.__game);
    await goTo(game, piece.name);
    for (let f = 0; f < piece.frames; f++) {
      await game.page.evaluate(async (keys) => {
        for (const k of keys) window.__game[k[0] === '+' ? 'down' : 'up'](k.slice(1));
        await window.__game.advance(1);
        await new Promise(requestAnimationFrame);
      }, (piece.keys[f] ?? '').split(' ').filter(Boolean));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      if (!ffmpeg.stdin.write(Buffer.from(data, 'base64'))) await once(ffmpeg.stdin, 'drain');
      count++;
    }
  }
  await game.close();
  ffmpeg.stdin.end();
  const [code] = await once(ffmpeg, 'close');
  if (code !== 0) throw new Error(`ffmpeg ended with code ${code}`);
  console.log(`${count} frames → ${out}`);
}
