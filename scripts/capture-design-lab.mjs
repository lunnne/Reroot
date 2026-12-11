/* global process, console, document, innerWidth */
// Renders the standalone design lab (docs/design-lab) at 1440x900 and 390x844. Static HTML, no server, no network.
// Usage: CHROMIUM_PATH=<chromium> node scripts/capture-design-lab.mjs [filter]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const lab = resolve('docs/design-lab');
const out = resolve(lab, 'screens');
mkdirSync(out, { recursive: true });
const shots = [
  ['d1-canvas.html', 'today', 'd1-today'], ['d1-canvas.html', 'today', 'd1-today-empty', '?data=empty'],
  ['d1-canvas.html', 'explore', 'd1-explore'], ['d1-canvas.html', 'studio', 'd1-studio'],
  ['d1-canvas.html', 'story', 'd1-story'],
  ['d2-studio.html', 'today', 'd2-today'], ['d2-studio.html', 'today', 'd2-today-empty', '?data=empty'], ['d2-studio.html', 'explore', 'd2-explore'], ['d2-studio.html', 'studio', 'd2-studio'], ['d2-studio.html', 'studio', 'd2-studio-letter', '', async (p) => { await p.getByRole('button', { name: '지원 서신' }).click(); }],
  ['d3-atlas.html', 'today', 'd3-today'], ['d3-atlas.html', 'today', 'd3-today-empty', '?data=empty'], ['d3-atlas.html', 'atlas', 'd3-atlas'], ['d3-atlas.html', 'atlas', 'd3-atlas-path', '', async (p) => { await p.getByRole('button', { name: /^기술 독일어 업무 소통/ }).click(); }],
];
const extra = [['d1-canvas.html', 'today', 'd1-today-tablet', { width: 820, height: 1100 }], ['d1-canvas.html', 'explore', 'd1-explore-tablet', { width: 820, height: 1100 }], ['d1-canvas.html', 'today', 'd1-today-1024', { width: 1024, height: 768 }]];
const sizes = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const filter = process.argv[2];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const [file, hash, name, q = '', act] of shots) {
  if (filter && !name.includes(filter)) continue;
  for (const [kind, size] of Object.entries(sizes)) {
    const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(pathToFileURL(resolve(lab, file)).href + q + '#' + hash);
    if (act) await act(page);
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: `${out}/${name}-${kind}.png` });
    console.log(name, kind, overflow > 0 ? `OVERFLOW ${overflow}` : 'ok', errors.join('|'));
    await page.close();
  }
}
for (const [file, hash, name, size] of extra) {
  if (filter && !name.includes(filter)) continue;
  const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
  await page.goto(pathToFileURL(resolve(lab, file)).href + '#' + hash);
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name, overflow > 0 ? `OVERFLOW ${overflow}` : 'ok');
  await page.close();
}
await browser.close();
