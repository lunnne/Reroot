import { expect, test, type Page } from '@playwright/test';
import { openPage, showStudio } from '../support/nav';

// SYNTHETIC fictional data only (example.org). No provider call, no live model, no platform: the
// page only talks to its own origin and nothing is uploaded or published.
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
  facts: Array<{ id: string; text: string }>;
  masterEntries: Array<{ id: string }>;
  profileVersions: Array<{ seq: number; kind: string; state: string; reviewStatus: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const FACTS = ['Trained new kitchen staff on hygiene routines (profile spec).', 'Designed a stock list for the club kitchen (profile spec).', 'I want to move into logistics planning (profile spec).'];

async function setup(page: Page) {
  await page.goto('/');
  await send(page, { action: 'fact', fact: { kind: 'employment', mode: 'fact', text: FACTS[0], quote: '', source: 'manual' } });
  await send(page, { action: 'fact', fact: { kind: 'project', mode: 'fact', text: FACTS[1], quote: '', source: 'manual' } });
  await send(page, { action: 'fact', fact: { kind: 'objective', mode: 'fact', text: FACTS[2], quote: '', source: 'manual' } });
  const snap = await snapshot(page);
  const id = (t: string) => snap.facts.find((f) => f.text === t)!.id;
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } });
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Servicekraft', employer: 'Café Fiktiv', location: 'Berlin', start: { year: 2019, month: 3 }, end: { year: 2022 } }, factIds: [id(FACTS[0]!)] } });
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'project', name: 'Lagerliste Vereinsküche', role: 'Eigenes Projekt', start: { year: 2024 }, end: { year: 2024 } }, factIds: [id(FACTS[1]!)] } });
}
async function cleanup(page: Page) {
  let snap = await snapshot(page);
  for (const f of snap.facts.filter((x) => FACTS.includes(x.text))) await send(page, { action: 'remove', id: f.id });
  snap = await snapshot(page);
  for (const e of snap.masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
  expect((await snapshot(page)).profileVersions).toEqual([]);
}
// Same isolation rule as the CV specs: a failed test must not leave a master header (HEADER_EXISTS, 409) behind.
test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.goto('/');
  for (const f of (await snapshot(page)).facts.filter((x) => FACTS.includes(x.text))) await send(page, { action: 'remove', id: f.id });
  for (const e of (await snapshot(page)).masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
});
const open = async (page: Page) => {
  await page.reload();
  await openPage(page, '서류 작성');
  await showStudio(page, '프로필·포트폴리오');
  return page.getByRole('region', { name: '프로필·포트폴리오' });
};

test('profile: LinkedIn draft keeps goals apart, blocks an invented number, reviews, copies clean text and prints', async ({ page, context }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setup(page);
  const region = await open(page);
  await expect(region).toContainText('LinkedIn·Xing에 연결하거나 로그인·수집·업로드·게시를 하지 않으며');
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  const editor = region.getByRole('region', { name: '프로필 편집' });
  await expect(editor).toContainText('LinkedIn 프로필');
  await expect(editor).toContainText('Servicekraft');
  await expect(editor).toContainText('Lagerliste Vereinsküche');
  await expect(editor).toContainText(FACTS[0]!);
  await expect(editor.locator('textarea').first()).toHaveValue(/\[Headline: kurze Berufsbezeichnung/); // never an invented title
  // The aspiration sits in its own labelled section, not among the experience lines.
  const goals = editor.locator('section', { has: page.getByRole('heading', { name: /Berufliche Ziele/ }) }).last();
  await expect(goals).toContainText(FACTS[2]!);
  await expect(editor.locator('.record').filter({ hasText: FACTS[2]! })).toHaveCount(0);

  // An own headline with an invented number cannot be marked reviewed; without it, it can.
  const headline = editor.locator('textarea').first();
  await headline.fill('Teamleiter für 40 Mitarbeitende');
  await editor.getByLabel('내가 이 문장을 확인했습니다').first().check();
  const why = region.getByRole('region', { name: '근거와 한계' });
  await expect(why).toContainText('근거에 없는 숫자·직함·자격이 있는 문장 1개');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeDisabled();
  await headline.fill('Servicekraft mit Erfahrung in der Gastronomie');
  await editor.getByLabel('내가 이 문장을 확인했습니다').first().check();
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeEnabled();
  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '프로필 저장 버전' })).toContainText('버전 1 · 검토 완료 · 현재 기록과 일치');

  await region.getByLabel(/그대로 사용합니다/).check();
  await region.getByRole('button', { name: '텍스트 복사' }).click();
  await expect(region.getByRole('status').filter({ hasText: '복사했습니다' })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Mira Beispiel');
  expect(text).toContain('Servicekraft, Café Fiktiv, Berlin');
  expect(text).toContain('Servicekraft mit Erfahrung in der Gastronomie');
  expect(text).toContain('Berufliche Ziele (noch keine Erfahrung)');
  expect(text).not.toMatch(/근거|origin|verified|가설/);
  const [download] = await Promise.all([page.waitForEvent('download'), region.getByRole('button', { name: '.txt로 내려받기' }).click()]);
  expect(download.suggestedFilename()).toBe('linkedin_profile-de-v1.txt');

  await page.evaluate(() => { (window as unknown as { print: () => void }).print = () => { (window as unknown as { printed: string }).printed = document.body.dataset.printTarget ?? ''; }; });
  await region.getByRole('button', { name: '인쇄 / PDF로 저장' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: string }).printed)).toBe('profile');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  expect(await page.evaluate(() => document.body.dataset.printTarget ?? '')).toBe('');
  await page.emulateMedia({ media: 'print' });
  await expect(region.locator('.print-doc')).toBeHidden();
  await page.evaluate(() => { document.body.dataset.printTarget = 'profile'; });
  await expect(region.locator('.print-doc')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  expect([...hosts].every((h) => h.startsWith('127.0.0.1') || h.startsWith('localhost'))).toBe(true);
  await cleanup(page);
});

