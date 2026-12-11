import { expect, test, type Page } from '@playwright/test';
// pdf.js reads the Chromium-generated PDF back: this checks text, order and layout of the real
// print output, not a screenshot.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { openPage } from '../support/nav';

// SYNTHETIC fictional data only (example.org). No provider call, no live model, no external PDF service.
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
  jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }>;
  applications: Array<{ id: string; jobId: string }>;
  masterEntries: Array<{ id: string; content: { kind: string } }>;
  documentVersions: Array<{ seq: number; state: string; reviewStatus: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const open = async (page: Page) => {
  await page.reload();
  await openPage(page, '서류 작성');
  return page.getByRole('region', { name: '서류 작성' });
};
// The master record is a disclosure and the document has edit / preview / context views (one at a time on small screens).
const openMaster = async (region: ReturnType<Page['getByRole']>) => {
  const fold = region.locator('details.master-fold');
  if (!(await fold.evaluate((el: HTMLDetailsElement) => el.open))) await fold.locator(':scope > summary').click();
};
const view = (region: ReturnType<Page['getByRole']>, name: '편집' | 'A4 미리보기' | '근거와 한계') =>
  region.getByRole('group', { name: '문서 보기' }).getByRole('button', { name, exact: true }).click();
const F1 = 'Trained new kitchen staff on hygiene routines.';
const F2 = 'Built Excel sheets for weekly staff rotas.';
const F3 = '고객 응대를 담당했다.';

// The journal specs share one database. A failed test must not leave its synthetic records behind:
// a left-over header made later specs fail with HEADER_EXISTS (409) and hide the first real failure.
test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  await page.goto('/');
  const snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => [F1, F2, F3].includes(x.text))) await send(page, { action: 'remove', id: f.id });
  for (const e of (await snapshot(page)).masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
});

