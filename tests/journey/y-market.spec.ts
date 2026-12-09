import { expect, test, type Page } from '@playwright/test';

// SYNTHETIC vacancies only (example.org links). No provider call, no live model.
async function send(page: Page, command: unknown) {
  const status = await page.evaluate(async (c) => {
    const state: { revision: number } = await (await fetch('/api/journal', { cache: 'no-store' })).json();
    const res = await fetch('/api/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: state.revision, command: c }),
    });
    return res.status;
  }, command);
  expect(status).toBe(200);
}

interface Snapshot {
  jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }>;
}
const snapshot = (page: Page) =>
  page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());

const lines = [
  'Experience with onboarding of new hires',
  'Kenntnisse in Excel',
  'No SQL experience required',
  'Bachelor degree or equivalent',
];

test('role-family sample: small sample, counts at five, correction and search plan', async ({ page }) => {
  const outgoing: string[] = [];
  page.on('request', (r) => outgoing.push(r.method() + ' ' + new URL(r.url()).pathname));
  await page.goto('/');
  await send(page, {
    action: 'fact',
    fact: { kind: 'employment', mode: 'fact', text: 'Restaurant service: trained new staff.', quote: '', source: 'manual' },
  });
  for (let n = 1; n <= 5; n += 1)
    await send(page, {
      action: 'job',
      job: {
        title: `Market synthetic role ${n}`,
        company: 'Synthetic GmbH',
        url: `https://jobs.example.org/market/${n}`,
        description: 'Requirements\n' + lines.join('\n'),
      },
    });
  const snap = await snapshot(page);
  for (const job of snap.jobs.filter((j) => j.title.startsWith('Market synthetic role')))
    await send(page, {
      action: 'review',
      id: job.id,
      constraints: [],
      reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })),
    });
  await page.reload();
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  const market = page.getByRole('region', { name: '직무군 시장 표본' });
  await market.getByText('표본 고르기, 요건 문장 검토, 검색어 계획 열기').click();
  await expect(market).toContainText('독일 전체 시장이 아닙니다');
  await expect(market).toContainText('공고를 하나 이상 선택하면 요약이 표시됩니다');

  // Two jobs: below the threshold, so examples only and no frequency.
  const pick = (n: number) => market.getByLabel(`Market synthetic role ${n}`);
  await pick(1).check();
  await pick(2).check();
  await expect(market.getByRole('status').filter({ hasText: '5건 미만' })).toBeVisible();
  await expect(market.getByRole('row', { name: /온보딩·교육/ })).toContainText('표시 안 함');

  // Five jobs: counts appear with the denominator.
  for (const n of [3, 4, 5]) await pick(n).check();
  await expect(market).toContainText('서로 다른 공고 5건');
  await expect(market.getByRole('row', { name: /온보딩·교육/ })).toContainText('5 / 5');
  await expect(market.getByRole('row', { name: /직접 확인/ }).first()).toBeVisible();
  // A credential and a negated line stay out of the skill counts.
  await expect(market.getByText('자격·학위와 근무 조건')).toBeVisible();
  await expect(market.getByRole('row', { name: /^SQL/ })).toHaveCount(0);

  // Correct one line: the original quote stays, the row shows a confirmed count.
  const card = market.locator('.record').filter({ hasText: 'No SQL experience required' }).first();
  await expect(card.locator('blockquote')).toHaveText('No SQL experience required');
  await expect(card).toContainText('부정 표현');
  await card.getByLabel('문장 유형').selectOption('skill');
  await card.getByLabel('역량 선택').selectOption('__custom');
  await card.getByLabel('역량 이름').fill('Database basics');
  await card.getByRole('button', { name: '이 분류로 확인' }).click();
  await expect(market.getByRole('row', { name: /Database basics/ })).toContainText('1 / 5');
  await expect(card.locator('blockquote')).toHaveText('No SQL experience required');

  // Search plan: nothing is included until the owner confirms; private terms are blocked.
  await expect(market).toContainText('확인한 검색어 0개');
  await market.getByLabel('Onboarding Specialist').check();
  await expect(market).toContainText('확인한 검색어 1개: Onboarding Specialist');
  await market.getByLabel('검색어 직접 추가').fill('owner@example.org');
  await market.getByRole('button', { name: '검색어 추가' }).click();
  await expect(market.getByRole('alert').filter({ hasText: '연락처' })).toBeVisible();
  await expect(market).not.toContainText('확인한 검색어 2개');

  // Nothing was searched or sent: only the journal state was read.
  expect(outgoing.filter((r) => /discover|search|ai|briefing/.test(r) && r.startsWith('POST'))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('keyboard reaches the sample choices in order', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  const market = page.getByRole('region', { name: '직무군 시장 표본' });
  await market.getByText('표본 고르기, 요건 문장 검토, 검색어 계획 열기').click();
  await market.getByRole('combobox').first().focus();
  await page.keyboard.press('Tab');
  await expect(market.getByRole('combobox').nth(1)).toBeFocused();
});
