/* global process, console, document, innerWidth */
// Renders the synthetic design lab v2 (docs/design-lab/v2) to docs/design-lab/v2/screens. Static files, no server, no network.
// Usage: CHROMIUM_PATH=<chromium> node scripts/capture-design-lab-v2.mjs [--frames]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const root = resolve('docs/design-lab/v2');
const out = resolve(root, 'screens');
mkdirSync(out, { recursive: true });
const url = (hash, q = '') => pathToFileURL(resolve(root, 'index.html')).href + q + '#' + hash;
const D = { width: 1440, height: 900 }, M = { width: 390, height: 844 };
const steps = [
  ['today', 'today', ''], ['today-empty', 'today', '?data=empty'],
  ['atlas', 'atlas', ''], ['atlas-empty', 'atlas', '?data=empty'],
  ['atlas-path', 'atlas', '', async (p) => { await p.locator('[data-id="e1"]').first().click(); }],
  ['atlas-gap', 'atlas', '', async (p) => { await p.locator('[data-id="j1r5"]').first().click(); }],
  ['atlas-filter-confirmed', 'atlas', '', async (p) => { for (const n of ['가설', '격차', '오래됨', '모름']) await p.getByRole('button', { name: n, exact: true }).click(); }],
  ['atlas-map-view', 'atlas', '', async (p) => { await p.getByRole('button', { name: '지도', exact: true }).click(); }], ['atlas-list', 'atlas', '', async (p) => { await p.getByRole('button', { name: '목록', exact: true }).click(); }],
  ['studio', 'studio', ''], ['studio-empty', 'studio', '?data=empty'],
  ['studio-suggestion', 'studio', '', async (p) => { await p.getByRole('button', { name: '적용 검토…' }).first().click(); }],
  ['studio-letter', 'studio', '', async (p) => { await p.getByRole('button', { name: /지원서/ }).click(); }],
  ['studio-context', 'studio', '', async (p) => { await p.getByRole('button', { name: '공고·근거 보기' }).click(); }],
  ['studio-preview', 'studio', '', async (p) => { const t = p.getByRole('tab', { name: '미리보기' }); if (await t.isVisible()) await t.click(); }, 'm'],
];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const [name, hash, q, act, only] of steps) {
  for (const [kind, vp] of [['desktop', D], ['mobile', M]]) {
    if (only === 'm' && kind === 'desktop') continue;
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(url(hash, q));
    if (act) await act(page);
    await page.waitForTimeout(450);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: `${out}/${name}-${kind}.png` });
    console.log(name, kind, overflow > 0 ? `OVERFLOW ${overflow}` : 'ok', errors.join('|'));
    await page.close();
  }
}
for (const [w, h] of [[375, 812], [768, 1024], [1024, 768]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(url('today')); await page.waitForTimeout(450);
  await page.screenshot({ path: `${out}/today-${w}.png` }); console.log('today', w); await page.close();
}
// Motion evidence without a video encoder: frames of a real selection transition (motion enabled).
if (process.argv.includes('--frames')) {
  const page = await browser.newPage({ viewport: D });
  await page.goto(url('atlas')); await page.waitForTimeout(500);
  await page.locator('[data-id="e1"]').first().click();
  for (const [i, t] of [0, 70, 140, 300].entries()) {
    await page.waitForTimeout(i === 0 ? 0 : t - [0, 70, 140, 300][i - 1]);
    await page.screenshot({ path: `${out}/motion-atlas-select-${i + 1}-t${t}ms.png`, clip: { x: 92, y: 230, width: 1348, height: 560 } });
  }
  await page.close();
}
await browser.close();
