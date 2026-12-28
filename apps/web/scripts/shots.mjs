// Screenshots of the signed-in screens, taken against scripts/mock-api.mjs. Output: <repo>/screenshots (gitignored).
//   node apps/web/scripts/shots.mjs <prefix> <who> <theme[:background]|-> <path> [path...]
// who: guest · student · new · teacher. Env: BASE_URL (http://localhost:3100), WIDTHS (390,1440), FULL=0 = one screen.
// A path may end in ` >> css` to click that element before the picture (repeat for more clicks).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:3100';
const widths = (process.env.WIDTHS ?? '390,1440').split(',').map(Number);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../screenshots');
const [prefix, who, look, ...pages] = process.argv.slice(2);
const email = { student: 'hocsinh', new: 'moi', teacher: 'co' }[who];

const browser = await chromium.launch({ channel: 'chrome' });
for (const width of widths) {
  const context = await browser.newContext({
    viewport: { width, height: width < 700 ? 844 : 900 },
  });
  if (email) {
    await context.request.post(`${base}/api/v1/auth/login`, {
      data: { email: `${email}@example.com`, password: 'x' },
    });
    if (look !== '-') {
      const [theme, background = 'default'] = look.split(':');
      await context.request.put(`${base}/api/v1/me/look`, { data: { theme, background } });
    }
  }
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('  PAGE ERROR', e.message.slice(0, 300)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/401/.test(m.text()))
      console.log('  console', m.text().slice(0, 300));
  });
  for (const spec of pages) {
    const [url, ...clicks] = spec.split(' >> ');
    await page.goto(base + url, { waitUntil: 'networkidle' });
    for (const c of clicks) {
      await page.locator(c).first().click();
      await page.waitForTimeout(500);
    }
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 300));
    });
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    const name = [
      prefix,
      url === '/' ? 'home' : url.slice(1).replace(/[/?=&#]+/g, '_'),
      ...(clicks.length ? [`click${clicks.length}`] : []),
      ...(look === '-' ? [] : [look.replace(':', '-')]),
      width,
    ].join('-');
    await page.screenshot({
      path: path.join(out, `${name}.png`),
      fullPage: process.env.FULL !== '0',
    });
    console.log(
      `${name}.png → ${new URL(page.url()).pathname}${wide > 0 ? `  OVERFLOW ${wide}px` : ''}`,
    );
  }
  await context.close();
}
await browser.close();