test('cv studio: master record, tailored German CV, review, versions, clean ATS print output', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await page.goto('/');
  for (const [kind, text] of [['employment', F1], ['technical', F2], ['employment', F3]] as const)
    await send(page, { action: 'fact', fact: { kind, mode: 'fact', text, quote: '', source: 'manual' } });
  await send(page, { action: 'job', job: { title: 'Logistikplaner (m/w/d)', company: 'Beispiel GmbH', url: 'https://jobs.example.org/cv-studio/1', description: 'Minimum requirements:\nExcel Kenntnisse' } });
  let snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title.startsWith('Logistikplaner'))!;
  await send(page, { action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) });
  await send(page, { action: 'application_create', job: job.id });
  snap = await snapshot(page);
  const f1 = snap.facts.find((f) => f.text === F1)!;
  const f2 = snap.facts.find((f) => f.text === F2)!;
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } });
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'language', name: 'Deutsch', level: 'Muttersprache' }, factIds: [] } });

  const region = await open(page);
  await expect(region).toContainText('내가 확정한 경력 기록');
  await expect(region).toContainText('번역하거나 다듬지 않으므로');

  // Master record entry through the keyboard-reachable form. A missing end date stays a placeholder.
  await openMaster(region);
  await region.getByLabel('직함(공고·증명서의 표기 그대로)').fill('Servicekraft');
  await region.getByLabel('회사·기관').fill('Café Fiktiv');
  await region.getByLabel('시작(YYYY 또는 YYYY-MM, 모르면 비움)').fill('2019-03');
  await region.getByLabel(F1).check();
  await region.getByLabel(F2).check();
  await region.getByRole('button', { name: '항목 저장' }).click();
  await expect(region.getByRole('list').first()).toContainText('Servicekraft');
  await region.getByLabel('종료(YYYY, YYYY-MM, 또는 present)').fill('später');
  await region.getByLabel('직함(공고·증명서의 표기 그대로)').fill('X');
  await region.getByRole('button', { name: '항목 저장' }).click();
  await expect(region.getByRole('alert')).toContainText('YYYY');

  // Tailored German CV for the saved application.
  await region.getByLabel('대상').selectOption({ label: 'Logistikplaner (m/w/d) · Beispiel GmbH' });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  const editor = region.getByRole('region', { name: '문서 편집' });
  await expect(editor).toContainText('Berufserfahrung');
  await expect(editor).toContainText('Servicekraft');
  await expect(editor).toContainText('[Ende fehlt]'); // no end date was entered: a visible placeholder, not a guess
  await expect(editor).toContainText(F2);
  await expect(editor).not.toContainText(F1); // no tie to this role: dropped from the tailored version
  await view(region, '근거와 한계');
  const why = region.getByRole('region', { name: '근거와 한계' });
  await expect(why).toContainText('Excel Kenntnisse'); // the exact stored requirement is the stated reason
  await expect(why).toContainText('아직 모름');
  await expect(why).toContainText('충족했다고 주장하지 않습니다');
  await view(region, '편집');
  await expect(editor).toContainText('공고 요건과 겹침');

  // An owner edit starts unverified and blocks "reviewed"; an invented number blocks it even when verified.
  const reviewedBtn = region.getByRole('button', { name: '검토 완료로 저장(새 버전)' });
  const sheetLine = editor.getByRole('textbox').filter({ hasText: F2 });
  await sheetLine.fill(`${F2} Cut waste by 40%.`);
  await expect(reviewedBtn).toBeDisabled();
  await editor.getByLabel('내가 이 문장을 확인했습니다').check();
  await expect(reviewedBtn).toBeDisabled();
  await view(region, '근거와 한계');
  await expect(why).toContainText('근거에 없는 숫자·직함·자격이 있는 문장 1개');
  await view(region, '편집');
  await sheetLine.fill(`${F2} Kept the rota current.`);
  await editor.getByLabel('내가 이 문장을 확인했습니다').check();
  await expect(reviewedBtn).toBeEnabled();

  // Save a draft, then a reviewed version: append-only, newest listed last, both current.
  await region.getByRole('button', { name: '초안으로 저장(새 버전)' }).click();
  const versions = region.getByRole('list', { name: '저장된 버전' });
  await expect(versions).toContainText('버전 1 · 초안 · 현재 기록과 일치');
  await reviewedBtn.click();
  await expect(versions).toContainText('버전 2 · 검토 완료 · 현재 기록과 일치');
  expect((await snapshot(page)).documentVersions.map((v) => v.seq)).toEqual([1, 2]);

  // Clean output: no provenance, ATS-friendly single column, selectable text in reading order.
  const print = page.locator('.print-doc');
  await expect(print).toBeVisible();
  await expect(print.locator('h1')).toHaveText('Mira Beispiel');
  const clean = await print.innerText();
  expect(clean).toContain('Berufserfahrung');
  expect(clean).not.toMatch(/내가 직접 수정|고정 문구|verified|origin|owner_edit|own-/);
  await expect(print.locator('[data-origin], [data-placeholder], textarea, input, table, img, svg')).toHaveCount(0);
  const ack = region.getByLabel(/그대로 인쇄합니다/);
  await expect(ack).toBeVisible(); // a placeholder is left (the end date): an intentional decision is required
  await expect(region.getByRole('button', { name: '인쇄 / PDF로 저장' })).toBeDisabled();
  await ack.check();
  await expect(region.getByRole('button', { name: '인쇄 / PDF로 저장' })).toBeEnabled();

  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4', printBackground: false });
  await page.emulateMedia({ media: 'screen' });
  const doc = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise;
  const items: Array<{ str: string; x: number; y: number }> = [];
  let width = 0;
  for (let p = 1; p <= doc.numPages; p += 1) {
    const pg = await doc.getPage(p);
    width = pg.getViewport({ scale: 1 }).width;
    for (const it of (await pg.getTextContent()).items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const t = it.transform as number[];
      items.push({ str: it.str, x: t[4]!, y: t[5]! - (p - 1) * 10000 });
    }
  }
  const text = items.map((i) => i.str).join(' ');
  expect(doc.numPages).toBe(1);
  expect(text).toContain('Mira Beispiel');
  // Reading order: header, profile, experience, languages, each after the previous.
  const at = (s: string) => text.indexOf(s);
  expect(at('Mira Beispiel')).toBeLessThan(at('Profil'));
  expect(at('Profil')).toBeLessThan(at('Berufserfahrung'));
  expect(at('Berufserfahrung')).toBeLessThan(at('Servicekraft'));
  expect(at('Servicekraft')).toBeLessThan(at('Sprachen'));
  expect(at('Sprachen')).toBeLessThan(at('Muttersprache'));
  // One column: the stream goes top to bottom and nothing starts in a right-hand column.
  for (let i = 1; i < items.length; i += 1) expect(items[i]!.y).toBeLessThanOrEqual(items[i - 1]!.y + 1);
  // Every visual line starts at the left margin or a small indent; a second column would start far right.
  const starts = new Map<number, number>();
  for (const i of items) starts.set(Math.round(i.y), Math.min(starts.get(Math.round(i.y)) ?? Infinity, i.x));
  expect(Math.max(...starts.values())).toBeLessThan(width * 0.25);
  // The application interface and provenance never reach the PDF.
  expect(text).not.toMatch(/서류 작성|인쇄|근거|내가 직접|고정 문구|verified|origin/);

  // The master record changes: the saved versions turn stale (text kept) and printing is blocked.
  snap = await snapshot(page);
  const exp = snap.masterEntries.find((e) => e.content.kind === 'employment')!;
  await send(page, { action: 'master_entry_save', id: exp.id, entry: { content: { kind: 'employment', title: 'Servicekraft Spätschicht', employer: 'Café Fiktiv', location: '', start: { year: 2019, month: 3 }, end: { year: 2022 } }, factIds: [f1.id, f2.id] } });
  const again = await open(page);
  await again.getByLabel('대상').selectOption({ label: 'Logistikplaner (m/w/d) · Beispiel GmbH' });
  await expect(again.getByRole('list', { name: '저장된 버전' })).toContainText('오래됨');
  await expect(again.getByRole('list', { name: '저장된 버전' })).toContainText('마스터 기록이 바뀌었습니다');
  await expect(again.getByRole('alert')).toContainText('현재 기록과 맞지 않습니다');
  await expect(again.locator('.print-doc')).toHaveCount(0);
  await again.getByRole('list', { name: '저장된 버전' }).getByRole('button', { name: '열기' }).first().click();
  await expect(again.getByRole('region', { name: '문서 편집' })).toContainText('Servicekraft');

  // Only the app itself was contacted.
  expect([...hosts].every((h) => h.startsWith('127.0.0.1') || h.startsWith('localhost'))).toBe(true);

  // Leave nothing behind: the journal specs share one database.
  snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => [F1, F2, F3].includes(x.text))) await send(page, { action: 'remove', id: f.id });
  for (const e of (await snapshot(page)).masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
  expect((await snapshot(page)).documentVersions).toEqual([]);
});

