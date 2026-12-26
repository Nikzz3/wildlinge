import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('the download site shows the game version, links to each release asset and starts the game', async ({ page }) => {
  // Use the assembled files with web URLs so the site fetches version.json as it does in production.
  const origin = 'https://wildlinge.test';
  await page.route(`${origin}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({ path: `_site${pathname}${pathname.endsWith('/') ? 'index.html' : ''}` });
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin);

  const { version } = JSON.parse(readFileSync('dist/version.json', 'utf8'));
  if (process.env.WILDLINGE_VERSION) expect(version).toBe(process.env.WILDLINGE_VERSION);
  await expect(page.locator('[data-version]')).toHaveText([`Version ${version}`, `Version ${version}`]);
  const downloads = 'https://github.com/Nikzz3/wildlinge/releases/latest/download';
  const platform = (os) => page.locator(`[data-os="${os}"] a`);
  await expect(platform('windows')).toHaveAttribute('href', `${downloads}/Wildlinge-windows-x64.zip`);
  await expect(platform('mac').filter({ hasNotText: 'Intel' })).toHaveAttribute('href', `${downloads}/Wildlinge-macos-arm64.dmg`);
  await expect(platform('mac').filter({ hasText: 'Intel' })).toHaveAttribute('href', `${downloads}/Wildlinge-macos-x64.dmg`);
  await expect(platform('linux')).toHaveAttribute('href', `${downloads}/Wildlinge-linux-x64.AppImage`);

  await page.getByRole('link', { name: 'Im Browser spielen' }).click();
  await expect(page).toHaveURL(`${origin}/play/`);
  await expect.poll(() => page.evaluate(() => window.__game?.top())).toBe('title');
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errors).toEqual([]);
});
