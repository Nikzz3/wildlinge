/**
 * Frame times on the real GPU, two builds measured alternately (the machine may be shared):
 *   node scripts/render-bench.mjs <name=dist[?query]> [<name=dist[?query]> …] [--places a,b] [--rounds 3] [--size 1920x1080] [--dpr 1]
 * A frame = tick + draw + reading one finished pixel back, so the time includes all GPU work and nothing overlaps.
 * The flat canvas is read through a WebGL texture: getImageData would silently move it off the GPU.
 */
import { goTo, openGame } from './lib/capture.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const places = option('places', 'moosbach,wald,seewil_pier,kampf_hoehle').split(',');
const rounds = Number(option('rounds', 3));
const [width, height] = option('size', '1920x1080').split('x').map(Number);
const dpr = Number(option('dpr', 1));
const FRAMES = 160;

const times = {};
for (let round = 0; round < rounds; round++)
  for (const arg of args) {
    const [name, target] = arg.split(/=(.*)/s);
    const [dist, query = ''] = target.split('?');
    const game = await openGame({ dist, query: `manual=1${query && `&${query}`}`, width, height, dpr });
    for (const place of places) {
      await game.page.reload();
      await game.page.waitForFunction(() => !!window.__game);
      await goTo(game, place);
      const { ms, gpu } = await game.page.evaluate(async (n) => {
        const g = window.__game.game;
        const canvas = document.querySelector('canvas');
        const own = g.gfx.gl;
        const gl = own ?? document.createElement('canvas').getContext('webgl2');
        const pixel = new Uint8Array(4);
        const fbo = gl.createFramebuffer();
        const copy = gl.createTexture();
        const finish = () => {
          if (own) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            return;
          }
          gl.bindTexture(gl.TEXTURE_2D, copy);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, copy, 0);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        };
        const timer = own && gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const next = () => new Promise(requestAnimationFrame);
        const ms = [];
        const gpu = [];
        for (let i = 0; i < n; i++) {
          await next();
          const query = timer && i % 4 === 0 ? gl.createQuery() : null;
          const start = performance.now();
          g.tick();
          if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          g.render();
          if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
          finish();
          if (i >= 40) ms.push(performance.now() - start);
          if (!query) continue;
          while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) await next();
          if (i >= 40 && !gl.getParameter(timer.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        }
        return { ms, gpu };
      }, FRAMES);
      ((times[place] ??= {})[`${name} GPU`] ??= []).push(...gpu);
      ((times[place] ??= {})[name] ??= []).push(...ms);
    }
    await game.close();
  }
const pick = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(list.length * q)];
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
console.log(`${width}×${height} @${dpr}, ${rounds} rounds of ${FRAMES - 40} frames`);
for (const [place, byName] of Object.entries(times))
  for (const [name, list] of Object.entries(byName)) if (list.length) console.log(`${place.padEnd(14)} ${name.padEnd(12)} mean ${mean(list).toFixed(2)} ms   median ${pick(list, 0.5).toFixed(2)}   95 % ${pick(list, 0.95).toFixed(2)}`);
