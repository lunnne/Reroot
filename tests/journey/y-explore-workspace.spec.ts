import { expect, test, type Page } from '@playwright/test';
import { expectPage, openPage, showJobForm } from '../support/nav';

// SYNTHETIC fictional data only (example.org). The Explore workspace (공고 연구) separates adding or
// searching, the saved vacancies and the selected vacancy. No provider is called, no model, no remote.
async function send(page: Page, command: unknown, expected = 200) {
  const status = await page.evaluate(async (c) => {
    const state: { revision: number } = await (await fetch('/api/journal', { cache: 'no-store' })).json();
    const res = await fetch('/api/journal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.revision, command: c }) });
    return res.status;
  }, command);
  expect(status).toBe(expected);
}
interface Snapshot { revision: number; facts: Array<{ id: string; text: string }>; jobs: Array<{ id: string; title: string }> }
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const FACT = 'Coordinated onboarding for new colleagues (explore spec).';
// The workspace has no vacancy removal command, so every run uses its own synthetic titles and text.
const RUN = Date.now().toString(36);
let A = '';
let B = '';
let RUNT = RUN;
test.beforeEach(() => {
  // Random letters, so the duplicate check never merges two tests or two runs.
  const word = Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
  RUNT = `${word}-${RUN}`;
  REQ_A = `Experience with onboarding of new hires in the ${word} team`;
  REQ_B = `Kenntnisse in Python für das ${word} Team`;
  A = `Explore Spec Role A ${RUNT}`;
  B = `Explore Spec Role B ${RUNT}`;
});
let REQ_A = '';
let REQ_B = '';
const text = (req: string) => `Requirements\n${req}\nSynthetic posting for ${RUNT.replace(/[-0-9]/g, '')} team`;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function cleanup(page: Page) {
  const snap = await snapshot(page);
  for (const f of snap.facts.filter((x) => x.text === FACT)) await send(page, { action: 'remove', id: f.id });
}
async function addJob(page: Page, title: string, requirement: string) {
  await showJobForm(page);
  await page.getByLabel('직무명').fill(title);
  await page.getByLabel('원문 링크').fill(`https://jobs.example.org/explore-spec/${RUNT}/${encodeURIComponent(title)}`);
  await page.getByLabel('공고 원문', { exact: true }).fill(text(requirement));
  await page.getByRole('button', { name: '공고 기록', exact: true }).click();
}

test('explore (desktop): list, add form and detail are visible together; unsaved review edits are never dropped silently', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await send(page, { action: 'fact', fact: { kind: 'employment', mode: 'fact', text: FACT, quote: 'explore quote', source: 'manual' } });
  await page.reload();
  await openPage(page, '공고 연구');
  // Wide screens show all panes and no pane switcher.
  await expect(page.getByRole('group', { name: '공고 연구 보기' })).toBeHidden();
  await addJob(page, A, REQ_A);
  await expect(page.getByRole('heading', { name: A, exact: true })).toBeVisible();
  await expect(page.getByLabel('직무명')).toBeVisible();
  await expect(page.getByLabel('직무명')).toHaveValue('');
  await addJob(page, B, REQ_B);
  await expect(page.getByRole('heading', { name: B, exact: true })).toBeVisible();
  const list = page.getByRole('region', { name: '저장한 공고' });
  await expect(list.getByRole('button', { name: new RegExp(`Role A ${RUNT}`) })).toBeVisible();
  await expect(list.getByRole('button', { name: new RegExp(`Role B ${RUNT}`) })).toHaveAttribute('aria-current', 'true');
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Group, exact quote, one next action and the unknown-is-not-met rule.
  await list.getByRole('button', { name: new RegExp(`Role A ${RUNT}`) }).click();
  const detail = page.locator('.analysis');
  await expect(detail.getByRole('heading', { name: A, exact: true })).toBeVisible();
  await expect(detail).toContainText(REQ_A);
  await expect(detail).toContainText('다음 행동');
  await expect(detail).toContainText('점수나 합격 가능성이 아닙니다');
  await expect(detail.getByText('확인 필요', { exact: false }).first()).toBeVisible();

  // An unsaved judgement is flagged, and moving to another vacancy asks first.
  await detail.getByRole('combobox', { name: '판단', exact: true }).first().selectOption('met');
  await expect(detail.getByRole('status').filter({ hasText: '저장하지 않은 변경' })).toBeVisible();
  await list.getByRole('button', { name: new RegExp(`Role B ${RUNT}`) }).click();
  await expect(page.getByRole('alert').filter({ hasText: '저장하지 않은 검토 변경' })).toBeVisible();
  await page.getByRole('button', { name: '계속 편집' }).click();
  await expect(page.getByRole('combobox', { name: '검토할 공고' })).toHaveValue((await snapshot(page)).jobs.find((j) => j.title === A)!.id);
  await expect(detail.getByRole('combobox', { name: '판단', exact: true }).first()).toHaveValue('met');

  // Save with owner evidence, then the change is no longer pending and the move is silent.
  await detail.getByText('경력 근거 선택', { exact: true }).first().click();
  await detail.getByLabel(FACT, { exact: true }).first().check();
  await detail.getByRole('button', { name: '매칭 검토 저장' }).click();
  await expect(page.getByText(`지원 근거 · ${FACT}`)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '저장하지 않은 변경' })).toHaveCount(0);
  await list.getByRole('button', { name: new RegExp(`Role B ${RUNT}`) }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.analysis').getByRole('heading', { name: B, exact: true })).toBeVisible();
  // A pending edit can also be discarded on purpose.
  await page.locator('.analysis').getByRole('combobox', { name: '판단', exact: true }).first().selectOption('gap');
  await list.getByRole('button', { name: new RegExp(`Role A ${RUNT}`) }).click();
  await page.getByRole('button', { name: '변경을 버리고 이동' }).click();
  await expect(page.locator('.analysis').getByRole('heading', { name: A, exact: true })).toBeVisible();
  const ids = await snapshot(page);
  expect(ids.jobs.filter((j) => j.title === A)).toHaveLength(1); // no duplicate records

  // Navigation only opens existing pages, and the selection survives a round trip.
  await page.locator('.analysis').getByRole('button', { name: '성장 탐색 열기' }).click();
  await expectPage(page, '성장 탐색');
  await openPage(page, '공고 연구');
  await expect(page.locator('.analysis').getByRole('heading', { name: A, exact: true })).toBeVisible();
  await page.locator('.analysis').getByRole('button', { name: '커리어 지도 열기' }).click();
  await expectPage(page, '커리어 지도');
  await cleanup(page);
});