test('portfolio: case study with placeholders, an https-only link, private evidence kept out of the copy, stale after a master change', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setup(page);
  const region = await open(page);
  await region.getByRole('combobox', { name: /^자료/ }).selectOption('portfolio_case');
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await expect(region.getByRole('button', { name: '규칙으로 새로 만들기' })).toBeDisabled(); // a subject must be chosen
  await region.getByRole('combobox', { name: /^사례 대상/ }).selectOption({ label: 'Lagerliste Vereinsküche' });
  const build = region.getByRole('button', { name: '규칙으로 새로 만들기' });
  await build.focus();
  await page.keyboard.press('Enter');
  const editor = region.getByRole('region', { name: '프로필 편집' });
  await expect(editor).toContainText('Lagerliste Vereinsküche');
  await expect(editor.locator('textarea').first()).toHaveValue(/\[Situation: add in your own words\]/);
  await expect(editor).toContainText('비공개 근거');
  await expect(editor).toContainText(FACTS[1]!);
  await expect(region.getByRole('region', { name: '근거와 한계' })).toContainText('고용주 기밀 정보와 개인 식별 정보');
  // http is refused (the document no longer validates), https is accepted.
  const link = editor.getByLabel('내 https 링크(선택)');
  await link.fill('http://portfolio.example.org/lager');
  await expect(region.getByRole('alert')).toContainText('LINK_INVALID');
  await expect(region.getByRole('button', { name: '초안으로 저장(새 버전)' })).toBeDisabled();
  await link.fill('https://portfolio.example.org/lager');
  await expect(region.getByRole('alert')).toHaveCount(0);
  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '프로필 저장 버전' })).toContainText('버전 1 · 검토 완료');
  await region.getByLabel(/그대로 사용합니다/).check();
  await region.getByRole('button', { name: '텍스트 복사' }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Lagerliste Vereinsküche');
  expect(text).toContain('https://portfolio.example.org/lager');
  expect(text).not.toContain(FACTS[1]!); // private evidence stays out of the clean export

  const entry = await page.evaluate(async () => {
    const s: { masterEntries: Array<{ id: string; content: { kind: string } }> } = await (await fetch('/api/journal', { cache: 'no-store' })).json();
    return s.masterEntries.find((e) => e.content.kind === 'project')!.id;
  });
  const factId = (await snapshot(page)).facts.find((f) => f.text === FACTS[1])!.id;
  await send(page, { action: 'master_entry_save', id: entry, entry: { content: { kind: 'project', name: 'Lagerliste Vereinsküche 2', role: 'Eigenes Projekt', start: { year: 2024 }, end: { year: 2024 } }, factIds: [factId] } });
  const again = await open(page);
  await again.getByRole('combobox', { name: /^자료/ }).selectOption('portfolio_case');
  await again.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await again.getByRole('combobox', { name: /^사례 대상/ }).selectOption({ label: 'Lagerliste Vereinsküche 2' });
  // The same project (same entry) now has a different title: the saved version is stale, its text kept, and printing is blocked.
  await expect(again.getByRole('list', { name: '프로필 저장 버전' })).toContainText('오래됨');
  await expect(again.getByRole('list', { name: '프로필 저장 버전' })).toContainText('마스터 기록이 바뀌었습니다');
  await expect(again.getByRole('alert')).toContainText('현재 기록과 맞지 않습니다');
  await expect(again.locator('.print-doc')).toHaveCount(0);
  await cleanup(page);
});

test('profile: small screen has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await setup(page);
  const region = await open(page);
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  await expect(region.getByRole('region', { name: '프로필 편집' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await cleanup(page);
});
