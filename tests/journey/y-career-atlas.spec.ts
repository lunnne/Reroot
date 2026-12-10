import { expect, test, type Page } from '@playwright/test';
import { expectPage, openPage } from '../support/nav';

// SYNTHETIC fictional data only (example.org). The Atlas is a read-only computed view: no provider,
// no model, no write. The visual prototype is shown only with the explicit synthetic query flag.
async function send(page: Page, command: unknown) {
  const status = await page.evaluate(async (c) => {
    const state: { revision: number } = await (await fetch('/api/journal', { cache: 'no-store' })).json();
    const res = await fetch('/api/journal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.revision, command: c }) });
    return res.status;
  }, command);
  expect(status).toBe(200);
}
interface Snapshot {
  revision: number;
  facts: Array<{ id: string; text: string }>;
  jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const F1 = 'Trained new kitchen staff on hygiene routines (atlas spec).';
const ONBOARD = 'Experience with onboarding of new hires';
const PYTHON = 'Kenntnisse in Python';
const SQLQ = 'Erfahrung mit SQL';

async function setup(page: Page, n: number, query = '') {
  const title = `Atlas Spec Role ${n}`;
  await page.goto('/' + query);
  await send(page, { action: 'fact', fact: { kind: 'employment', mode: 'fact', text: F1, quote: 'atlas quote', source: 'manual' } });
  await send(page, { action: 'job', job: { title, company: 'Synthetic GmbH', url: `https://jobs.example.org/atlas-spec/${n}`, description: `Requirements\n${ONBOARD}\n${PYTHON}\n${SQLQ}` } });
  const snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title === title)!;
  const fact = snap.facts.find((f) => f.text === F1)!;
  await send(page, {
    action: 'review', id: job.id, constraints: [],
    reviews: job.requirements.map((r) => ({ quote: r.quote, kind: 'mandatory', status: r.quote === ONBOARD ? 'met' : r.quote === PYTHON ? 'gap' : 'unknown', evidenceIds: r.quote === ONBOARD ? [fact.id] : [] })),
  });
  return { title };
}
async function cleanup(page: Page) {
  const snap = await snapshot(page);
  for (const f of snap.facts.filter((x) => x.text === F1)) await send(page, { action: 'remove', id: f.id });
}
const open = async (page: Page) => {
  await page.reload();
  await openPage(page, '커리어 지도');
  return page.getByRole('region', { name: '커리어 지도' });
};

test('atlas: text-first exploration keeps gap and unknown apart, is keyboard operable, read-only and local', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  const writes: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && !r.url().startsWith('data:')) writes.push(r.method() + ' ' + r.url()); });
  await setup(page, 1);
  const region = await open(page);
  writes.length = 0; // setup seeded through real commands; from here on the Atlas must stay read-only
  await expect(region).toContainText('읽기 전용 보기');
  await expect(region).toContainText('아직 모름은 차이가 아니며');
  const before = (await snapshot(page)).revision;
  const gap = region.getByRole('region', { name: '차이로 표시한 요건' });
  const unknown = region.getByRole('region', { name: '아직 모르는 요건' });
  await expect(gap).toContainText(PYTHON);
  await expect(unknown).toContainText(SQLQ);
  await expect(gap).not.toContainText(SQLQ);

  // Keyboard: arrows move between items, Enter selects and focus lands in the detail panel.
  const first = region.getByRole('region', { name: '내 경험(확정한 근거)' }).getByRole('button', { name: new RegExp("Trained new kitchen") });
  await first.focus();
  await page.keyboard.press('Enter');
  const detail = region.getByRole('region', { name: '선택한 항목' });
  await expect(detail).toBeFocused();
  await expect(detail).toContainText(F1);
  await unknown.getByRole('button', { name: new RegExp(SQLQ) }).focus();
  await page.keyboard.press('Enter');
  await expect(detail).toContainText(SQLQ);
  await expect(detail).toContainText('모름은 차이가 아니며');
  await expect(detail).toContainText('내 현재 평가: 아직 모름');

  // Rule hypotheses stay out of the path until the owner asks for them, and are labelled.
  await region.getByRole('region', { name: '내 경험(확정한 근거)' }).getByRole('button', { name: new RegExp("Trained new kitchen") }).click();
  await expect(detail).toContainText('이어지는 경로');
  await expect(detail).not.toContainText('규칙 가설(미결정)');
  await region.getByLabel(/규칙 가설도 보기/).check();
  await expect(detail).toContainText('규칙 가설(미결정)');

  // Filter and search never hide silently.
  await region.getByRole('searchbox', { name: /^검색/ }).fill('python');
  await expect(region.getByRole('status').filter({ hasText: '필터로 숨긴 항목' })).toBeVisible();
  await expect(gap).toContainText(PYTHON);
  await region.getByRole('searchbox', { name: /^검색/ }).fill('zzz no match');
  await expect(region).toContainText('조건에 맞는 항목이 없습니다');
  await region.getByRole('searchbox', { name: /^검색/ }).fill('');

  // Navigation only opens an existing section.
  await unknown.getByRole('button', { name: new RegExp(SQLQ) }).click();
  await region.getByRole('button', { name: '공고 연구에서 이 공고 열기' }).click();
  await expectPage(page, '공고 연구');
  expect((await snapshot(page)).revision).toBe(before);
  expect(writes).toEqual([]);
  expect([...hosts].every((h) => h.startsWith('127.0.0.1') || h.startsWith('localhost'))).toBe(true);
  await expect(page.getByRole('region', { name: '커리어 지도' })).toHaveCount(0);
  await cleanup(page);
});

