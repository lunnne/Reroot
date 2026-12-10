import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPage, showStudio } from '../support/nav';

// SYNTHETIC fictional data only (example.org). Application Studio: one studio at a time, an editor with a
// live A4 preview that renders the same document as the printable version, and a context view. No provider,
// no model, nothing is sent. The workspace has no job removal command, so every test uses its own random title.
async function send(page: Page, command: unknown, expected = 200) {
  const status = await page.evaluate(async (c) => {
    const state: { revision: number } = await (await fetch('/api/journal', { cache: 'no-store' })).json();
    const res = await fetch('/api/journal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.revision, command: c }) });
    return res.status;
  }, command);
  expect(status).toBe(expected);
}
interface Snapshot {
  facts: Array<{ id: string; text: string }>;
  jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }>;
  applications: Array<{ id: string; jobId: string }>;
  masterEntries: Array<{ id: string }>;
  documentVersions: Array<{ seq: number; reviewStatus: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const FACT = 'Built Excel sheets for weekly staff rotas (studio spec).';
const REQ = 'Excel Kenntnisse';
const letters = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.goto('/');
  const snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => x.text === FACT)) await send(page, { action: 'remove', id: f.id });
  for (const e of (await snapshot(page)).masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
});

async function setup(page: Page) {
  await page.goto('/');
  const title = `Studio Spec ${letters()} Disponent (m/w/d)`;
  await send(page, { action: 'fact', fact: { kind: 'technical', mode: 'fact', text: FACT, quote: '', source: 'manual' } });
  await send(page, { action: 'job', job: { title, company: 'Beispiel Logistik GmbH', url: `https://jobs.example.org/studio/${letters()}`, description: `Minimum requirements:\n${REQ}\nBenefits ${letters()} included` } });
  let snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title === title)!;
  await send(page, { action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) });
  await send(page, { action: 'application_create', job: job.id });
  snap = await snapshot(page);
  const fact = snap.facts.find((f) => f.text === FACT)!;
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } });
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Disponentin', employer: 'Café Fiktiv', location: 'Berlin', start: { year: 2020, month: 1 }, end: { year: 2022, month: 6 } }, factIds: [fact.id] } });
  await page.reload();
  await openPage(page, '서류 작성');
  return { title, region: page.getByRole('region', { name: '서류 작성' }) };
}
const view = (region: Locator, name: '편집' | 'A4 미리보기' | '근거와 한계') =>
  region.getByRole('group', { name: '문서 보기' }).getByRole('button', { name, exact: true }).click();
// The studio has two controls labelled 언어 (master entry kind and document language); this is the document's.
const docLang = (region: Locator) => region.getByRole('region', { name: '문서 만들기' }).getByLabel('언어', { exact: false }).last();
const norm = (t: string) => t.replace(/\s+/g, ' ').trim();

test('studio (desktop): one studio at a time, live A4 preview equals the printable document, unsaved state is explicit', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { region } = await setup(page);
  const picker = page.getByRole('group', { name: '작업 종류' });
  for (const name of ['CV·자기소개서', '지원 자료', '프로필·포트폴리오', '면접 연습', '후속·감사 메일'])
    await expect(picker.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'CV·자기소개서' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: '지원 자료: 동기서·지원 이메일' })).toBeHidden();

  // Switching studios keeps what was typed (the studios stay mounted); nothing is saved by switching.
  await region.locator('details.master-fold > summary').click();
  await region.getByLabel('직함(공고·증명서의 표기 그대로)').fill('Typed but unsaved');
  await showStudio(page, '지원 자료');
  await expect(page.getByRole('region', { name: '지원 자료: 동기서·지원 이메일' })).toBeVisible();
  await expect(region).toBeHidden();
  await showStudio(page, 'CV·자기소개서');
  await expect(region.getByLabel('직함(공고·증명서의 표기 그대로)')).toHaveValue('Typed but unsaved');
  expect((await snapshot(page)).masterEntries).toHaveLength(2);
  await region.getByLabel('직함(공고·증명서의 표기 그대로)').fill('');

  // Build a CV: editor and preview side by side from 1100 px, no extra click.
  await region.getByRole('region', { name: '문서 만들기' }).getByLabel('대상').selectOption({ index: 1 });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  const editor = region.getByRole('region', { name: '문서 편집' });
  const preview = region.getByRole('region', { name: 'A4 미리보기' });
  await expect(editor).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(region.getByRole('status').filter({ hasText: '저장하지 않은 새 초안' })).toBeVisible();
  await expect(preview.locator('.a4-sheet h1')).toHaveText('Mira Beispiel');
  await expect(preview).toContainText('Disponentin');
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Editing updates the preview at once, without saving; the status says so.
  const line = editor.getByRole('textbox').filter({ hasText: FACT }).first();
  await line.fill(`${FACT} Kept the rota current.`);
  await expect(preview).toContainText('Kept the rota current.');
  expect((await snapshot(page)).documentVersions).toHaveLength(0);

  // Switching language or target with an unsaved draft asks first; keep editing leaves everything as is.
  await docLang(region).selectOption('en');
  const alert = region.getByRole('alert').filter({ hasText: '저장하지 않은 문서 변경' });
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: '계속 편집' }).click();
  await expect(alert).toHaveCount(0);
  await expect(docLang(region)).toHaveValue('de');
  await expect(preview).toContainText('Kept the rota current.');

  // Save as a reviewed version: the verified owner edit is confirmed, then the preview and the print area match.
  await editor.getByLabel('내가 이 문장을 확인했습니다').first().check();
  await region.getByRole('button', { name: '초안으로 저장(새 버전)' }).click();
  await expect(region.getByRole('status').filter({ hasText: '저장됨 · 초안' })).toBeVisible();
  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('status').filter({ hasText: '저장됨 · 검토 완료' })).toBeVisible();
  const print = page.locator('.print-doc');
  await expect(print).toBeVisible();
  expect(norm(await preview.locator('.a4-sheet').innerText())).toBe(norm(await print.innerText()));
  // The preview never reaches the printed page and adds no private marks to the document.
  await expect(preview.locator('[data-origin], textarea, input, img, svg, table')).toHaveCount(0);
  await expect(print.locator('.a4-sheet')).toHaveCount(0);
  const hidden = await page.evaluate(() => getComputedStyle(document.querySelector('.a4-wrap')!.closest('.no-print')!).display);
  expect(hidden).not.toBe('none'); // visible on screen; the print stylesheet hides every .no-print ancestor

  // After saving, switching is silent. Context view: exact requirement, state words, no invented claim.
  await view(region, '근거와 한계');
  const why = region.getByRole('region', { name: '근거와 한계' });
  await expect(why).toContainText(REQ);
  await expect(why).toContainText('아직 모름');
  await expect(preview).toBeHidden();
  await view(region, 'A4 미리보기');
  await expect(preview).toBeVisible();
  await docLang(region).selectOption('en');
  await expect(region.getByRole('alert')).toHaveCount(0);
});

