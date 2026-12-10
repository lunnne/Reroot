import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';
import type { PageName } from '../../src/web/nav';
import { openPage } from '../support/nav';

// D1 revision capture of the REAL app build with SYNTHETIC, fictional fixtures in a fresh
// temporary database. Output: docs/design-revision/{desktop,mobile}/<name>.png (viewport shots).
// Run: npx playwright test --config playwright.capture.config.ts design-revision
const root = 'docs/design-revision';
const sizes = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 375, height: 812 },
} as const;
const pages: Array<[string, PageName]> = [
  ['today', '오늘의 브리핑'], ['notes', '경력 노트'], ['research', '공고 연구'], ['applications', '지원 관리'],
  ['documents', '서류 작성'], ['growth', '성장 탐색'], ['atlas', '커리어 지도'], ['briefing', '커리어 브리핑'],
];

async function shoot(page: Page, kind: keyof typeof sizes, name: string, fullPage = false) {
  await page.setViewportSize(sizes[kind]);
  await expect(page.locator('div[role="status"]')).not.toHaveText('불러오는 중…');
  await expect(page.getByText('브리핑 상태를 불러오는 중…')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${kind}/${name} overflow`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${root}/${kind}/${name}.png`, fullPage });
}

test('empty workspace: first use', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const kind of Object.keys(sizes) as Array<keyof typeof sizes>) {
    mkdirSync(`${root}/${kind}`, { recursive: true });
    await page.setViewportSize(sizes[kind]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '처음 시작하기' })).toBeVisible();
    await shoot(page, kind, 'today-empty');
  }
});

test('populated synthetic workspace: Today and the pages in the new shell', async ({ page, request, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const snapshot = async () => journalSchema.parse(await (await request.get('/api/journal')).json());
  const write = async (command: Command) => {
    const response = await request.post('/api/journal', {
      headers: { Origin: new URL(baseURL!).origin },
      data: { revision: (await snapshot()).revision, command },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return journalSchema.parse(await response.json());
  };
  const title = 'Projektkoordinator Digitalisierung im Gesundheitswesen (m/w/d)';
  const evidence = '합성 예시: 고객사 프로젝트 일정을 조율하고 주간 보고를 작성했다.';
  await write({ action: 'fact', fact: { kind: 'project', mode: 'fact', text: evidence, quote: '', source: 'manual' } });
  let state = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic Gesundheit GmbH',
      url: 'https://example.org/design-revision-synthetic',
      description: 'Anforderungen\nProjektkoordination erforderlich.\nDeutsch erforderlich.\nPreferred\nSQL Kenntnisse von Vorteil.',
    },
  });
  const job = state.jobs.find((j) => j.title === title)!;
  const factId = state.facts.find((f) => f.text === evidence)!.id;
  state = await write({
    action: 'review',
    id: job.id,
    reviews: job.requirements.map((r, i) => ({
      quote: r.quote,
      status: i === 0 ? ('met' as const) : i === 1 ? ('gap' as const) : ('unknown' as const),
      evidenceIds: i === 0 ? [factId] : [],
    })),
    constraints: [],
  });
  const second = await write({
    action: 'job',
    job: {
      title: 'Customer Success Manager DACH',
      company: 'Synthetic Software AG',
      url: 'https://example.org/design-revision-synthetic-2',
      description: 'Anforderungen\nKundenbetreuung erforderlich.\nPreferred\nSQL Kenntnisse von Vorteil.',
    },
  });
  void second;
  await write({ action: 'application_create', job: job.id });
  const app = (await snapshot()).applications[0]!;
  await write({
    action: 'application_update',
    id: app.id,
    status: 'preparing',
    appliedOn: null,
    dueOn: '2027-01-15',
    nextAction: '합성 예시: 포트폴리오 PDF 확인',
    notes: '',
    correction: false,
  });
  for (const kind of Object.keys(sizes) as Array<keyof typeof sizes>) {
    mkdirSync(`${root}/${kind}`, { recursive: true });
    await page.setViewportSize(sizes[kind]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '오늘', exact: true, level: 1 })).toBeVisible();
    await shoot(page, kind, 'today');
    await shoot(page, kind, 'today-full', true);
    for (const [name, label] of pages.slice(1)) {
      await openPage(page, label);
      await shoot(page, kind, name);
    }
  }
});
