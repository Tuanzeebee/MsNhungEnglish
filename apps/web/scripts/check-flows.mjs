// Where people land after signing in, against scripts/mock-api.mjs: node apps/web/scripts/check-flows.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:3100';
const browser = await chromium.launch({ channel: 'chrome' });
const at = (page) => new URL(page.url()).pathname + new URL(page.url()).search;

async function step(name, run) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    await run(await context.newPage(), context);
    console.log('ok  ', name);
  } catch (e) {
    process.exitCode = 1;
    console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join('\n     '));
  }
  await context.close();
}
async function signIn(page, who, query = '') {
  await page.goto(`${base}/dang-nhap${query}`, { waitUntil: 'networkidle' });
  await page.fill('input[type=email]', `${who}@example.com`);
  await page.fill('input[type=password]', 'mat-khau-mau');
  await Promise.all([
    page.waitForURL((u) => u.pathname !== '/dang-nhap'),
    page.press('input[type=password]', 'Enter'),
  ]);
  await page.waitForLoadState('networkidle');
}

await step('guest: / is the landing page', async (page) => {
  await page.goto(base, { waitUntil: 'networkidle' });
  assert.equal(at(page), '/');
});
await step('student: signs in to /hoc, / goes there too, landing at /gioi-thieu', async (page) => {
  await signIn(page, 'hocsinh');
  assert.equal(at(page), '/hoc');
  await page.goto(base, { waitUntil: 'networkidle' });
  assert.equal(at(page), '/hoc');
  await page.goto(`${base}/gioi-thieu`, { waitUntil: 'networkidle' });
  assert.equal(at(page), '/gioi-thieu');
  await page.getByRole('link', { name: 'Vào học' }).first().waitFor();
});
await step('?next= wins, for students and teachers', async (page) => {
  await signIn(page, 'hocsinh', '?next=/phong-thi');
  assert.equal(at(page), '/phong-thi');
  await signIn(page, 'co', '?next=/tu-vung');
  assert.equal(at(page), '/tu-vung');
});
await step(
  'teacher: signs in to /quan-tri, / goes there, /hoc shows the student view',
  async (page) => {
    await signIn(page, 'co');
    assert.equal(at(page), '/quan-tri');
    await page.goto(base);
    await page.waitForURL('**/quan-tri');
    await page.goto(`${base}/hoc`, { waitUntil: 'networkidle' });
    assert.equal(at(page), '/hoc');
  },
);
await step('dead session cookie: no redirect loop, offers to sign in', async (page, context) => {
  await context.addCookies([{ name: 'refresh_token', value: 'dead', url: base }]);
  await page.goto(base, { waitUntil: 'networkidle' });
  assert.equal(new URL(page.url()).pathname, '/hoc');
  await page.getByRole('heading', { name: 'Đăng nhập để vào học' }).waitFor();
});
await step(
  'theme: kept across reloads without a flash, Atlas again after signing out',
  async (page) => {
    await signIn(page, 'hocsinh');
    await page.click('.app-avatar');
    await page.getByRole('button', { name: 'Giao diện và hình nền' }).click();
    await page.getByRole('button', { name: /^Orbit/ }).click();
    await page.getByRole('button', { name: 'Cá voi' }).click();
    await page.waitForLoadState('networkidle');
    // Record every theme the page has had from its first paint on.
    await page.addInitScript(() => {
      window.seen = [];
      const look = () => {
        const app = document.getElementById('app');
        if (app && document.querySelector('.app-bg'))
          window.seen.push(`${app.dataset.theme}/${app.dataset.bg}`);
      };
      new MutationObserver(look).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
      });
    });
    await page.goto(`${base}/phong-thi`, { waitUntil: 'networkidle' });
    assert.deepEqual(await page.evaluate(() => [...new Set(window.seen)]), ['orbit/whale']);
    await page.click('.app-avatar');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await page.waitForURL(base + '/');
    await page.goto(`${base}/phong-thi`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#app').getAttribute('data-theme'), 'atlas');
  },
);
await browser.close();