test('atlas: the visual layer is off for real data and only a labelled synthetic prototype with the explicit flag', async ({ page }) => {
  await setup(page, 2);
  let region = await open(page);
  await expect(region).toContainText('시각 지도는 실제 데이터에는 아직 켜지 않았습니다');
  await expect(region.getByRole('region', { name: '시각 지도 프로토타입' })).toHaveCount(0);

  await page.goto('/?atlas-prototype=synthetic');
  region = await open(page);
  const proto = region.getByRole('region', { name: '시각 지도 프로토타입' });
  await expect(proto).toContainText('실제 데이터에는 아직 승인되지 않은 프로토타입');
  await expect(proto.getByRole('list', { name: '범례' })).toContainText('점선: 규칙 가설');
  await region.getByLabel(/규칙 가설도 보기/).check();
  await region.getByRole('region', { name: '내 경험(확정한 근거)' }).getByRole('button', { name: new RegExp("Trained new kitchen") }).click();
  const svg = proto.getByRole('group', { name: /^경로:/ });
  await expect(svg).toBeVisible();
  // Every drawn node is a keyboard-reachable button with a text equivalent.
  const nodes = svg.getByRole('button');
  expect(await nodes.count()).toBeGreaterThan(1);
  await nodes.first().focus();
  await page.keyboard.press('Enter');
  await expect(region.getByRole('region', { name: '선택한 항목' })).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.setViewportSize({ width: 1280, height: 900 });
  await region.getByRole('region', { name: '내 경험(확정한 근거)' }).getByRole('button', { name: new RegExp("Trained new kitchen") }).click();
  await proto.screenshot({ path: 'docs/atlas-prototype/atlas-prototype-desktop.png' });
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await proto.screenshot({ path: 'docs/atlas-prototype/atlas-prototype-mobile.png' });
  await page.goto('/');
  await cleanup(page);
});

test('atlas: small screen text view has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await setup(page, 3);
  const region = await open(page);
  await expect(region.getByRole('region', { name: '아직 모르는 요건' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await cleanup(page);
});

test('atlas: path rows, nonmodal detail, Escape returns to the opened row, filters reset, no real-data graph', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setup(page, 4);
  const region = await open(page);
  const unknown = region.getByRole('region', { name: '아직 모르는 요건' });
  const detail = region.getByRole('region', { name: '선택한 항목' });
  // Secondary filters stay behind one disclosure; search and the hypothesis switch are always visible.
  await expect(region.getByRole('searchbox', { name: /^검색/ })).toBeVisible();
  await expect(region.getByLabel(/규칙 가설도 보기/)).toBeVisible();
  const more = region.getByText('세부 필터', { exact: false });
  await expect(more).toBeVisible();
  // Text legend names every connection state in words, not by colour alone.
  await expect(region.getByRole('list', { name: '연결 상태 안내' })).toContainText('내가 확인한 연결');

  // Opening an item puts the focus in the detail panel; Escape returns to that exact row.
  const row = unknown.getByRole('button', { name: new RegExp(SQLQ) }).first(); // earlier specs leave their own synthetic jobs behind
  await row.click();
  await expect(detail).toBeFocused();
  await expect(detail).toContainText('모름은 차이가 아니며');
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute('aria-pressed', 'true'); // the selection itself persists

  // A narrowed list explains itself and one button restores everything.
  await region.getByRole('searchbox', { name: /^검색/ }).fill('zzz no match');
  await expect(region).toContainText('조건에 맞는 항목이 없습니다');
  await region.getByRole('button', { name: '필터 초기화' }).click();
  await expect(region.getByRole('searchbox', { name: /^검색/ })).toHaveValue('');
  await expect(row).toBeVisible();

  // Small screen: the same detail follows the list, with a back button to the opened row.
  await page.setViewportSize({ width: 375, height: 800 });
  await row.click();
  await expect(detail).toBeFocused();
  await detail.getByRole('button', { name: '← 목록으로' }).click();
  await expect(row).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // Still no visual layer for real data.
  await expect(region.getByRole('region', { name: '시각 지도 프로토타입' })).toHaveCount(0);
  await expect(region).toContainText('시각 지도는 실제 데이터에는 아직 켜지 않았습니다');
  await cleanup(page);
});
