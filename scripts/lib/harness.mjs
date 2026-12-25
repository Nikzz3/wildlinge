/** Playwright harness: launches the built game (dist/) in headless Chromium and exposes helpers. */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { GPU_ARGS } from './capture.mjs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * @param {{ query?: string, headless?: boolean, silent?: boolean }} [opts] query defaults to 'test=1&manual=1&paint=8'
 * (painting every frame is most of the suite's CPU time; shot() always paints first)
 * silent: no Web Audio, so nothing is synthesised (the game then plays on without sound, as in browsers without it)
 * E2E_GFX=0…3 lights the world in every scenario, on the real GPU (Linux); without it software browsers draw it flat.
 * run(code): evaluates an async function body in the page (window.__game is available as __game) and returns its result.
 * shot(file): screenshot of the 240x160 canvas at 3x.
 * log(line): a note printed under the scenario's result (scenarios run side by side, so not straight to the console).
 */
export async function launch({ query = 'test=1&manual=1&paint=8', headless = true, silent = false } = {}) {
  const level = process.env.E2E_GFX;
  if (level && !query.includes('gfx=')) query += `&gfx=${level}`;
  const browser = await chromium.launch(level ? { headless, channel: 'chromium', args: GPU_ARGS } : { headless });
  const context = await browser.newContext({ viewport: { width: 720, height: 480 }, bypassCSP: true });
  if (silent) await context.addInitScript(() => delete window.AudioContext);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(pathToFileURL(resolve('dist/index.html')).href + '?' + query);
  await page.waitForFunction(() => !!window.__game);
  const run = (code) => page.evaluate(`(async () => { const g = window.__game; ${code} })()`);
  const shot = async (file) => {
    mkdirSync(dirname(file), { recursive: true });
    await page.evaluate(() => window.__game.game.render());
    await page.locator('canvas').screenshot({ path: file });
    return file;
  };
  const allErrors = async () => [...errors, ...(await page.evaluate(() => window.__game.errors.slice()))];
  const notes = [];
  const log = (line) => notes.push(line);
  return { browser, page, run, shot, log, notes, allErrors, close: () => browser.close() };
}
