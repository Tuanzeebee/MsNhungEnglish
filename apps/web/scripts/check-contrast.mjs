// Text contrast on the pixels really behind it (pictures and washes included), against scripts/mock-api.mjs:
// A path may end in ` >> css` to click first: `/hoc >> .app-nav a[href="/tu-vung"]` checks a page reached by the menu.
//   node apps/web/scripts/check-contrast.mjs <who> <theme:background|-> <path> [path...]
// Reports text under 4.5:1 (3:1 for large text). Skips disabled controls. Env: BASE_URL, WIDTHS.
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:3100';
const widths = (process.env.WIDTHS ?? '390,1440').split(',').map(Number);
const [who, look, ...pages] = process.argv.slice(2);
const email = { student: 'hocsinh', new: 'moi', teacher: 'co' }[who];
const browser = await chromium.launch({ channel: 'chrome' });
let bad = 0;

for (const width of widths) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
  });
  if (email) {
    await context.request.post(`${base}/api/v1/auth/login`, {
      data: { email: `${email}@example.com`, password: 'x' },
    });
    const [theme, background = 'default'] = look.split(':');
    // Only in this browser, not saved in the account: several looks can be checked at the same time.
    if (look !== '-')
      await context.route('**/api/v1/me', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), theme, background } });
      });
  }
  const page = await context.newPage();
  const reader = await context.newPage(); // decodes the pictures
  for (const spec of pages) {
    const [url, ...clicks] = spec.split(' >> ');
    await page.goto(base + url);
    await page.waitForTimeout(1500); // not networkidle: see check-flows.mjs
    for (const c of clicks) {
      await page.locator(c).first().dispatchEvent('click'); // the dev button of Next.js may lie on top
      await page.waitForTimeout(1500);
    }
    const height = Math.min(await page.evaluate(() => document.body.scrollHeight), 4000);
    for (let y = 0; y < height; y += 800) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(80);
      const texts = await page.evaluate(() => {
        const found = [];
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgba = (c) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2], d[3] / 255];
        };
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const text = walk.currentNode.textContent.trim();
          const el = walk.currentNode.parentElement;
          if (
            !text ||
            !el ||
            el.closest('script, style, .sr-only, [aria-hidden=true], :disabled, option')
          )
            continue;
          const css = getComputedStyle(el);
          const range = document.createRange();
          range.selectNodeContents(walk.currentNode);
          const r = range.getBoundingClientRect();
          if (r.width < 4 || r.height < 6 || css.visibility === 'hidden') continue;
          const x = r.x + r.width / 2;
          if (r.top < 0 || r.bottom > innerHeight || x < 0 || x > innerWidth) continue;
          // Covered or clipped, also partly (by the sticky bars)?
          const seen = [r.top + 1, r.bottom - 1].every((y) => {
            const top = document.elementFromPoint(x, y);
            return top && (top.contains(el) || el.contains(top));
          });
          if (!seen) continue;
          let alpha = 1;
          for (let p = el; p; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
          const color = rgba(css.color);
          color[3] *= alpha;
          const size = parseFloat(css.fontSize);
          found.push({
            text: text.slice(0, 40),
            cls: String(el.className?.baseVal ?? el.className).slice(0, 80),
            box: [r.x, r.y, r.width, r.height],
            color,
            need: size >= 24 || (size >= 18.6 && Number(css.fontWeight) >= 700) ? 3 : 4.5,
          });
        }
        return found;
      });
      const style = await page.addStyleTag({
        content:
          '*,*::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important;transition:none!important} nextjs-portal{display:none!important}',
      });
      const png = (await page.screenshot()).toString('base64');
      await style.evaluate((s) => s.remove());
      const low = await reader.evaluate(
        async ([data, list]) => {
          const image = await createImageBitmap(
            await (await fetch(`data:image/png;base64,${data}`)).blob(),
          );
          const canvas = new OffscreenCanvas(image.width, image.height);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(image, 0, 0);
          const lum = (c) => {
            const [r, g, b] = c.map((v) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          return list
            .map((t) => {
              const [x, y, w, h] = t.box.map(Math.round);
              const left = Math.max(x, 0);
              const d = ctx.getImageData(
                left,
                y,
                Math.max(Math.min(w, image.width - left), 1),
                Math.max(h, 1),
              ).data;
              const ratios = [];
              for (let i = 0; i < d.length; i += 4 * 7) {
                const bg = [d[i], d[i + 1], d[i + 2]];
                const fg = bg.map((b, k) => t.color[k] * t.color[3] + b * (1 - t.color[3]));
                const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
                ratios.push((hi + 0.05) / (lo + 0.05));
              }
              ratios.sort((a, b) => a - b);
              return { ...t, ratio: ratios[Math.floor(ratios.length * 0.05)] };
            })
            .filter((t) => t.ratio < t.need - 0.02);
        },
        [png, texts],
      );
      for (const t of low) {
        bad++;
        console.log(
          `${look} ${width} ${spec} ${t.ratio.toFixed(2)}<${t.need} "${t.text}" .${t.cls}`,
        );
      }
    }
  }
  await context.close();
}
await browser.close();
console.log(`${look}: ${bad} low-contrast texts`);
process.exitCode = bad ? 1 : 0;
