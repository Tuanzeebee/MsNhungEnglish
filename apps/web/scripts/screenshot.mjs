// Full-page screenshots of the public pages at 390px (mobile) and 1440px (desktop).
// Uses the installed Google Chrome (no browser download). Output: <repo>/screenshots/*.png (gitignored).
//   pnpm --filter web screenshot                 # against http://localhost:3000
//   BASE_URL=http://localhost:3100 pnpm --filter web screenshot
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../screenshots');
const pages = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      '/',
      '/phong-thi',
      '/tu-vung',
      '/lam-bai/1',
      '/dang-nhap',
      '/dang-ky',
      '/chinh-sach-bao-mat',
      '/quan-tri',
    ];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
for (const width of [390, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  for (const p of pages) {
    await page.goto(base + p, { waitUntil: 'networkidle' });
    // Scroll through the page so lazy-loaded images load before the full-page capture.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 150));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 400));
    });
    await page.waitForLoadState('networkidle');
    const file = path.join(
      out,
      `${p === '/' ? 'home' : p.slice(1).replaceAll('/', '_')}-${width}.png`,
    );
    await page.screenshot({ path: file, fullPage: true });
    console.log(file);
  }
  await page.close();
}
await browser.close();
