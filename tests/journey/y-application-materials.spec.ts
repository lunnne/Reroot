import { expect, test, type Page } from '@playwright/test';
import { openPage, showStudio } from '../support/nav';

// SYNTHETIC fictional data only (example.org). No provider call, no live model, no mail connector:
// the page only talks to its own origin, and nothing is sent or attached.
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
  masterEntries: Array<{ id: string }>;
  materialVersions: Array<{ seq: number; kind: string; state: string; reviewStatus: string }>;
  documentVersions: Array<{ seq: number }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const F1 = 'Built Excel sheets for weekly staff rotas.';

async function setup(page: Page, n: number) {
  const title = `Disponent Materialtest ${n} (m/w/d)`;
  await page.goto('/');
  await send(page, { action: 'fact', fact: { kind: 'technical', mode: 'fact', text: F1, quote: '', source: 'manual' } });
  await send(page, { action: 'job', job: { title, company: 'Beispiel Materialien GmbH', url: `https://jobs.example.org/materials/${n}`, description: 'Minimum requirements:\nExcel Kenntnisse' } });
  let snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title === title)!;
  await send(page, { action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) });
  await send(page, { action: 'application_create', job: job.id });
  snap = await snapshot(page);
  const f1 = snap.facts.find((f) => f.text === F1)!;
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } });
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Schichtverantwortung', employer: 'Restaurant Erfunden', location: '', start: { year: 2022 }, end: 'present' }, factIds: [f1.id] } });
  return { title, option: `${title} · Beispiel Materialien GmbH` };
}
async function cleanup(page: Page) {
  const snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => x.text === F1)) await send(page, { action: 'remove', id: f.id });
  for (const e of (await snapshot(page)).masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
  const end = await snapshot(page);
  expect(end.materialVersions).toEqual([]);
}
const open = async (page: Page) => {
  await page.reload();
  await openPage(page, '서류 작성');
  await showStudio(page, '지원 자료');
  return page.getByRole('region', { name: '지원 자료: 동기서·지원 이메일' });
};

test('materials: application email with placeholders, blocked unsupported claim, review, clean copy and download', async ({ page, context }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { title: TITLE, option: OPTION } = await setup(page, 1);
  const region = await open(page);
  await expect(region).toContainText('이 화면은 이메일을 보내지 않고 파일을 첨부하지도 않습니다');
  await expect(region.getByRole('button', { name: '규칙으로 새로 만들기' })).toHaveCount(0); // nothing is built before an application is chosen

  await region.getByRole('combobox', { name: /^지원 기록/ }).selectOption({ label: OPTION });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  const editor = region.getByRole('region', { name: '자료 편집' });
  await expect(editor).toContainText('지원 이메일');
  await expect(editor.getByRole('textbox').nth(2)).toHaveValue('Bewerbung als ' + TITLE);
  await expect(editor).toContainText(F1);
  await expect(editor).toContainText('[Anlagen erwähnen'); // never claims an attachment
  const why = region.getByRole('region', { name: '근거와 한계' });
  await expect(why).toContainText('Excel Kenntnisse');
  await expect(why).toContainText('충족했다는 주장이 아닙니다');
  await expect(why).toContainText('채워야 할 자리표시자'); // the recipient e-mail is the owner's own input

  // Owner-typed recipient address and an invented number in an own sentence.
  await editor.getByLabel('받는 사람 이메일').fill('jobs@example.org');
  await editor.getByRole('button', { name: '이 아래에 내 문장 추가' }).first().click();
  const boxes = editor.locator('textarea');
  const emptyIdx = await boxes.evaluateAll((els) => els.findIndex((e) => (e as HTMLTextAreaElement).value === ''));
  await boxes.nth(emptyIdx).fill('Ich habe 40 Mitarbeitende angeleitet.');
  await editor.getByLabel('내가 이 문장을 확인했습니다').check();
  await expect(why).toContainText('근거에 없는 숫자·직함·자격이 있는 문장 1개');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeDisabled();
  await boxes.nth(emptyIdx).fill('Ich plane Schichten sorgfältig.');
  await editor.getByLabel('내가 이 문장을 확인했습니다').check();
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeEnabled();

  // Attachment checklist: an owner-attached file only, listed, never "attached".
  await editor.getByLabel('내가 직접 첨부할 파일 이름').fill('Arbeitszeugnis.pdf');
  await editor.getByRole('button', { name: '목록에 추가' }).click();
  await expect(editor.getByRole('list', { name: '첨부 체크리스트' })).toContainText('내가 직접 첨부할 파일');

  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '저장된 버전' })).toContainText('버전 1 · 검토 완료 · 현재 기록과 일치');
  const clean = region.getByRole('heading', { name: '깨끗한 텍스트' });
  await expect(clean).toBeVisible();
  // The e-mail placeholder is gone (owner typed it), the attach sentence is still a placeholder.
  await expect(region.getByLabel(/자리표시자 .*그대로 사용합니다/)).toBeVisible();
  await region.getByLabel(/그대로 사용합니다/).check();

  await region.getByRole('button', { name: '텍스트 복사' }).click();
  await expect(region.getByRole('status').filter({ hasText: '복사했습니다' })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('An: jobs@example.org');
  expect(text).toContain('Betreff: Bewerbung als ' + TITLE);
  expect(text).toContain(F1);
  expect(text).toContain('Ich plane Schichten sorgfältig.');
  expect(text).not.toMatch(/Arbeitszeugnis|근거|origin|verified/); // no checklist, no provenance in the copy
  const [download] = await Promise.all([page.waitForEvent('download'), region.getByRole('button', { name: '.txt로 내려받기' }).click()]);
  expect(download.suggestedFilename()).toBe('application_email-de-v1.txt');

  // One-column print: only the chosen document is in the print area, with no interface.
  await page.evaluate(() => { (window as unknown as { print: () => void }).print = () => { (window as unknown as { printed: string }).printed = document.body.dataset.printTarget ?? ''; }; });
  await region.getByRole('button', { name: '인쇄 / PDF로 저장' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: string }).printed)).toBe('material');
  // The browser fires afterprint when the dialog closes: the print target is released again.
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  expect(await page.evaluate(() => document.body.dataset.printTarget ?? '')).toBe('');
  await page.emulateMedia({ media: 'print' });
  await expect(region.locator('.print-doc')).toBeHidden(); // hidden unless the print target is set
  await page.evaluate(() => { document.body.dataset.printTarget = 'material'; });
  await expect(region.locator('.print-doc')).toBeVisible();
  await expect(region.locator('.print-doc')).toContainText('Bewerbung als ' + TITLE);
  await page.emulateMedia({ media: 'screen' });

  expect([...hosts].every((h) => h.startsWith('127.0.0.1') || h.startsWith('localhost'))).toBe(true);
  await cleanup(page);
});

