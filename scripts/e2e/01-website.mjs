import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const name = 'website: distinguish a touch-capable iPad from a Mac with the same Safari identity';

export async function run(h) {
  for (const points of [5, 0]) {
    const page = await h.browser.newPage({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Safari/605.1.15' });
    try {
      await page.addInitScript((value) => Object.defineProperty(navigator, 'maxTouchPoints', { value }), points);
      await page.goto(pathToFileURL(resolve('website/index.html')).href);
      const link = await page.locator('#primary-download').getAttribute('href');
      if (points ? link !== '#download' : !link?.endsWith('/Wildlinge-macos-arm64.dmg')) {
        throw new Error(`Unexpected download for Macintosh with ${points} touch points: ${link}`);
      }
      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      if (!/^https?:\/\//.test(image)) throw new Error(`Expected an absolute image URL, got ${image}`);
    } finally {
      await page.close();
    }
  }
}
