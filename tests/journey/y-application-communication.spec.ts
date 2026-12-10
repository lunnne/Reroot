import { expect, test, type Page } from '@playwright/test';
import { openPage, showStudio } from '../support/nav';

// SYNTHETIC fictional data only (example.org). No provider call, no mail, no calendar: the page only
// talks to its own origin and nothing is sent, scheduled or notified.
async function send(page: Page, command: unknown) {
  const status = await page.evaluate(async (c) => {
    const state: { revision: number } = await (await fetch('/api/journal', { cache: 'no-store' })).json();
    const res = await fetch('/api/journal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.revision, command: c }) });
    return res.status;
  }, command);
  expect(status).toBe(200);
}
interface Snapshot {
  facts: Array<{ id: string; text: string }>;
  jobs: Array<{ id: string; title: string; requirements: Array<{ quote: string }> }>;
  applications: Array<{ id: string; jobId: string; status: string }>;
  masterEntries: Array<{ id: string }>;
  communicationVersions: Array<{ seq: number; kind: string; reviewStatus: string; state: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const F1 = 'Built Excel sheets for weekly staff rotas (communication spec).';

async function setup(page: Page, n: number, status: 'preparing' | 'applied' | 'interview') {
  const title = `Communication Spec Role ${n}`;
  await page.goto('/');
  await send(page, { action: 'fact', fact: { kind: 'technical', mode: 'fact', text: F1, quote: '', source: 'manual' } });
  await send(page, { action: 'job', job: { title, company: 'Beispiel GmbH', url: `https://jobs.example.org/communication-spec/${n}`, description: 'Requirements\nExcel Kenntnisse' } });
  let snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title === title)!;
  await send(page, { action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, kind: 'mandatory', status: 'unknown', evidenceIds: [] })) });
  await send(page, { action: 'application_create', job: job.id });
  await send(page, { action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } });
  snap = await snapshot(page);
  const app = snap.applications.find((a) => a.jobId === job.id)!;
  for (const s of status === 'interview' ? ['applied', 'interview'] : status === 'applied' ? ['applied'] : [])
    await send(page, { action: 'application_update', id: app.id, status: s, appliedOn: '2026-12-01', dueOn: null, nextAction: '', notes: '', correction: false });
  return { option: `${title} · Beispiel GmbH`, appId: app.id };
}
async function cleanup(page: Page) {
  const snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => x.text === F1)) await send(page, { action: 'remove', id: f.id });
  for (const e of (await snapshot(page)).masterEntries) await send(page, { action: 'master_entry_delete', id: e.id });
  expect((await snapshot(page)).communicationVersions).toEqual([]);
}
const open = async (page: Page) => {
  await page.reload();
  await openPage(page, '서류 작성');
  await showStudio(page, '후속·감사 메일');
  return page.getByRole('region', { name: '후속·감사 메일' });
};

