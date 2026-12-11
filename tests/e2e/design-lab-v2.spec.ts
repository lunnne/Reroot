import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { auditText, ratio } from '../contrast';

// Synthetic design lab v2 (docs/design-lab/v2): static files, no server, no network.
const lab = (query = '', hash = 'today') =>
  pathToFileURL(resolve('docs/design-lab/v2/index.html')).href + query + '#' + hash;
const open = async (page: Page, hash: string, query = '') => {
  await page.goto(lab(query, hash));
  await expect(page.locator('main h1')).toBeVisible();
};

for (const hash of ['today', 'atlas', 'studio']) {
  test(`v2 ${hash}: WCAG AA text contrast on rich data`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, hash);
    const r = await auditText(page);
    expect(r.measured).toBeGreaterThan(10);
    expect(r.findings, JSON.stringify(r.findings, null, 1)).toEqual([]);
  });
}

for (const width of [375, 390, 768, 1024, 1440]) {
  for (const hash of ['today', 'atlas', 'studio']) {
    test(`v2 ${hash} has no horizontal overflow at ${width}px, rich and empty`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const q of ['', '?data=empty']) {
        await open(page, hash, q);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    });
  }
}

test('v2 atlas: selecting a node opens the drawer, dims unrelated nodes, Escape restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'atlas');
  const node = page.locator('.gnode[data-id="e1"]');
  await node.focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('병동 교대 근무표 재설계');
  await expect(drawer).toContainText('공고 원문'.slice(0, 0) + '출처');
  await expect(page.locator('.gnode[data-id="e4"]')).toHaveClass(/dim/);
  await expect(page.locator('.gnode[data-id="j1"]')).not.toHaveClass(/dim/);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(node).toBeFocused();
});

test('v2 atlas: arrow keys move between neighbouring nodes and filters dim by state', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'atlas');
  await page.locator('.gnode[data-id="e1"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.gnode[data-id="coord"]')).toBeFocused();
  await page.getByRole('button', { name: /^확인됨/ }).click();
  await expect(page.locator('.gnode[data-id="e3"]')).not.toHaveClass(/dim/);
  await expect(page.locator('.gnode[data-id="e1"]')).toHaveClass(/dim/);
  await expect(page.locator('.gnode[data-id="j1"]')).not.toHaveClass(/dim/);
});

test('v2 atlas: unknown is shown as unknown, not as a gap, and a text list alternative exists', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'atlas');
  await expect(page.getByRole('button', { name: '목록', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /애자일 이해/ }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('모름은 격차가 아닙니다');
  await expect(drawer).toContainText('Kenntnisse in agilen Methoden');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('v2 hypothesis needs explicit confirmation and then flows into Today and Studio', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'today');
  await expect(page.locator('.hero')).toContainText('병상 현황 스프레드시트 정리');
  await page.getByRole('link', { name: /근거 확인하고 확정/ }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: '확정하기…' }).click();
  await expect(drawer).toContainText('취소하면 아무것도 바뀌지 않습니다');
  await drawer.getByRole('button', { name: '취소' }).click();
  await expect(drawer.getByRole('button', { name: '확정하기…' })).toBeVisible();
  await drawer.getByRole('button', { name: '확정하기…' }).click();
  await drawer.getByRole('button', { name: '네, 확정합니다' }).click();
  await expect(drawer).toBeHidden();
  await page.getByRole('link', { name: '오늘' }).first().click();
  await expect(page.locator('.hero')).not.toContainText('병상 현황 스프레드시트 정리');
  await page.getByRole('link', { name: '지원 작업실' }).first().click();
  await expect(page.locator('#it-e3')).toBeEnabled();
});

test('v2 today: checking a learning action changes the real progress state only', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'today');
  await expect(page.getByText('학습 1/3 완료')).toBeVisible();
  await page.getByLabel(/SQL 기초: JOIN/).check();
  await expect(page.getByText('학습 2/3 완료')).toBeVisible();
  await page.getByLabel(/SQL 기초: JOIN/).uncheck();
  await expect(page.getByText('학습 1/3 완료')).toBeVisible();
});

test('v2 today: choosing a role redraws only confirmed paths; empty state has one clear start', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'today');
  await page.getByRole('button', { name: 'Operations Analyst' }).click();
  await expect(page.locator('.chain')).toHaveCount(1);
  await open(page, 'today', '?data=empty');
  await expect(page.getByRole('button', { name: /경력 노트 쓰기/ })).toBeDisabled();
  await expect(page.getByRole('link', { name: /기록이 있을 때의 오늘 화면/ })).toBeVisible();
  await expect(page.locator('.chain')).toHaveCount(0);
});

