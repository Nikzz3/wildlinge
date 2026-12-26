/**
 * Launches the real Electron app (dev: electron/main.cjs, or a packaged binary via argv[2]),
 * checks the title scene, presence of the native save bridge and absence of runtime errors.
 * Usage: npm run build && node scripts/electron-smoke.mjs [path/to/packaged/executable]
 */
import { _electron as electron } from 'playwright';
import { mkdirSync } from 'node:fs';

const executablePath = process.argv[2];
const requireSandbox = process.env.REQUIRE_SANDBOX === '1';
const app = await electron.launch({ executablePath, args: executablePath ? [] : ['.'], chromiumSandbox: requireSandbox });
const errors = [];
try {
  // AppRun can fall back to --no-sandbox even when Playwright hasn't passed it.
  if (requireSandbox && await app.evaluate(({ app }) => app.commandLine.hasSwitch('no-sandbox'))) {
    throw new Error('AppImage started with --no-sandbox');
  }
  const win = await app.firstWindow();
  win.on('pageerror', (e) => errors.push(String(e.stack || e)));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await win.waitForFunction(() => !!window.__game, null, { timeout: 15000 });
  await win.waitForTimeout(1500);
  const info = await win.evaluate(() => ({
    top: window.__game.top(),
    native: typeof window.wildlingeNative?.readSave === 'function' && typeof window.wildlingeNative?.writeSave === 'function',
    errors: window.__game.errors.slice(),
  }));
  if (info.top !== 'title') throw new Error(`expected title scene, got ${JSON.stringify(info.top)}`);
  if (!info.native) throw new Error('native save bridge missing');
  if (info.errors.length) errors.push(...info.errors);
  mkdirSync('out/electron', { recursive: true });
  await win.screenshot({ path: 'out/electron/title.png' });
  const userData = await app.evaluate(({ app }) => app.getPath('userData'));
  console.log(`top scene: ${info.top}, userData: ${userData}`);
  if (errors.length) throw new Error(`errors:\n${errors.join('\n')}`);
  console.log('✔ electron smoke passed (screenshot: out/electron/title.png)');
} finally {
  await app.close();
}