test('communication: follow-up uses the recorded date, blocks an invented promise, reviews, copies clean text, sends nothing', async ({ page, context }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { option, appId } = await setup(page, 1, 'applied');
  const region = await open(page);
  await expect(region).toContainText('이 화면은 메일을 보내거나 예약하지 않고');
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: option });
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await expect(region).toContainText('지원 날짜 2026-12-01');
  const build = region.getByRole('button', { name: '규칙으로 새로 만들기' });
  await build.focus();
  await page.keyboard.press('Enter');
  const editor = region.getByRole('region', { name: '메일 초안 편집' });
  await expect(editor).toContainText('지원 후 후속 문의');
  await expect(editor.locator('textarea').nth(2)).toHaveValue('I applied on 1 December 2026 for the position "Communication Spec Role 1" at Beispiel GmbH and would like to politely ask about its status.');

  // Add an own sentence that invents an employer promise: it cannot be saved as reviewed.
  await editor.getByRole('button', { name: '내 문장 추가' }).click();
  const added = editor.locator('textarea').nth(5);
  await added.fill('You promised me an answer.');
  await editor.getByLabel('내가 이 문장을 확인했습니다').check();
  await expect(region.getByRole('list', { name: '저장 전 확인' })).toContainText('고용주의 약속·결정을 말한 것처럼 보이는 문장 1개');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeDisabled();
  await added.fill('Thank you for considering my application.');
  await editor.getByLabel('내가 이 문장을 확인했습니다').check();
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeEnabled();
  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '후속 메일 저장 버전' })).toContainText('버전 1 · 검토 완료 · 현재 기록과 일치');

  await expect(region.getByRole('status').filter({ hasText: '제안일 2026-12-08' })).toBeVisible();
  await region.getByRole('button', { name: '텍스트 복사' }).click();
  await expect(region.getByRole('status').filter({ hasText: '복사했습니다' })).toBeVisible();
  const text = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(text).toContain('Subject: Following up on my application as Communication Spec Role 1');
  expect(text).toContain('Dear Sir or Madam,');
  expect(text).toContain('Thank you for considering my application.');
  expect(text).toContain('Kind regards\nMira Beispiel');
  expect(text).not.toMatch(/promised|attached|근거|origin|verified/);
  const [download] = await Promise.all([page.waitForEvent('download'), region.getByRole('button', { name: '.txt로 내려받기' }).click()]);
  expect(download.suggestedFilename()).toBe('application_follow_up-en-v1.txt');
  // Application status and date are untouched, and nothing but our own origin was contacted.
  const snap = await snapshot(page);
  expect(snap.applications.find((a) => a.id === appId)!.status).toBe('applied');
  expect([...hosts].every((h) => h.startsWith('127.0.0.1') || h.startsWith('localhost'))).toBe(true);
  await cleanup(page);
});

test('communication: an unsent application and an "interview" status are not treated as applied or attended', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { option } = await setup(page, 2, 'preparing');
  let region = await open(page);
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: option });
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  await expect(region.getByRole('list', { name: '모르는 정보' })).toContainText('아직 “지원함”으로 기록되지 않았습니다');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeDisabled();
  await expect(region.getByRole('region', { name: '메일 초안 편집' }).locator('textarea').nth(2)).toHaveValue(/\[Date of my application: add it if known\]/);
  await cleanup(page);

  const second = await setup(page, 3, 'interview');
  region = await open(page);
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: second.option });
  await region.getByRole('combobox', { name: /^종류/ }).selectOption('interview_thank_you');
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  await expect(region.getByRole('list', { name: '모르는 정보' })).toContainText('면접에 참석했는지 모릅니다');
  await expect(region.getByRole('list', { name: '저장 전 확인' })).toContainText('면접 참석을 직접 확인하지 않았습니다');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeDisabled();

  // The owner states attendance and the date; placeholders for the owner's own words remain visible.
  await region.getByRole('combobox', { name: /^면접/ }).selectOption('attended');
  await region.getByLabel('면접 날짜(선택)').fill('2026-12-05');
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  const editor = region.getByRole('region', { name: '메일 초안 편집' });
  await expect(editor.locator('textarea').nth(2)).toHaveValue(/thank you for the conversation on 5 December 2026/);
  await expect(editor).toContainText('채워야 할 자리');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeEnabled();
  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '후속 메일 저장 버전' })).toContainText('버전 1 · 검토 완료');
  // Placeholders left over require an explicit acknowledgement before copy.
  await expect(region.getByRole('button', { name: '텍스트 복사' })).toBeDisabled();
  await region.getByLabel(/그대로 사용합니다/).check();
  await expect(region.getByRole('button', { name: '텍스트 복사' })).toBeEnabled();
  await cleanup(page);
});

test('communication: small screen has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const { option } = await setup(page, 4, 'applied');
  const region = await open(page);
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: option });
  await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
  await expect(region.getByRole('region', { name: '메일 초안 편집' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await cleanup(page);
});
