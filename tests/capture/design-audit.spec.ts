import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';
import type { PageName } from '../../src/web/nav';
import { openPage } from '../support/nav';

// D1 design audit capture. SYNTHETIC, fictional fixtures only, fresh temporary database.
// Phase "before" or "after" (DESIGN_PHASE) decides the output folder docs/design-audit/<phase>/.
// Run: DESIGN_PHASE=before npx playwright test --config playwright.capture.config.ts design-audit
const phase = process.env.DESIGN_PHASE === 'phase-b' ? 'phase-b' : process.env.DESIGN_PHASE === 'after' ? 'after' : 'before';
const root = `docs/design-audit/${phase}`;
const widths = [1440, 1024, 390, 375];
const pages = [
  ['daily', '오늘의 브리핑'], ['notes', '경력 노트'], ['interview', '인터뷰'], ['strengths', '강점과 진로'],
  ['research', '공고 연구'], ['applications', '지원 관리'], ['documents', '서류 작성'], ['growth', '성장 탐색'],
  ['atlas', '커리어 지도'], ['briefing', '커리어 브리핑'], ['data', '내 데이터'],
] as const;

async function shoot(page: Page, folder: string, name: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await expect(page.locator('div[role="status"]')).not.toHaveText('불러오는 중…');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) test.info().annotations.push({ type: 'overflow', description: `${folder}/${name}-${width}: ${overflow}px` });
  await page.screenshot({ path: `${root}/${folder}/${name}-${width}.png`, fullPage: true });
}
async function open(page: Page, label: string) {
  await openPage(page, label as PageName);
}

test('empty workspace and first-use entry', async ({ page }) => {
  mkdirSync(`${root}/empty`, { recursive: true });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByText('불러오는 중…')).toHaveCount(0);
    await shoot(page, 'empty', 'daily', width);
  }
  for (const [name, label] of pages.slice(1)) {
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await open(page, label);
      await expect(page.getByText('불러오는 중…')).toHaveCount(0);
      await shoot(page, 'empty', name, width);
    }
  }
});

test('error state when the workspace cannot be reached', async ({ page }) => {
  mkdirSync(`${root}/states`, { recursive: true });
  await page.route('**/api/journal', (route) => route.abort());
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: '다시 연결' })).toBeVisible();
    await shoot(page, 'states', 'unreachable', width);
  }
});

test('synthetic populated workspace with long DE/KO text and stale states', async ({ page, request, baseURL }) => {
  mkdirSync(`${root}/synthetic`, { recursive: true });
  const snapshot = async () =>
    journalSchema.parse(await (await request.get('/api/journal')).json());
  const write = async (command: Command) => {
    const response = await request.post('/api/journal', {
      headers: { Origin: new URL(baseURL!).origin },
      data: { revision: (await snapshot()).revision, command },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return journalSchema.parse(await response.json());
  };
  const origin = { Origin: new URL(baseURL!).origin };
  const briefing = (data: unknown) =>
    request.post('/api/journal/briefing', { headers: origin, data });
  const title =
    'Senior Projektkoordinator Digitalisierungsprojekte im Gesundheitswesen (m/w/d) Donaudampfschifffahrtsgesellschaft';
  const requirement =
    '독일어 B2와 English 업무 경험이 필요합니다. Deutsch erforderlich.';
  const evidence =
    '합성 예시: 고객사 프로젝트 일정을 조율하고 주간 보고를 작성했다.';
  await write({
    action: 'fact',
    fact: {
      kind: 'project',
      mode: 'fact',
      text: evidence,
      quote: '',
      source: 'manual',
    },
  });
  let state = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic Gesundheitsdienstleistungsgesellschaft mbH',
      url: 'https://example.org/capture-synthetic',
      description: `Anforderungen\nProjektkoordination erforderlich.\n${requirement}\nPreferred\nSQL Kenntnisse von Vorteil.`,
    },
  });
  const job = state.jobs.find((j) => j.title === title)!;
  const factId = state.facts.find((f) => f.text === evidence)!.id;
  state = await write({
    action: 'review',
    id: job.id,
    // Review every extracted requirement line: first met with evidence, then gap/unknown.
    reviews: job.requirements.map((r, i) => ({
      quote: r.quote,
      status:
        i === 0
          ? ('met' as const)
          : i === 1
            ? ('gap' as const)
            : ('unknown' as const),
      evidenceIds: i === 0 ? [factId] : [],
    })),
    constraints: [],
  });
  await write({ action: 'application_create', job: job.id });
  const app = (await snapshot()).applications[0]!;
  await write({
    action: 'application_update',
    id: app.id,
    status: 'preparing',
    appliedOn: null,
    dueOn: '2026-01-15',
    nextAction:
      '합성 예시: 아주 긴 다음 행동 설명이 모바일에서도 줄바꿈되는지 확인합니다.',
    notes: '',
    correction: false,
  });

  // Permission-blocked scheduled run (loopback simulation, no provider request).
  await write({
    action: 'briefing_schedule',
    settings: {
      enabled: true,
      localTime: '00:00',
      discoveryEnabled: true,
      terms: ['Synthetic design'],
      location: 'Berlin',
    },
    confirmSearch: true,
  });
  expect((await briefing({ action: 'tick' })).ok()).toBe(true);
  // A completed manual briefing, then a profile change makes it stale.
  expect(
    (await briefing({ action: 'start', key: crypto.randomUUID() })).ok(),
  ).toBe(true);
  await expect
    .poll(async () => {
      const r = await request.get('/api/journal/briefing?page=0');
      return ((await r.json()) as { archive: unknown[] }).archive.length;
    })
    .toBeGreaterThan(0);
  await write({
    action: 'fact',
    fact: {
      kind: 'project',
      mode: 'fact',
      text: '합성 예시: 이후 추가한 경험.',
      quote: '',
      source: 'manual',
    },
  });


  for (const [name, label] of pages) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await open(page, label);
      await expect(page.getByText('불러오는 중…')).toHaveCount(0);
      await shoot(page, 'synthetic', name, width);
    }
  }
});
