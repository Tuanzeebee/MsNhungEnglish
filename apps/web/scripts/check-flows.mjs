// Needs a freshly started mock-api.mjs (the new account must have no known words).
// Where people land after signing in, against scripts/mock-api.mjs: node apps/web/scripts/check-flows.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:3100';
const browser = await chromium.launch({ channel: 'chrome' });
const at = (page) => new URL(page.url()).pathname + new URL(page.url()).search;

// Not 'networkidle': in a production build Chrome keeps prefetches answered from its cache open for about 28 s.
const settle = async (page) => {
  await page.waitForLoadState();
  await page.waitForTimeout(1500);
};
const open = async (page, url) => {
  await page.goto(url);
  await settle(page);
};

async function step(name, run) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    let crashed = false;
    page.on('crash', () => (crashed = true));
    await run(page, context);
    assert.ok(!crashed, 'the tab crashed');
    console.log('ok  ', name);
  } catch (e) {
    process.exitCode = 1;
    console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join('\n     '));
  }
  await context.close();
}
async function signIn(page, who, query = '') {
  await open(page, `${base}/dang-nhap${query}`);
  await page.fill('input[type=email]', `${who}@example.com`);
  await page.fill('input[type=password]', 'mat-khau-mau');
  await Promise.all([
    page.waitForURL((u) => u.pathname !== '/dang-nhap'),
    page.press('input[type=password]', 'Enter'),
  ]);
  await settle(page);
}

await step('guest: / is the landing page', async (page) => {
  await open(page, base);
  assert.equal(at(page), '/');
});
await step('student: signs in to /hoc, / goes there too, landing at /gioi-thieu', async (page) => {
  await signIn(page, 'hocsinh');
  assert.equal(at(page), '/hoc');
  await open(page, base);
  assert.equal(at(page), '/hoc');
  await open(page, `${base}/gioi-thieu`);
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
    await open(page, `${base}/hoc`);
    assert.equal(at(page), '/hoc');
  },
);
await step('dead session cookie: no redirect loop, offers to sign in', async (page, context) => {
  await context.addCookies([{ name: 'refresh_token', value: 'dead', url: base }]);
  await open(page, base);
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
    await settle(page);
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
    await open(page, `${base}/phong-thi`);
    assert.deepEqual(await page.evaluate(() => [...new Set(window.seen)]), ['orbit/whale']);
    await page.click('.app-avatar');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await page.waitForURL(base + '/');
    await open(page, `${base}/phong-thi`);
    assert.equal(await page.locator('#app').getAttribute('data-theme'), 'atlas');
  },
);
await step(
  'flashcards: rate, undo, study the hard ones again, kept after a reload',
  async (page) => {
    await signIn(page, 'moi', '?next=/tu-vung');
    const card = page.locator('.flip');
    const wait = () => settle(page);
    const total = Number((await page.getByText(/^Thẻ 1 \/ /).textContent()).match(/\/ (\d+)/)[1]);
    await page.keyboard.press(' ');
    await page.locator('.flip.is-flipped').waitFor();
    await page.keyboard.press('ArrowRight');
    await page.getByText(/^Thẻ 2 /).waitFor();
    await page.getByRole('button', { name: 'Quay lại thẻ trước' }).click();
    await page.getByText(/^Thẻ 1 /).waitFor();
    await page.getByText(`Đã thuộc 0/${total}`).waitFor();
    // Swipe left, then right.
    const box = await card.boundingBox();
    for (const to of [-150, 150]) {
      await page.mouse.move(box.x + box.width / 2, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + to, box.y + 65, { steps: 4 });
      await page.mouse.up();
    }
    await page.getByText(/^Thẻ 3 /).waitFor();
    assert.equal(
      await page.locator('.flip.is-flipped').count(),
      0,
      'a swipe must not flip the card',
    );
    for (let i = 2; i < total; i++) await page.getByRole('button', { name: 'Đã nhớ' }).click();
    await page.getByText(`Đã nhớ ${total - 1}/${total} từ`).waitFor();
    await page.getByRole('button', { name: 'Ôn lại 1 từ' }).click();
    await page.getByText('Thẻ 1 / 1').waitFor();
    await wait();
    await page.waitForTimeout(500);
    await page.reload();
    await page.getByText(`Đã thuộc ${total - 1}/${total}`).waitFor();
    assert.match(
      await page.locator('.app-xp').textContent(),
      new RegExp(`${2 * total} XP|${2 * total - 2} XP`),
    );
  },
);
await step('guest flashcards are kept in this browser', async (page) => {
  await open(page, `${base}/tu-vung`);
  await page.getByRole('button', { name: 'Đã nhớ' }).click();
  await page.reload();
  await page.getByText('Đã thuộc 1/').first().waitFor();
});
await step('exam: answer, reload, resume, submit, result', async (page) => {
  await signIn(page, 'hocsinh', '?next=/lam-bai/1');
  await page
    .getByRole('button', { name: /Bắt đầu|Vào làm/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Nộp bài' }).first().waitFor();
  await page.locator('main button:has(span.rounded-full)').first().click();
  await page.getByText('Đã làm 1/').waitFor();
  page.on('dialog', (d) => d.accept());
  await page.reload();
  await page.getByRole('button', { name: 'Làm tiếp' }).click();
  await page.getByText('Đã làm 1/').waitFor();
  await page.getByRole('button', { name: 'Nộp bài' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Nộp bài' }).click();
  await page.waitForURL('**/ket-qua/*');
});
await browser.close();
