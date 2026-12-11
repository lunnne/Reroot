/* global process, console, document, innerWidth */
// Renders the two SYNTHETIC design explorations (docs/design-explorations) into PNG files.
// Usage: node scripts/capture-design-explorations.mjs  (needs Playwright's Chromium)
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
const root = resolve('docs/design-explorations');
const out = resolve(root, 'screens');
mkdirSync(out, { recursive: true });
const concepts = { a: 'concept-a-workspace.html', b: 'concept-b-editorial.html' };
const sizes = { desktop: { width: 1440, height: 900 }, mobile: { width: 375, height: 812 } };
const views = ['today', 'explore', 'studio', 'atlas'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
for (const [key, file] of Object.entries(concepts)) {
  for (const [name, viewport] of Object.entries(sizes)) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: name === 'mobile' ? 2 : 1 });
    const page = await context.newPage();
    for (const view of views) {
      await page.goto(pathToFileURL(resolve(root, file)).href + '?view=' + view);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 0) console.log(`OVERFLOW ${key} ${view} ${name}: ${overflow}px`);
      await page.screenshot({ path: resolve(out, `${key}-${view}-${name}.png`) });
    }
    await context.close();
  }
}
await browser.close();