test('materials: motivation letter is optional, owner-written reason stays a placeholder, stale after a header change', async ({ page }) => {
  const { option: OPTION } = await setup(page, 2);
  const region = await open(page);
  await region.getByRole('combobox', { name: /^지원 기록/ }).selectOption({ label: OPTION });
  await region.getByRole('combobox', { name: /^자료/ }).selectOption('motivation_letter');
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await expect(region.getByRole('region', { name: '자료 편집' })).toHaveCount(0); // not generated by default
  const build = region.getByRole('button', { name: '규칙으로 새로 만들기' });
  await build.focus();
  await page.keyboard.press('Enter');
  const editor = region.getByRole('region', { name: '자료 편집' });
  await expect(editor).toContainText('동기서(선택 자료)');
  await expect(editor).toContainText('[My reasons');
  await expect(editor).toContainText('[My path to this role');
  await expect(editor).toContainText(F1);
  await region.getByRole('button', { name: '초안으로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '저장된 버전' })).toContainText('버전 1 · 초안');
  // A draft has no clean text yet.
  await expect(region.getByText('검토 완료로 저장한 버전이 없습니다')).toBeVisible();

  const snap = await snapshot(page);
  const header = snap.masterEntries[0]!;
  await send(page, { action: 'master_entry_save', id: header.id, entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Hamburg', email: '', phone: '', links: [] }, factIds: [] } });
  const again = await open(page);
  await again.getByRole('combobox', { name: /^지원 기록/ }).selectOption({ label: OPTION });
  await again.getByRole('combobox', { name: /^자료/ }).selectOption('motivation_letter');
  await again.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await expect(again.getByRole('list', { name: '저장된 버전' })).toContainText('오래됨');
  await cleanup(page);
});

test('materials: small screen has no horizontal overflow and the editor stays within the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const { option: OPTION } = await setup(page, 3);
  const region = await open(page);
  await region.getByRole('combobox', { name: /^지원 기록/ }).selectOption({ label: OPTION });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  await expect(region.getByRole('region', { name: '자료 편집' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await cleanup(page);
});
