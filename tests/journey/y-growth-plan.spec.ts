import { expect, test, type Page } from '@playwright/test';

// SYNTHETIC fictional data only (example.org). No provider call, no live model, no web search.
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
  jobs: Array<{ id: string; title: string; reviewRevision?: number; requirements: Array<{ quote: string }> }>;
  marketFamilies: Array<{ id: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const open = async (page: Page) => {
  await page.reload();
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  return page.getByRole('region', { name: '성장 계획' });
};
const SQL = 'SQL Kenntnisse erforderlich';
const XLS = 'Excel is required';

test('growth plan: gap before unknown, estimates are editable, resources only from the owner, nothing is saved', async ({ page }) => {
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET') posts.push(new URL(r.url()).pathname); });
  await page.goto('/');
  await send(page, {
    action: 'fact',
    fact: { kind: 'employment', mode: 'fact', text: 'Restaurant service: trained new kitchen staff.', quote: 'I trained the new kitchen staff', source: 'manual' },
  });
  for (let n = 1; n <= 5; n += 1)
    await send(page, {
      action: 'job',
      job: { title: `Plan synthetic role ${n}`, company: 'Synthetic GmbH', url: `https://jobs.example.org/plan/${n}`, description: `Requirements\n${SQL}\n${XLS}` },
    });
  let snap = await snapshot(page);
  const jobs = snap.jobs.filter((j) => j.title.startsWith('Plan synthetic role'));
  for (const job of jobs)
    await send(page, {
      action: 'review', id: job.id, constraints: [],
      reviews: job.requirements.map((r) => ({ quote: r.quote, status: r.quote === SQL ? 'gap' : 'unknown', evidenceIds: [] })),
    });
  snap = await snapshot(page);
  const obs = (j: { id: string; reviewRevision?: number }, quote: string, key: string, label: string) => ({
    jobId: j.id, quote, kind: 'mandatory', category: 'skill', skillKey: key, skillLabel: label, origin: 'owner', confirmed: true, ignored: false, reviewRevision: j.reviewRevision ?? 0,
  });
  await send(page, {
    action: 'market_family_save', name: 'Plan family journey', relation: 'target', conceptKeys: ['sql', 'excel'], terms: [],
    sampleJobIds: jobs.map((j) => j.id),
    observations: snap.jobs
      .filter((j) => j.title.startsWith('Plan synthetic role'))
      .flatMap((j) => [obs(j, SQL, 'sql', 'SQL'), obs(j, XLS, 'excel', 'Excel')]),
    basis: { profileKey: snap.profileKey, profileRevision: snap.profileRevision },
  });
  const region = await open(page);
  posts.length = 0; // only what the UI itself sends from here on
  await expect(region).toContainText('이번 방문에서만 · 저장되지 않음');
  await expect(region).toContainText('고유 공고 기준');

  // Mandatory gap first; the unknown requirement gets a verification task, not training.
  const items = region.locator('ol > li.record');
  await expect(items.nth(0)).toContainText('SQL');
  await expect(items.nth(0)).toContainText('역량 키우기');
  await expect(items.nth(0)).toContainText('차이로 표시');
  await expect(items.nth(1)).toContainText('Excel');
  await expect(items.nth(1)).toContainText('먼저 확인');
  await expect(items.nth(1)).toContainText('학습 과제를 만들지 않습니다');
  await expect(items.nth(0)).toContainText('역량이 확인된 것은 아닙니다');
  await items.nth(0).getByText('근거가 된 공고 요건').click();
  await expect(items.nth(0)).toContainText(SQL);

  // Owner-edited effort and a shrinking capacity change the allocation; nothing invents a date.
  const effort = items.nth(0).getByLabel(/소요 시간/);
  await effort.fill('90');
  await expect(items.nth(0)).toContainText('내가 입력');
  await region.getByLabel('주당 시간').fill('1');
  await region.getByLabel('기간(주)').fill('1');
  await expect(region).toContainText('기간 안에 담기지 않은 항목');
  await region.getByLabel('주당 시간').fill('0');
  await expect(region.getByRole('alert')).toContainText('허용 범위를 벗어났습니다');
  await region.getByLabel('주당 시간').fill('6');
  await region.getByLabel('기간(주)').fill('4');

  // Resources: only an https link the owner types; status is never "verified" unless the owner says so.
  await expect(items.nth(0)).toContainText('자료를 찾아 주거나 추천하지 않습니다');
  await items.nth(0).getByLabel('자료 이름').fill('Mein Kurs');
  await items.nth(0).getByLabel('https 링크').fill('http://example.org/kurs');
  await items.nth(0).getByRole('button', { name: '자료 추가' }).click();
  await expect(items.nth(0).getByRole('alert')).toBeVisible();
  await items.nth(0).getByLabel('https 링크').fill('https://example.org/kurs');
  await items.nth(0).getByRole('button', { name: '자료 추가' }).click();
  await expect(items.nth(0).getByRole('link', { name: 'Mein Kurs' })).toHaveAttribute('href', 'https://example.org/kurs');
  await expect(items.nth(0)).toContainText('내가 넣음 · 확인 전');

  // Apply while learning is independent of the plan. A mandatory gap is shown as blocked work, never applied for.
  const apply = region.getByRole('heading', { name: '배우면서 지원하기' });
  await expect(apply).toBeVisible();
  await expect(region).toContainText('지원은 자동으로 하지 않습니다');

  // Accepting is session-only. Nothing in this flow wrote to the server.
  await region.getByRole('button', { name: '이 계획 수락(이번 방문에서만)' }).click();
  await expect(region).toContainText('수락한 계획과 현재 근거가 같습니다');
  expect(posts).toEqual([]);

  // Reload: the edit is gone (explicitly session-only).
  const again = await open(page);
  await expect(again.locator('ol > li.record').nth(0).getByLabel(/소요 시간/)).toHaveValue('240');

  // Keyboard: the controls are reachable in order.
  await again.getByLabel('목표 직무군').focus();
  await page.keyboard.press('Tab');
  await expect(again.getByLabel('주당 시간')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(again.getByLabel('기간(주)')).toBeFocused();

  // Leave no saved family behind: the journal specs share one database.
  snap = await snapshot(page);
  for (const f of snap.marketFamilies) await send(page, { action: 'market_family_delete', id: f.id });
  const empty = await open(page);
  await expect(empty).toContainText('저장한 직무군이 없습니다');
});

test('growth plan: small screen has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: '성장 탐색', exact: true }).click();
  await expect(page.getByRole('region', { name: '성장 계획' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
