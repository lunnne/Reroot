import { expect, test, type Page } from '@playwright/test';
import type { PageName } from '../../src/web/nav';
import { openPage } from '../support/nav';
import { journalSchema, type Command } from '../../src/shared/journal';

const widths = [360, 390, 768, 1440];
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('Daily landing is truthful when empty and fits every width', async ({
  page,
}, testInfo) => {
  // The journey database is shared between specs, so present a truly empty
  // owner workspace by blanking the records of the real API response.
  await page.route('**/api/journal', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const real = journalSchema.parse(await (await route.fetch()).json());
    await route.fulfill({
      json: {
        ...real,
        facts: [],
        jobs: [],
        applications: [],
        learningTasks: [],
        briefingSchedule: { ...real.briefingSchedule, enabled: false },
      },
    });
  });
  await page.route('**/api/journal/briefing?*', (route) =>
    route.fulfill({
      json: {
        run: null,
        archive: [],
        hasOlder: false,
        localWorkflow: false,
        schedule: {
          nextAt: null,
          waitingForTick: false,
          lastRun: null,
          localDispatch: false,
        },
      },
    }),
  );
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: '오늘', exact: true, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('아직 기록이 없습니다.')).toBeVisible();
    await expect(
      page.getByText('예약 꺼짐 · 자동으로 실행되지 않습니다.'),
    ).toBeVisible();
    await expect(page.getByText('완료된 브리핑이 없습니다.')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(page.getByText('브리핑 상태를 불러오는 중…')).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`daily-empty-${width}.png`),
      fullPage: true,
    });
  }
});

test('keyboard users can skip to content, see focus and navigate', async ({
  page,
}) => {
  // Desktop layout: the rail lists every page, so Tab reaches it right after the skip link.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: '본문으로 건너뛰기' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Tab');
  const first = page.getByRole('button', {
    name: '오늘의 브리핑',
    exact: true,
  });
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute('aria-current', 'page');
  const outline = await first.evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(parseFloat(outline)).toBeGreaterThanOrEqual(3);
  const box = await first.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36);
  await page.getByRole('button', { name: '인터뷰', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('button', { name: '인터뷰', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  // The skip link moves keyboard focus into the content region.
  await page.keyboard.press('Shift+Tab');
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();
});

test('Daily shows real records with long German and Korean text', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  const snapshot = async () =>
    journalSchema.parse(await (await request.get('/api/journal')).json());
  const write = async (command: Command) => {
    const response = await request.post('/api/journal', {
      headers: { Origin: new URL(baseURL!).origin },
      data: { revision: (await snapshot()).revision, command },
    });
    expect(response.ok()).toBe(true);
    return journalSchema.parse(await response.json());
  };
  const title =
    'Senior Projektkoordinator Digitalisierungsprojekte Gesundheitswesen (m/w/d) Donaudampfschifffahrtsgesellschaft';
  const state = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic Arbeitgeber',
      url: 'https://example.org/editorial-synthetic',
      description: 'Anforderungen\nProjektkoordination erforderlich.',
    },
  });
  const job = state.jobs.find((item) => item.title === title)!;
  const tracked = await write({ action: 'application_create', job: job.id });
  const application = tracked.applications.find((a) => a.jobId === job.id)!;
  await write({
    action: 'application_update',
    id: application.id,
    status: 'preparing',
    appliedOn: null,
    dueOn: '2026-01-15',
    nextAction:
      '합성 테스트용 아주 긴 다음 행동 설명입니다. 줄바꿈이 올바르게 동작하는지 확인합니다.',
    notes: '',
    correction: false,
  });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByText(title).first()).toBeVisible();
    await expect(
      page.getByText(/기한 지남 2026-01-15/).filter({ hasText: '합성 테스트' }),
    ).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(page.getByText('브리핑 상태를 불러오는 중…')).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`daily-records-${width}.png`),
      fullPage: true,
    });
  }
  for (const name of ['공고 연구', '지원 관리', '성장 탐색', '커리어 브리핑']) {
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await openPage(page, name as PageName);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expect(page.getByText('브리핑 상태를 불러오는 중…')).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath(`${name}-${width}.png`),
        fullPage: true,
      });
    }
  }
});
