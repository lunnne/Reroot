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
interface Snapshot {
  profileKey: string;
  profileRevision: number;
  facts: Array<{ id: string; text: string }>;
  jobs: Array<{ id: string; title: string; reviewRevision?: number; requirements: Array<{ quote: string }> }>;
  marketFamilies: Array<{ id: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const open = async (page: Page) => {
  await page.reload();
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  return page.getByRole('region', { name: '연결 탐색' });
};

test('connections: durable decisions survive reload, go stale, and leave with the evidence', async ({ page }) => {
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
  let snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title === 'Connections synthetic role')!;
  const fact = snap.facts.find((f) => f.text.startsWith('Restaurant service'))!;
  await send(page, {
    action: 'review', id: job.id, constraints: [],
    reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })),
  });
  const region = await open(page);
  await expect(region).toContainText('내가 저장한 결정만');
  await expect(region).toContainText('점수나 합격 가능성을 뜻하지 않습니다');

  // Evidence chain: owner's own source quote, exact job quote, relation, limit and next check.
  const card = () => region.locator('.record[data-relation="transferable"][data-target="job"]').filter({ hasText: 'onboarding of new hires' });
  await expect(card()).toContainText('I trained the new kitchen staff');
  await expect(card()).toContainText('직접 입력한 확정 경력');
  await expect(card()).toContainText('Experience with onboarding of new hires');
  await expect(card()).toContainText('규칙이 읽은 가설');
  await expect(card()).toContainText('한계:');
  await expect(card()).toContainText('다음 확인:');
  await expect(card()).toContainText('제안 · 아직 저장되지 않음');

  // No evidence is "unknown", never "gap".
  await expect(region.locator('.record[data-relation="unknown"]')).toContainText('아직 모름');
  await expect(region.locator('.record[data-relation="gap"]')).toHaveCount(0);
  await expect(region.getByRole('region', { name: '경력에서 직무로' })).toContainText('지원 준비 완료를 뜻하지 않습니다');

  // Keyboard confirm is saved and survives a reload.
  await card().getByRole('button', { name: '확인하고 저장' }).focus();
  await page.keyboard.press('Enter');
  await expect(card()).toContainText('저장됨 · 확인함');
  await open(page);
  await expect(card()).toContainText('저장됨 · 확인함');

  // Reject replaces the same decision. A fabricated edit is refused before anything is saved.
  await card().getByRole('button', { name: '거절하고 저장' }).click();
  await expect(card()).toContainText('저장됨 · 거절함');
  await card().getByRole('button', { name: '수정', exact: true }).click();
  await expect(card()).toContainText('저장 전');
  await card().getByLabel('내 문장으로 수정').fill('Trained 40 new staff members');
  await card().getByRole('button', { name: '수정해서 저장' }).click();
  await expect(card().getByRole('alert')).toContainText('근거에 없는 내용');
  await expect(card()).toContainText('저장됨 · 거절함');
  await card().getByLabel('내 문장으로 수정').fill('식당에서 신규 직원을 가르친 경험이 온보딩과 닮았다고 생각합니다.');
  await card().getByRole('button', { name: '수정해서 저장' }).click();
  await expect(card()).toContainText('저장됨 · 내 문장으로 수정함');
  await expect(card()).toContainText('내가 수정');
  await open(page);
  await expect(card()).toContainText('저장됨 · 내 문장으로 수정함');
  await expect(card()).toContainText('식당에서 신규 직원을 가르친 경험이');

  // Deleting the saved decision brings back the plain proposal.
  await card().getByRole('button', { name: '저장한 결정 삭제' }).click();
  await expect(card()).toContainText('제안 · 아직 저장되지 않음');
  await card().getByRole('button', { name: '확인하고 저장' }).click();
  await expect(card()).toContainText('저장됨 · 확인함');

  // A changed job review makes the decision stale, with its text kept in the history list.
  await send(page, {
    action: 'review', id: job.id, constraints: [],
    reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'partial', evidenceIds: [fact.id] })),
  });
  await open(page);
  await expect(card()).toContainText('이전에 저장한 결정은 오래되었습니다');
  await expect(card()).toContainText('제안 · 아직 저장되지 않음');

  // Re-deciding replaces the stale record deliberately; removing the cited fact removes it for good.
  await card().getByRole('button', { name: '확인하고 저장' }).click();
  await expect(card()).toContainText('저장됨 · 확인함');
  await send(page, { action: 'remove', id: fact.id });
  const after = await open(page);
  await expect(after).not.toContainText('저장됨 · 확인함');
  await expect(after.getByRole('heading', { name: '오래되었거나 확인할 수 없는 저장 기록' })).toHaveCount(0);
  snap = await snapshot(page);
  expect(snap.facts.some((f) => f.id === fact.id)).toBe(false);
  expect(outgoing.filter((o) => o.startsWith('POST') && o.includes('/api/') && !o.includes('/api/journal'))).toEqual([]);
});