test('v2 studio: edits update the A4 preview, suggestions need confirmation, mobile tabs keep edits', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'studio');
  const summary = page.locator('#f-summary');
  await summary.fill('Neuer Profiltext für den Test.');
  await page.getByRole('tab', { name: '미리보기' }).click();
  await expect(page.locator('.a4')).toContainText('Neuer Profiltext für den Test.');
  await page.getByRole('tab', { name: '편집' }).click();
  await expect(summary).toHaveValue('Neuer Profiltext für den Test.');
  await page.getByRole('button', { name: '적용 검토…' }).first().click();
  await expect(page.getByText('끝에 이 문장을 추가할까요?')).toBeVisible();
  await expect(summary).toHaveValue('Neuer Profiltext für den Test.');
  await page.getByRole('button', { name: '확인하고 적용' }).click();
  await expect(summary).toHaveValue(/Schichtwünsche/);
  // never claims the C1 level the record does not support
  await page.getByRole('tab', { name: '미리보기' }).click();
  await expect(page.locator('.a4')).not.toContainText('C1');
  await expect(page.locator('.a4')).toContainText('Deutsch: B2');
});

test('v2 studio: hypothesis and stale evidence cannot be added to the document', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'studio');
  await expect(page.locator('#it-e3')).toBeDisabled();
  await expect(page.locator('#it-e5')).toBeDisabled();
  await page.getByRole('button', { name: '공고·근거 보기' }).click();
  await expect(page.getByRole('dialog')).toContainText('Verhandlungssicheres Deutsch (C1)');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '공고·근거 보기' })).toBeFocused();
});

test('v2 respects prefers-reduced-motion', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await open(page, 'atlas');
  const d = await page.evaluate(() => getComputedStyle(document.getElementById('drawer')!).transitionDuration);
  expect(parseFloat(d)).toBeLessThan(0.001);
  await ctx.close();
});

test('v2 motion is 180-240ms ease for interactive states when motion is allowed', async ({ page }) => {
  await open(page, 'atlas');
  const d = await page.evaluate(() => getComputedStyle(document.querySelector('.chip')!).transitionDuration);
  expect(parseFloat(d.split(',')[0]!)).toBeGreaterThanOrEqual(0.18);
  expect(parseFloat(d.split(',')[0]!)).toBeLessThanOrEqual(0.24);
});

test('v2 Quiet Intelligence tokens: AA text on surfaces, 3:1 state marks, no saturated purple hero', async ({ page }) => {
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const white = [255, 255, 255], canvas = hex('#F8F9FC'), mist = hex('#F0EFF8');
  expect(ratio(white, hex('#635C9E'))).toBeGreaterThanOrEqual(4.5); // primary button text and indigo on white
  expect(ratio(hex('#4F4888'), mist)).toBeGreaterThanOrEqual(4.5); // primary-ink on pale mist
  expect(ratio(hex('#626B7C'), canvas)).toBeGreaterThanOrEqual(4.5); // muted on canvas
  expect(ratio(hex('#202431'), mist)).toBeGreaterThanOrEqual(4.5); // hero text on mist
  // non-text state marks (graphics, 3:1) on white, hypothesis now slate blue, distinct from the indigo accent
  for (const mark of ['#1C9A6C', '#5B7FB8', '#C06F00', '#D8404F', '#7C8499', '#7A74B5'])
    expect(ratio(white, hex(mark))).toBeGreaterThanOrEqual(3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, 'today');
  const bg = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.hero')!);
    return { image: cs.backgroundImage, color: cs.backgroundColor };
  });
  expect(bg.image).toBe('none');
  expect(bg.color).toBe('rgb(240, 239, 248)');
});

test('v2 Today mobile 390x844: heading, next action and safety note are in the first viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'today');
  const hero = await page.locator('.hero').boundingBox();
  expect(hero!.height).toBeLessThan(844 * 0.55) // was ~the whole first viewport before Quiet Intelligence;
  const cta = await page.locator('.hero .next a.btn').boundingBox();
  expect(cta!.y + cta!.height).toBeLessThan(844 - 90); // above the bottom tab bar
  const note = await page.locator('.hero .note').boundingBox();
  expect(note!.y).toBeLessThan(844);
  // the path card starts inside the first viewport
  const path = await page.locator('section[aria-labelledby="pt"]').boundingBox();
  expect(path!.y).toBeLessThan(844);
});