test('studio (mobile 390): edit, preview and context are separate views of the same draft; the sheet fits without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { region } = await setup(page);
  await region.getByRole('region', { name: '문서 만들기' }).getByLabel('대상').selectOption({ index: 1 });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  const editor = region.getByRole('region', { name: '문서 편집' });
  const preview = region.getByRole('region', { name: 'A4 미리보기' });
  const context = region.getByRole('region', { name: '근거와 한계' });
  await expect(editor).toBeVisible();
  await expect(preview).toBeHidden();
  // Type a long German compound; it must reach the preview and wrap instead of clipping.
  const long = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichenverordnung und Gesundheitsdienstleistungsgesellschaft';
  await editor.getByRole('textbox').filter({ hasText: FACT }).first().fill(long);
  await view(region, 'A4 미리보기');
  await expect(preview).toBeVisible();
  await expect(editor).toBeHidden();
  await expect(preview).toContainText('Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichenverordnung');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const frame = preview.locator('.a4-frame');
  const box = await frame.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  const sheet = await preview.locator('.a4-sheet-box').boundingBox();
  expect(sheet!.width).toBeLessThanOrEqual(box!.width); // "fit" scales the sheet into the frame
  // 100% scrolls inside the frame, never the page; fit restores.
  await preview.getByRole('button', { name: '100%' }).click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await frame.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await preview.getByRole('button', { name: '화면에 맞추기' }).click();
  expect(await frame.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await view(region, '근거와 한계');
  await expect(context).toBeVisible();
  await expect(context).toContainText(REQ);
  await view(region, '편집');
  await expect(editor.getByRole('textbox').filter({ hasText: long }).first()).toBeVisible(); // the edit survived the view switches
  expect((await snapshot(page)).documentVersions).toHaveLength(0);
});

test('studio: a stale workspace revision is reported on save and nothing is overwritten', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { region } = await setup(page);
  await region.getByRole('region', { name: '문서 만들기' }).getByLabel('대상').selectOption({ index: 1 });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  await expect(region.getByRole('region', { name: '문서 편집' })).toBeVisible();
  // Another window changes the workspace after this page loaded it.
  await send(page, { action: 'fact', fact: { kind: 'project', mode: 'fact', text: `${FACT} other window`, quote: '', source: 'manual' } });
  await region.getByRole('button', { name: '초안으로 저장(새 버전)' }).click();
  await expect(page.getByText('다른 창에서 변경했습니다')).toBeVisible();
  expect((await snapshot(page)).documentVersions).toHaveLength(0);
  const snap = await snapshot(page);
  for (const f of snap.facts.filter((x) => x.text.endsWith('other window'))) await send(page, { action: 'remove', id: f.id });
});

test('studio: keyboard reaches the picker and the view switch; reduced motion removes transitions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page);
  const picker = page.getByRole('group', { name: '작업 종류' });
  const second = picker.getByRole('button', { name: '지원 자료', exact: true });
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  const d = await second.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(parseFloat(d)).toBe(0);
  await picker.getByRole('button', { name: 'CV·자기소개서', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(picker.getByRole('button', { name: 'CV·자기소개서', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
