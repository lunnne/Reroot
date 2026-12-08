import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';

// SYNTHETIC, NON-PERSONAL fixtures only. This file runs against a fresh temporary
// database created by tests/journal-preview.ts, so the first test sees a truly empty
// workspace. Screenshots are written to private/screenshots/ (ignored by Git).
const widths = [360, 390, 768, 1440];
const root = 'private/screenshots';
const pages = [
  ['daily', '오늘의 브리핑'],
  ['research', '공고 연구'],
  ['applications', '지원 관리'],
  ['growth', '성장 탐색'],
  ['briefing', '커리어 브리핑'],
] as const;

async function shoot(page: Page, folder: string, name: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await expect(page.locator('div[role="status"]')).not.toHaveText(
    '불러오는 중…',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
    `${name} ${width}px horizontal overflow`,
  ).toBeLessThanOrEqual(0);
  await page.screenshot({
    path: `${root}/${folder}/${name}-${width}.png`,
    fullPage: true,
  });
}
async function open(page: Page, label: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect(
    page.getByRole('button', { name: label, exact: true }),
  ).toHaveAttribute('aria-current', 'page');
}

test('empty workspace', async ({ page }) => {
  mkdirSync(`${root}/empty`, { recursive: true });
  await page.goto('/');
  await expect(page.getByText('아직 기록이 없습니다.')).toBeVisible();
  for (const [name, label] of pages) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await open(page, label);
      await expect(page.getByText('불러오는 중…')).toHaveCount(0);
      await shoot(page, 'empty', name, width);
    }
  }
});

test('synthetic fixtures with long text and every briefing state', async ({
  page,
  request,
  baseURL,
}) => {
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
  // Job review, application preparation and growth detail views.
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await open(page, '지원 관리');
    await page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
      .getByRole('button', { name: '지원서 준비 열기' })
      .click();
    await expect(page.getByText('불러오는 중…')).toHaveCount(0);
    await shoot(page, 'synthetic', 'preparation', width);
    await open(page, '성장 탐색');
    const pick = page.getByRole('checkbox', {
      name: new RegExp(title.slice(0, 20)),
    });
    if (!(await pick.isChecked())) await pick.click();
    await expect(pick).toBeChecked();
    await expect(page.getByText('불러오는 중…')).toHaveCount(0);
    await shoot(page, 'synthetic', 'growth-selected', width);
  }
});
