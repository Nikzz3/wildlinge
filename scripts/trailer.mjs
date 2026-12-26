/**
 * Films the trailer: node scripts/trailer.mjs → out/trailer/wildlinge-trailer.mp4 (1080p60, needs ffmpeg).
 *   node scripts/trailer.mjs stills 60 420 …   single frames → out/trailer/stills/
 *   node scripts/trailer.mjs stills every 60   one frame per second
 *   node scripts/trailer.mjs join              encode the pieces of an earlier (interrupted) run again
 *   node scripts/trailer.mjs audio [tag]       only music + sound effects, joined to the existing picture
 *                                              (with a tag → wildlinge-trailer-<tag>.mp4, the untagged file stays)
 *   node scripts/trailer.mjs video [shot …]    only the picture; with shot names, only the pieces that contain them
 * Shots: scripts/trailer/shots.ts, camera: stage.ts, music: score.ts.
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const [mode = 'all', ...args] = process.argv.slice(2);
if (!['all', 'stills', 'video', 'join', 'audio'].includes(mode)) {
  console.error(`Unknown trailer command "${mode}". Use all, stills, video, join or audio.`);
  process.exit(1);
}

const OUT = 'out/trailer';
/** Browser pages filming at once; each one needs about 1 GB with its encoder. */
const WORKERS = 2;
mkdirSync(`${OUT}/stills`, { recursive: true });

/**
 * The overworld renderer is written for 240x160 with the player in the middle. For the film only, these replacements
 * widen it and let the camera go anywhere. The build fails if the game's source no longer matches.
 */
const PATCHES = {
  'src/overworld/render.ts': [
    ['const COLS = 16;', 'const COLS = 27;'],
    ['const ROWS = 11;', 'const ROWS = 18;'],
    ['const camX = indoor', 'const camX = (ow as any).camera ? (ow as any).camera.x : indoor'],
    ['const camY = indoor', 'const camY = (ow as any).camera ? (ow as any).camera.y : indoor'],
  ],
  'src/overworld/atmosphere.ts': [
    ['gfx.drawBitmap(edges, 0, 0,', 'if (false) gfx.drawBitmap(edges, 0, 0,'],
    ['snow ? 55 : forest ? 24 : cave ? 14 : 10', 'snow ? 190 : forest ? 84 : cave ? 50 : 36'],
    ['Math.floor(256 * hash(i, 31)', 'Math.floor(512 * hash(i, 31)'],
    ['Math.floor(256 * hash(i, 33)', 'Math.floor(512 * hash(i, 33)'],
    ['(i % 2 ? 1 : 0.72)) & 255) - 8;\n    const y', '(i % 2 ? 1 : 0.72)) & 511) - 8;\n    const y'],
    ['(i % 2 ? 1 : 0.72)) & 255) - 8;\n    const size', '(i % 2 ? 1 : 0.72)) & 511) - 8;\n    const size'],
  ],
};
const widescreen = {
  name: 'widescreen',
  setup(b) {
    b.onLoad({ filter: /src\/overworld\/(render|atmosphere)\.ts$/ }, ({ path }) => {
      let contents = readFileSync(path, 'utf8');
      const key = Object.keys(PATCHES).find((k) => path.endsWith(k));
      for (const [from, to] of PATCHES[key]) {
        if (contents.split(from).length !== 2) throw new Error(`trailer patch does not match ${key}: ${from}`);
        contents = contents.replace(from, to);
      }
      return { contents, loader: 'ts' };
    });
  },
};
const bundle = await build({ entryPoints: ['scripts/trailer/page.ts'], bundle: true, format: 'iife', target: 'es2022', write: false, plugins: [widescreen] });