test('cv studio: cover letter from stored records, keyboard build, visible placeholders', async ({ page }) => {
  await page.goto('/');
  await send(page, { action: 'fact', fact: { kind: 'technical', mode: 'fact', text: F2, quote: '', source: 'manual' } });
  await send(page, { action: 'job', job: { title: 'Disponent (m/w/d)', company: 'Muster Logistik GmbH', url: 'https://jobs.example.org/cv-studio/2', description: 'Minimum requirements:\nExcel Kenntnisse' } });
  let snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title.startsWith('Disponent'))!;
  await send(page, { action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) });
  await send(page, { action: 'application_create', job: job.id });
  snap = await snapshot(page);
  const f2 = snap.facts.find((f) => f.text === F2)!;
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Schichtverantwortung', employer: 'Restaurant Erfunden', location: '', start: { year: 2022 }, end: 'present' }, factIds: [f2.id] } });
  const region = await open(page);
  await region.locator('select:has(option[value="letter"])').selectOption('letter');
  await region.getByLabel('대상').selectOption({ label: 'Disponent (m/w/d) · Muster Logistik GmbH' });
  const build = region.getByRole('button', { name: '규칙으로 새로 만들기' });
  await build.focus();
  await page.keyboard.press('Enter');
  const editor = region.getByRole('region', { name: '문서 편집' });
  await expect(editor).toContainText('Muster Logistik GmbH');
  await expect(editor.getByRole('textbox').first()).toHaveValue('Sehr geehrte Damen und Herren,');
  await expect(editor.getByRole('textbox').nth(1)).toHaveValue(/Disponent \(m\/w\/d\).*Muster Logistik GmbH/);
  await expect(editor).toContainText(F2);
  await expect(editor).toContainText('채워야 할 자리'); // the motivation is a visible placeholder, never invented
  await expect(editor.getByRole('textbox').last()).toHaveValue(/\[Name ergänzen\]/);
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeEnabled();

  snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => x.text === F2)) await send(page, { action: 'remove', id: f.id });
  for (const e of snap.masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
});

test('cv studio: small screen has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await openPage(page, '서류 작성');
  await expect(page.getByRole('region', { name: '서류 작성' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
