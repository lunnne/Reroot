import { expect, test, type Page } from '@playwright/test';

// SYNTHETIC fictional data only (example.org). No provider call, no live model.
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

test('connections: evidence chain, unknown vs gap, session-only review, no outside request', async ({ page }) => {
  const outgoing: string[] = [];
  page.on('request', (r) => outgoing.push(r.method() + ' ' + new URL(r.url()).pathname));
  await page.goto('/');
  await send(page, {
    action: 'fact',
    fact: { kind: 'employment', mode: 'fact', text: 'Restaurant service: trained new kitchen staff.', quote: 'I trained the new kitchen staff', source: 'manual' },
  });
  await send(page, {
    action: 'job',
    job: {
      title: 'Connections synthetic role', company: 'Synthetic GmbH', url: 'https://jobs.example.org/connections/1',
      description: 'Requirements\nExperience with onboarding of new hires\nKenntnisse in Python',
    },
  });
  const snap: { jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }> } = await page.evaluate(
    async () => (await fetch('/api/journal', { cache: 'no-store' })).json(),
  );
  const job = snap.jobs.find((j) => j.title === 'Connections synthetic role')!;
  await send(page, {
    action: 'review', id: job.id, constraints: [],
    reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })),
  });
  await page.reload();
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  const region = page.getByRole('region', { name: '연결 탐색' });
  await expect(region).toContainText('이번 방문에서만');
  await expect(region).toContainText('점수나 합격 가능성을 뜻하지 않습니다');

  // Evidence chain: owner's own source quote, exact job quote, relation, limit and next check.
  const card = region.locator('.record[data-relation="transferable"]').filter({ hasText: 'onboarding of new hires' });
  await expect(card).toContainText('I trained the new kitchen staff');
  await expect(card).toContainText('직접 입력한 확정 경력');
  await expect(card).toContainText('Experience with onboarding of new hires');
  await expect(card).toContainText('한계:');
  await expect(card).toContainText('다음 확인:');
  await expect(card).toContainText('제안(미검토)');

  // No evidence is "unknown", never "gap".
  const unknown = region.locator('.record[data-relation="unknown"]');
  await expect(unknown).toContainText('Kenntnisse in Python');
  await expect(unknown).toContainText('아직 모름');
  await expect(region.locator('.record[data-relation="gap"]')).toHaveCount(0);

  // Forward view: a hypothesis is never readiness, and no vacancy is invented.
  await expect(region.getByRole('region', { name: '경력에서 직무로' })).toContainText('지원 준비 완료를 뜻하지 않습니다');

  // Keyboard-reachable review, applied for this visit only.
  await card.getByRole('button', { name: '확인', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(card).toContainText('이번 방문에서 확인함');
  await card.getByRole('button', { name: '거절' }).click();
  await expect(card).toContainText('이번 방문에서 거절함');
  await card.getByRole('button', { name: '수정' }).click();
  await card.getByLabel('내 문장으로 수정').fill('Trained 40 new staff members');
  await card.getByRole('button', { name: '수정 후 확인' }).click();
  await expect(card.getByRole('alert')).toContainText('근거에 없는 내용');
  await card.getByLabel('내 문장으로 수정').fill('식당에서 신규 직원을 가르친 경험이 온보딩과 닮았다고 생각합니다.');
  await card.getByRole('button', { name: '수정 후 확인' }).click();
  await expect(card).toContainText('내가 수정');

  // Nothing was stored: a reload returns to the computed proposal, and nothing left the app.
  await page.reload();
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  await expect(page.getByRole('region', { name: '연결 탐색' }).locator('.record[data-relation="transferable"]').first()).toContainText('제안(미검토)');
  expect(outgoing.filter((o) => o.startsWith('POST') && o.includes('/api/') && !o.includes('/api/journal'))).toEqual([]);
});

test('connections: small screen has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  await expect(page.getByRole('region', { name: '연결 탐색' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