const jobs = [];
let sounds = null;
const server = createServer(async (req, res) => {
  if (req.method === 'POST') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    if (req.url === '/sounds') sounds = body;
    else {
      const { stdin } = jobs[Number(req.url.split('/')[2])];
      if (!stdin.write(body)) await once(stdin, 'drain');
    }
    return res.end();
  }
  if (req.url === '/page.js') return res.setHeader('content-type', 'text/javascript').end(bundle.outputFiles[0].text);
  res.setHeader('content-type', 'text/html').end('<!doctype html><meta charset="utf-8"><script src="/page.js"></script>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch();
async function open() {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[page]', e.stack || e));
  page.on('console', (m) => m.type() === 'error' && console.error('[page]', m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  return page;
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'pipe'] });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
}

async function stills(args) {
  const first = await open();
  const total = await first.evaluate(() => window.trailer.total);
  const frames = (args[0] === 'every' ? Array.from({ length: Math.ceil(total / args[1]) }, (_, i) => i * Number(args[1])) : args.map(Number)).sort((a, b) => a - b);
  // neighbouring frames share a page: each one films its shots from their first frame
  const size = Math.ceil(frames.length / WORKERS);
  await Promise.all(Array.from({ length: Math.ceil(frames.length / size) }, async (_, i) => {
    const page = i === 0 ? first : await open();
    for (const f of frames.slice(i * size, (i + 1) * size)) {
      const url = await page.evaluate((n) => window.trailer.still(n), f);
      writeFileSync(`${OUT}/stills/${String(f).padStart(5, '0')}.png`, Buffer.from(url.split(',')[1], 'base64'));
    }
  }));
  console.log(`${frames.length} stills in ${OUT}/stills`);
}

async function video(names) {
  const free = Number(readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1]) / 2 ** 20;
  if (free < WORKERS + 1.5) throw new Error(`only ${free.toFixed(1)} GB of memory available, not starting the render`);
  const first = await open();
  const { total, cuts, shots } = await first.evaluate(() => ({ total: window.trailer.total, cuts: window.trailer.cuts, shots: window.trailer.shots }));
  await first.close();
  // one piece per stretch between hard cuts, at least two seconds long
  const starts = [0];
  for (const c of cuts) if (c - starts.at(-1) >= 120 && total - c >= 120) starts.push(c);
  const pieces = starts.map((from, i) => ({ from, to: starts[i + 1] ?? total, file: `${OUT}/part-${String(i).padStart(2, '0')}.mkv` }));
  const wanted = names.map((n) => shots.find((s) => s.name === n) ?? (() => { throw new Error(`no shot "${n}"`); })());
  const changed = (p) => !wanted.length || wanted.some((s) => s.start < p.to && s.start + s.frames > p.from);
  const queue = pieces.map((p, i) => ({ ...p, i })).filter(changed).sort((a, b) => b.to - b.from - (a.to - a.from));
  const work = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const page = await open(); // a fresh page per piece gives the memory back
      const enc = spawn('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1920x1080', '-r', '60', '-i', '-',
        '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', '-threads', '2', p.file,
      ], { stdio: ['pipe', 'inherit', 'inherit'] });
      jobs[p.i] = enc;
      await page.evaluate(([a, b, i]) => window.trailer.film(a, b, i), [p.from, p.to, p.i]);
      await page.close();
      enc.stdin.end();
      const [code] = await once(enc, 'close');
      if (code !== 0) throw new Error(`encoding ${p.file} failed`);
      console.log(`frames ${p.from}–${p.to} done`);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, work));
  writeFileSync(`${OUT}/parts.txt`, pieces.map((p) => `file '${p.file.split('/').pop()}'`).join('\n'));
  join();
}

/** The filmed pieces → video.mp4. */
function join() {
  ffmpeg([
    '-f', 'concat', '-i', `${OUT}/parts.txt`, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-profile:v', 'high', '-g', '30', '-bf', '2', '-threads', '4',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', `${OUT}/video.mp4`,
  ]);
}

async function audio(tag) {
  const page = await open();
  const n = await page.evaluate(() => window.trailer.sounds());
  writeFileSync(`${OUT}/sounds.f32`, sounds);
  console.log(`${n} sound effects`);
  const r = spawnSync('npx', ['tsx', 'scripts/trailer/score.ts', `${OUT}/sounds.f32`, `${OUT}/mix.wav`], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('score failed');
  // YouTube plays at -14 LUFS; one plain gain keeps the dynamics, the limiter only catches the tallest peaks
  const probe = spawnSync('ffmpeg', ['-hide_banner', '-i', `${OUT}/mix.wav`, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const read = (name) => Number(probe.stderr.slice(probe.stderr.lastIndexOf('Summary:')).match(new RegExp(`${name}:\\s+(-?[\\d.]+)`))[1]);
  const gain = -14 - read('I');
  console.log(`mix ${read('I')} LUFS, peak ${read('Peak')} dBTP, gain ${gain.toFixed(1)} dB`);
  ffmpeg(['-i', `${OUT}/mix.wav`, '-af', `aresample=192000,volume=${gain}dB,alimiter=limit=0.82:attack=2:release=60:level=false,aresample=48000`, '-c:a', 'pcm_s16le', `${OUT}/audio${tag}.wav`]);
}

const tag = mode === 'audio' && args[0] ? `-${args[0]}` : '';
try {
  if (mode === 'stills') await stills(args);
  if (mode === 'video' || mode === 'all') await video(args);
  if (mode === 'join') join();
  if (mode === 'audio' || mode === 'all') await audio(tag);
  if (mode !== 'stills' && existsSync(`${OUT}/video.mp4`) && existsSync(`${OUT}/audio${tag}.wav`)) {
    ffmpeg([
      '-i', `${OUT}/video.mp4`, '-i', `${OUT}/audio${tag}.wav`, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '384k',
      '-movflags', '+faststart', '-shortest', `${OUT}/wildlinge-trailer${tag}.mp4`,
    ]);
    console.log(`${OUT}/wildlinge-trailer${tag}.mp4`);
  }
} finally {
  await browser.close();
  server.close();
}
