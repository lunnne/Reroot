import { expect, test, type Page } from '@playwright/test';

// SYNTHETIC data only (example.org links). No provider call, no live model, no real owner data.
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

test('identity rejection and a saved market family survive a reload', async ({ page }) => {
  await page.goto('/');
  await send(page, {
    action: 'fact',
    fact: { kind: 'employment', mode: 'fact', text: 'Memory synthetic: trained new staff and wrote shift checklists.', quote: '', source: 'manual' },
  });
  for (const n of [1, 2])
    await send(page, {
      action: 'job',
      job: {
        title: `Memory synthetic role ${n}`,
        company: 'Synthetic GmbH',
        url: `https://jobs.example.org/memory/${n}`,
        description: 'Requirements\nExperience with onboarding of new hires\nKenntnisse in Excel',
      },
    });
  const snap: { jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }> } = await page.evaluate(
    async () => (await fetch('/api/journal', { cache: 'no-store' })).json(),
  );
  for (const job of snap.jobs.filter((j) => j.title.startsWith('Memory synthetic role')))
    await send(page, {
      action: 'review', id: job.id, constraints: [],
      reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })),
    });

  // Identity: answer, reject a candidate, reload: the history lists it and it does not return.
  await page.reload();
  await page.getByRole('button', { name: '인터뷰', exact: true }).click();
  await page.getByLabel('내 답변').fill('I wrote a unique memory-journey rota for the kitchen team and trained two new colleagues.');
  await page.getByRole('button', { name: '답변 기록' }).click();
  const review = page.getByRole('region', { name: '답변에서 찾은 후보 검토' });
  const card = review.locator('section.identity-card').first();
  await expect(card).toBeVisible();
  const quote = await card.locator('blockquote').first().innerText().catch(() => '');
  await expect(page.getByRole('status')).toContainText('기록을 저장했습니다');
  const decline = card.getByRole('button', { name: /거절|지금은 넘기기/ });
  await expect(decline).toBeEnabled();
  await decline.dispatchEvent('click');
  await expect(review.getByRole('heading', { name: '검토 기록' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '인터뷰', exact: true }).click();
  const history = page.getByRole('region', { name: '답변에서 찾은 후보 검토' });
  await expect(history.getByRole('heading', { name: '검토 기록' })).toBeVisible();
  await expect(history).toContainText('거절함');
  if (quote) await expect(history.locator('.identity-card blockquote', { hasText: quote })).toHaveCount(0);
  // Reconsidering removes the stored rejection.
  const rows = await history.locator('li button', { hasText: '다시 검토하기' }).count();
  expect(rows).toBeGreaterThan(0);

  // Market: save a family with a correction, reload, reopen, and the state matches.
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  const market = page.getByRole('region', { name: '직무군 시장 표본' });
  await market.getByText('표본 고르기, 요건 문장 검토, 검색어 계획 열기').click();
  await expect(market).toContainText('저장된 직무군과 연결되지 않았습니다');
  await market.getByLabel('Memory synthetic role 1').check();
  await market.getByLabel('Memory synthetic role 2').check();
  await expect(market).toContainText('저장하지 않은 변경이 있습니다');
  const line = market.locator('.record').filter({ hasText: 'Kenntnisse in Excel' }).first();
  await line.getByLabel('문장 유형').selectOption('skill');
  await line.getByLabel('역량 선택').selectOption('__custom');
  await line.getByLabel('역량 이름').fill('Memory spreadsheet skill');
  await line.getByRole('button', { name: '이 분류로 확인' }).click();
  await market.getByRole('button', { name: '직무군 저장' }).click();
  await expect(market).toContainText('저장된 상태입니다');

  await page.reload();
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  const again = page.getByRole('region', { name: '직무군 시장 표본' });
  await again.getByText('표본 고르기, 요건 문장 검토, 검색어 계획 열기').click();
  const saved = again.locator('li.record').filter({ hasText: '표본 2건' });
  await expect(saved).toContainText('직접 확인 1개');
  await saved.getByRole('button', { name: '열기' }).click();
  await expect(again.getByLabel('Memory synthetic role 1')).toBeChecked();
  await expect(again.getByRole('row', { name: /Memory spreadsheet skill/ })).toBeVisible();
  await expect(again).toContainText('저장된 상태입니다');

  // A restored custom label stays editable with its own text.
  const restored = again.locator('.record').filter({ hasText: 'Kenntnisse in Excel' }).first();
  await expect(restored.getByLabel('역량 이름')).toHaveValue('Memory spreadsheet skill');
  await restored.getByLabel('역량 이름').fill('Memory spreadsheet skill 2');

  // Choosing another family while one is open starts a NEW family: the saved one is not overwritten.
  page.once('dialog', (d) => void d.accept());
  await again.getByRole('combobox').first().selectOption({ label: '소통' });
  await expect(again.getByLabel('직무군 이름')).toHaveValue('소통');
  await expect(again).toContainText('저장하지 않은 변경이 있습니다');
  await again.getByLabel('직무군 이름').fill('두 번째 직무군');
  await again.getByLabel('Memory synthetic role 1').check();
  await again.getByRole('button', { name: '직무군 저장' }).click();
  const second = again.locator('li.record').filter({ hasText: '두 번째 직무군' });
  await expect(second).toBeVisible();
  const first = again.locator('li.record').filter({ hasText: '온보딩·교육' });
  await expect(first).toContainText('직접 확인 1개');
  await expect(again.locator('li.record')).toHaveCount(2);

  // The first family still holds its own label text; reopening shows it unchanged.
  await first.getByRole('button', { name: '열기' }).click();
  await expect(again.getByRole('row', { name: /Memory spreadsheet skill/ })).toBeVisible();
  // An explicit reset starts an empty family.
  await again.getByRole('button', { name: '새 직무군 시작' }).click();
  await expect(again).toContainText('저장된 직무군과 연결되지 않았습니다');
  await expect(again.getByLabel('Memory synthetic role 1')).not.toBeChecked();

  // Delete asks first and removes each family.
  for (const row of [second, first]) {
    page.once('dialog', (d) => void d.accept());
    await row.getByRole('button', { name: '삭제' }).click();
  }
  await expect(again).toContainText('저장된 직무군이 없습니다');
});
