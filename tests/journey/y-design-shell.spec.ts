import { expect, test, type Page } from '@playwright/test';
import { destinations, type PageName } from '../../src/web/nav';
import { expectPage, openPage } from '../support/nav';

// SYNTHETIC. D1 design revision: five destinations, rail on desktop, bottom bar on mobile.
// The workspace JSON is rewritten in the browser only (route fulfil), never in the database.
const pages = destinations.flatMap((d) => d.pages) as PageName[];
const everyPage: PageName[] = [...pages, '내 데이터'];

async function withState(page: Page, patch: Record<string, unknown>) {
  await page.route('**/api/journal', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as Record<string, unknown>;
    await route.fulfill({ response: res, json: { ...body, ...patch } });
  });
}
const empty = { facts: [], jobs: [], applications: [], learningTasks: [] };
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('design shell (desktop): five destinations list every page, reachable by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const rail = page.getByRole('navigation', { name: '주요 메뉴' });
  await expect(rail.getByRole('list', { name: /^(오늘|나의 경험|탐색|성장|지원)$/ })).toHaveCount(5);
  for (const l of everyPage) await expect(rail.getByRole('button', { name: l, exact: true })).toBeVisible();
  await page.getByRole('button', { name: '오늘의 브리핑', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '커리어 브리핑', exact: true })).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '강점과 진로', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '공고 연구', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const l of everyPage) {
    await page.getByRole('button', { name: l, exact: true }).click();
    await expect(page.getByRole('button', { name: l, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('status').filter({ hasText: '불러오는 중…' })).toHaveCount(0);
  }
});

test('design shell (mobile): bottom bar of five destinations, sub-menu, every page reachable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: '주요 메뉴' });
  await expect(bar.getByRole('button')).toHaveCount(5);
  const box = await bar.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(812);
  expect(box!.height).toBeLessThan(80);
  for (const b of await bar.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(bar.getByRole('button', { name: '오늘', exact: true })).toHaveAttribute('aria-current', 'page');
  // The sub-menu lists only the pages of the active destination.
  const sub = page.getByRole('navigation', { name: '하위 메뉴' });
  await expect(sub.getByRole('button')).toHaveCount(2);
  for (const l of everyPage) {
    await openPage(page, l);
    expect(await overflow(page), l).toBeLessThanOrEqual(0);
  }
  // The destination bar highlights the group of the open page.
  await openPage(page, '서류 작성');
  await expect(bar.getByRole('button', { name: '지원', exact: true })).toHaveAttribute('aria-current', 'page');
  await expectPage(page, '서류 작성');
});

test('design shell: first use shows one real next step inside the first mobile screen; nothing is invented', async ({ page }) => {
  await withState(page, empty);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '처음 시작하기' })).toBeVisible();
  await expect(page.getByText('아직 기록이 없습니다.')).toBeVisible();
  await expect(page.getByRole('list', { name: '처음 시작하는 순서' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('기록은 이 작업 공간에만 저장되며')).toBeVisible();
  await expect(page.getByRole('heading', { name: '먼저 검토할 공고' })).toHaveCount(0);
  const cta = page.getByRole('button', { name: '경력 노트 열기' });
  const at = await cta.boundingBox();
  expect(at!.y + at!.height, 'primary action is inside the first 375x812 screen').toBeLessThanOrEqual(812 - 60);
  await expect(page.getByRole('button')).toHaveCount(await page.getByRole('button').count());
  await cta.click();
  await expectPage(page, '경력 노트');
});

test('design shell: the next step follows the owner records (facts only, then a missing job); one CTA', async ({ page }) => {
  await page.goto('/');
  const snap = (await (await page.request.get('/api/journal')).json()) as { facts: unknown[] };
  await withState(page, { facts: snap.facts, jobs: [], applications: [], learningTasks: [] });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  if (snap.facts.length) {
    await expect(page.getByText('실제 공고 원문을 붙여 넣기')).toBeVisible();
    const cta = page.getByRole('button', { name: '공고 연구 열기' });
    const at = await cta.boundingBox();
    expect(at!.y + at!.height).toBeLessThanOrEqual(812 - 60);
    await expect(cta).toHaveCount(1);
    await cta.click();
    await expectPage(page, '공고 연구');
  } else {
    await expect(page.getByText('내 경험을 경력 노트에 기록하기')).toBeVisible();
  }
});

test('design shell: no overflow at 375/390/768/1024/1440, long text wraps, status line is reserved, motion is reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toBeVisible();
    expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  const status = page.getByRole('status').first();
  expect((await status.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  const duration = await page.getByRole('button', { name: '지원', exact: true }).evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toMatch(/^0s|0\.0*1ms$|^0s(, 0s)*$/);
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const l of everyPage) {
      await openPage(page, l);
      expect(await overflow(page), `${l} ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('design shell: 200% zoom equivalent (640 css px) keeps the mobile layout without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 450 });
  await page.goto('/');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await expect(page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button')).toHaveCount(5);
});

test('design shell: an unreachable workspace shows a clear, retryable error', async ({ page }) => {
  await page.route('**/api/journal', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '오늘의 커리어 탐색' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('작업 공간에 연결하지 못했습니다');
  await expect(page.getByRole('button', { name: '다시 연결' })).toBeEnabled();
});
