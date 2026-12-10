import { expect, test, type Page } from '@playwright/test';

// SYNTHETIC. D1 design prototype: grouped journey navigation and the Daily next step.
// The workspace JSON is rewritten in the browser only (route fulfil), never in the database.
const labels = ['오늘의 브리핑', '경력 노트', '인터뷰', '강점과 진로', '공고 연구', '성장 탐색', '커리어 지도', '지원 관리', '서류 작성', '커리어 브리핑', '내 데이터'];

async function withState(page: Page, patch: Record<string, unknown>) {
  await page.route('**/api/journal', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = (await res.json()) as Record<string, unknown>;
    await route.fulfill({ response: res, json: { ...body, ...patch } });
  });
}
const empty = { facts: [], jobs: [], applications: [], learningTasks: [] };

test('design shell: every page stays reachable, grouped by journey stage, by keyboard', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: '연구 노트' });
  await expect(nav.getByRole('group')).toHaveCount(4);
  for (const l of labels) await expect(nav.getByRole('button', { name: l, exact: true })).toBeVisible();
  // Tab order follows the visual order, then Enter opens the page.
  await page.getByRole('button', { name: '오늘의 브리핑', exact: true }).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '공고 연구', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '공고 연구', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const l of labels) {
    await page.getByRole('button', { name: l, exact: true }).click();
    await expect(page.getByRole('button', { name: l, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('status').filter({ hasText: '불러오는 중…' })).toHaveCount(0);
  }
});

test('design shell: first use shows one real next step and the steps; nothing is invented', async ({ page }) => {
  await withState(page, empty);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '처음 시작하기' })).toBeVisible();
  await expect(page.getByText('아직 기록이 없습니다.')).toBeVisible();
  await expect(page.getByRole('list', { name: '처음 시작하는 순서' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('기록은 이 작업 공간에만 저장되며')).toBeVisible();
  await expect(page.getByRole('heading', { name: '먼저 검토할 공고' })).toHaveCount(0);
  await page.getByRole('button', { name: '경력 노트 열기' }).click();
  await expect(page.getByRole('button', { name: '경력 노트', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('design shell: the next step follows the owner records (facts only, then a missing job)', async ({ page }) => {
  await page.goto('/');
  const snap = (await (await page.request.get('/api/journal')).json()) as { facts: unknown[] };
  await withState(page, { facts: snap.facts.length ? snap.facts : [], jobs: [], applications: [], learningTasks: [] });
  await page.reload();
  if (snap.facts.length) {
    await expect(page.getByText('실제 공고 원문을 붙여 넣기')).toBeVisible();
    await page.getByRole('button', { name: '공고 연구 열기' }).click();
    await expect(page.getByRole('button', { name: '공고 연구', exact: true })).toHaveAttribute('aria-current', 'page');
  } else {
    await expect(page.getByText('내 경험을 경력 노트에 기록하기')).toBeVisible();
  }
});

test('design shell: no overflow on small screens, long DE/KO text wraps, status line is reserved, motion is reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [375, 390, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: '연구 노트' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  const status = page.getByRole('status').first();
  expect((await status.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  const duration = await page.getByRole('button', { name: '오늘의 브리핑', exact: true }).evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toMatch(/^0s|0\.0*1ms$|^0s(, 0s)*$/);
  // Every page keeps the 375 px layout without horizontal overflow.
  for (const l of labels) {
    await page.getByRole('button', { name: l, exact: true }).click();
    await expect(page.getByRole('button', { name: l, exact: true })).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), l).toBeLessThanOrEqual(0);
  }
});