test('connections: a family connection is built from five distinct jobs and persists', async ({ page }) => {
  await page.goto('/');
  await send(page, {
    action: 'fact',
    fact: { kind: 'technical', mode: 'fact', text: 'Built Excel sheets for weekly rotas.', quote: 'I built Excel rota sheets', source: 'manual' },
  });
  for (let n = 1; n <= 5; n += 1)
    await send(page, {
      action: 'job',
      job: { title: `Family synthetic role ${n}`, company: 'Synthetic GmbH', url: `https://jobs.example.org/family/${n}`, description: 'Requirements\nExcel is required' },
    });
  let snap = await snapshot(page);
  const jobs = snap.jobs.filter((j) => j.title.startsWith('Family synthetic role'));
  for (const job of jobs)
    await send(page, { action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) });
  snap = await snapshot(page);
  await send(page, {
    action: 'market_family_save', name: 'Excel family journey', relation: 'target', conceptKeys: ['excel'], terms: [],
    sampleJobIds: jobs.map((j) => j.id),
    observations: snap.jobs
      .filter((j) => j.title.startsWith('Family synthetic role'))
      .map((j) => ({ jobId: j.id, quote: 'Excel is required', kind: 'mandatory', category: 'skill', skillKey: 'excel', skillLabel: 'Excel', origin: 'owner', confirmed: true, ignored: false, reviewRevision: j.reviewRevision ?? 0 })),
    basis: { profileKey: snap.profileKey, profileRevision: snap.profileRevision },
  });
  const region = await open(page);
  const familySection = region.getByRole('region', { name: '직무군 단위 연결' });
  await expect(familySection).toContainText('시장 전체에 대한 주장이 아니며');
  const card = familySection.locator('.record[data-target="family"]').filter({ hasText: 'Excel' });
  await expect(card).toContainText('서로 다른 공고 5건');
  await expect(card).toContainText('내가 확인한 라벨');
  // The owner has not marked the mandatory lines met, so this is never a direct match.
  await expect(card).toContainText('전이 가능(가설)');
  await card.getByRole('button', { name: '확인하고 저장' }).click();
  await expect(card).toContainText('저장됨 · 확인함');
  await open(page);
  await expect(card).toContainText('저장됨 · 확인함');

  // Backward view is usable at the same time, with denominator and examples.
  const backward = region.getByRole('region', { name: '목표 직무에서 경력으로' });
  await expect(backward).toContainText('집계 표본 5건');

  // Dismissing one of the five jobs drops the sample below five: no family proposal is offered any
  // more, and the saved decision is kept as stale history instead of being used.
  await send(page, { action: 'disposition', id: jobs[3]!.id, status: 'dismissed', feedback: '' });
  await open(page);
  await expect(region.locator('.record[data-target="family"]')).toHaveCount(0);
  const history = region.getByRole('region', { name: '오래되었거나 확인할 수 없는 저장 기록' });
  await expect(history).toContainText('Excel');
  await expect(history).toContainText('오래됨');

  // The journal specs share one database: leave no saved family behind for the next spec. Deleting
  // the family also removes its saved connection decision (cascade).
  snap = await snapshot(page);
  for (const f of snap.marketFamilies) await send(page, { action: 'market_family_delete', id: f.id });
  expect((await snapshot(page)).marketFamilies).toEqual([]);
  await open(page);
  await expect(region.getByRole('heading', { name: '오래되었거나 확인할 수 없는 저장 기록' })).toHaveCount(0);
});

test('connections: small screen has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  await expect(page.getByRole('region', { name: '연결 탐색' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
