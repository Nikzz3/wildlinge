/**
 * Assembles the download website into _site/: website/ + the browser build of the game under play/
 * + version.json (read by website/main.js; the version comes from the game build). Used by CI and for manual deploys.
 * Usage: npm run site
 */
import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('dist/version.json', 'utf8'));
const origin = process.env.SITE_ORIGIN || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`);
const commit = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GITHUB_SHA || gitHead();

function gitHead() {
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

rmSync('_site', { recursive: true, force: true });
cpSync('website', '_site', { recursive: true, filter: (src) => !/(Dockerfile|Caddyfile)$/.test(src) });
// The standalone HTML preview stays silent. The assembled website shares the game's synth.
await build({
  entryPoints: ['website/main.js'],
  inject: ['src/audio/index.ts'],
  bundle: true,
  minify: true,
  outfile: '_site/main.js',
});
mkdirSync('_site/play');
for (const f of ['index.html', 'game.js', 'icon.png']) cpSync(`dist/${f}`, `_site/play/${f}`);
writeFileSync('_site/version.json', JSON.stringify({ version, commit }));

// Cloudflare caches .css/.js for hours while HTML is always fresh, so new HTML would run against
// old styles/scripts after a deploy. Versioned URLs make every deploy fetch matching assets.
const v = commit.slice(0, 12);
for (const [html, assets] of [['_site/index.html', ['style.css', 'main.js']], ['_site/play/index.html', ['game.js']]]) {
  let src = readFileSync(html, 'utf8');
  if (html === '_site/index.html' && origin) {
    const image = new URL('/assets/title.png', origin);
    if (!['http:', 'https:'].includes(image.protocol) || image.username || image.password) throw new Error('Invalid public site origin');
    const tag = /(<meta property="og:image" content=")[^"]+"/;
    if (!tag.test(src)) throw new Error('Missing og:image');
    src = src.replace(tag, `$1${image.href}"`);
  }
  for (const a of assets) {
    const ref = `"${a}"`;
    if (!src.includes(ref)) throw new Error(`${html}: no reference to ${a}`);
    src = src.replaceAll(ref, `"${a}?v=${v}"`);
  }
  writeFileSync(html, src);
}
console.log(`assembled _site/ (v${version})`);