test('explore (mobile): one focused pane at a time, selection persists, no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await openPage(page, '공고 연구');
  const tabs = page.getByRole('group', { name: '공고 연구 보기' });
  await expect(tabs).toBeVisible();
  await addJob(page, A, REQ_A);
  // The new vacancy opens in the detail pane; the add form is not on screen at the same time.
  await expect(page.getByRole('heading', { name: A, exact: true })).toBeVisible();
  await expect(page.getByLabel('직무명')).toBeHidden();
  await tabs.getByRole('button', { name: /^저장한 공고/ }).click();
  const row = page.getByRole('region', { name: '저장한 공고' }).getByRole('button', { name: new RegExp(`Role A ${RUNT}`) });
  await expect(row).toBeVisible();
  await expect(page.locator('.analysis')).toBeHidden();
  await row.click();
  await expect(page.locator('.analysis')).toBeVisible();
  await page.getByRole('button', { name: '← 저장한 공고' }).click();
  await expect(page.getByRole('region', { name: '저장한 공고' })).toBeVisible();
  await tabs.getByRole('button', { name: '선택한 공고' }).click();
  await expect(page.locator('.analysis').getByRole('heading', { name: A, exact: true })).toBeVisible();
  for (const name of ['찾기·추가', /^저장한 공고/, '선택한 공고'] as const) {
    await tabs.getByRole('button', { name }).click();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  }
  await cleanup(page);
});

test('explore: a stale revision is reported and nothing is overwritten', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await openPage(page, '공고 연구');
  await addJob(page, A, REQ_A);
  await expect(page.locator('.analysis').getByRole('heading', { name: A, exact: true })).toBeVisible();
  // Another window changes the workspace after this page loaded it.
  await send(page, { action: 'fact', fact: { kind: 'employment', mode: 'fact', text: FACT, quote: 'explore quote', source: 'manual' } });
  await page.locator('.analysis').getByRole('combobox', { name: '판단', exact: true }).first().selectOption('met');
  await page.locator('.analysis').getByRole('button', { name: '매칭 검토 저장' }).click();
  await expect(page.getByText('다른 창에서 변경했습니다')).toBeVisible();
  const snap = await snapshot(page);
  expect(snap.jobs.filter((j) => j.title === A)).toHaveLength(1);
  await cleanup(page);
});
