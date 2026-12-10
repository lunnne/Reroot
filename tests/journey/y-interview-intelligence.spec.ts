import { expect, test, type Page } from '@playwright/test';
import { openPage, showStudio } from '../support/nav';

// SYNTHETIC fictional data only (example.org). No provider call, no microphone, no recording: the
// page only talks to its own origin and nothing is sent anywhere.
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
  applications: Array<{ id: string; jobId: string }>;
  interviewVersions: Array<{ seq: number; reviewStatus: string; state: string }>;
}
const snapshot = (page: Page) => page.evaluate(async (): Promise<Snapshot> => (await fetch('/api/journal', { cache: 'no-store' })).json());
const F1 = 'Built Excel sheets for weekly staff rotas (interview spec).';

async function setup(page: Page, n: number) {
  const title = `Interview Spec Role ${n}`;
  await page.goto('/');
  await send(page, { action: 'fact', fact: { kind: 'technical', mode: 'fact', text: F1, quote: '', source: 'manual' } });
  await send(page, { action: 'job', job: { title, company: 'Beispiel GmbH', url: `https://jobs.example.org/interview-spec/${n}`, description: 'Requirements\nExcel Kenntnisse\nKenntnisse in Python\nGute Deutschkenntnisse' } });
  const snap = await snapshot(page);
  const job = snap.jobs.find((j) => j.title === title)!;
  const fact = snap.facts.find((f) => f.text === F1)!;
  await send(page, {
    action: 'review', id: job.id, constraints: [],
    reviews: job.requirements.map((r) => ({ quote: r.quote, kind: 'mandatory', status: /Excel/.test(r.quote) ? 'met' : /Python/.test(r.quote) ? 'gap' : 'unknown', evidenceIds: /Excel/.test(r.quote) ? [fact.id] : [] })),
  });
  await send(page, { action: 'application_create', job: job.id });
  return { option: `${title} · Beispiel GmbH` };
}
async function cleanup(page: Page) {
  const snap = await snapshot(page);
  for (const a of snap.applications) await send(page, { action: 'application_remove', id: a.id, confirm: true });
  for (const f of snap.facts.filter((x) => x.text === F1)) await send(page, { action: 'remove', id: f.id });
  expect((await snapshot(page)).interviewVersions).toEqual([]);
}
const open = async (page: Page) => {
  await page.reload();
  await openPage(page, '서류 작성');
  await showStudio(page, '면접 연습');
  return page.getByRole('region', { name: '면접 연습' });
};
async function goTo(region: ReturnType<Page['getByRole']>, page: Page, re: RegExp) {
  const question = region.getByRole('region', { name: '연습 질문' });
  for (let i = 0; i < 14; i += 1) {
    if (re.test((await question.textContent()) ?? '')) return;
    await region.getByRole('button', { name: '다음 질문' }).click();
  }
  throw new Error('question not found');
  void page;
}

test('interview: practice one question at a time, blocked invented number, reviewed answer, clean notes without evidence', async ({ page, context }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { option } = await setup(page, 1);
  const region = await open(page);
  await expect(region).toContainText('실제 면접에서 나온다는 보장이 없고');
  await expect(region).toContainText('마이크·녹음·외부 서비스 없이');
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: option });
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await expect(region.getByRole('region', { name: '연습 질문' })).toContainText('Why are you interested');
  await expect(region.getByRole('button', { name: '이전 질문' })).toBeDisabled();

  // Unknown stays "아직 모름", not a gap; a gap question is marked as gap.
  await goTo(region, page, /Python/);
  await expect(region.getByRole('region', { name: '연습 질문' })).toContainText('차이(내가 표시)');
  await goTo(region, page, /Deutschkenntnisse/);
  await expect(region.getByRole('region', { name: '연습 질문' })).toContainText('아직 모름');
  await expect(region.getByRole('region', { name: '연습 질문' })).toContainText('모름은 차이가 아니며');

  await goTo(region, page, /Excel/);
  const q = region.getByRole('region', { name: '연습 질문' });
  await expect(q).toContainText('면접에서 나온다는 보장 없음');
  await region.getByRole('button', { name: /예시 개요 보기/ }).click();
  await expect(region.getByRole('list', { name: '예시 개요' })).toContainText('Situation');
  await region.getByRole('button', { name: '이 질문에 답변 쓰기(새로 시작)' }).focus();
  await page.keyboard.press('Enter');
  const editor = region.getByRole('region', { name: 'STAR 답변 편집' });
  await expect(editor.locator('textarea').first()).toHaveValue(/\[Situation: add in your own words\]/);
  await expect(editor).toContainText(F1);
  await expect(editor.getByRole('checkbox', { name: F1, exact: true })).toBeChecked();

  // An invented number blocks "reviewed"; a plain sentence does not.
  const action = editor.locator('section', { has: page.getByRole('heading', { name: /내가 한 행동/ }) }).first().locator('textarea').first();
  await action.fill('I led 40 people on this.');
  await editor.getByLabel('내가 이 문장을 확인했습니다').first().check();
  await expect(region.getByRole('list', { name: '저장 전 확인' })).toContainText('근거에 없는 숫자·직함·자격이 있는 문장 1개');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeDisabled();
  await action.fill('I built weekly rotas in Excel.');
  await editor.getByLabel('내가 이 문장을 확인했습니다').first().check();
  await region.getByRole('combobox', { name: /^결과의 성격/ }).selectOption('hypothesis');
  await expect(region.getByRole('button', { name: '검토 완료로 저장(새 버전)' })).toBeEnabled();
  await region.getByRole('button', { name: '검토 완료로 저장(새 버전)' }).click();
  await expect(region.getByRole('list', { name: '답변 저장 버전' })).toContainText('버전 1 · 검토 완료 · 현재 기록과 일치');

  // Feedback is a checklist, never a verdict.
  await region.getByRole('button', { name: /점검표 보기/ }).click();
  const fb = region.getByRole('region', { name: '점검표' });
  await expect(fb).toContainText('합격 가능성이나 준비 완료');
  await expect(fb).toContainText('기대하는 결과이며 실제로 일어난 결과가 아닙니다');

  await region.getByLabel(/그대로 사용합니다/).check();
  await region.getByRole('button', { name: '노트 복사' }).click();
  await expect(region.getByRole('status').filter({ hasText: '복사했습니다' })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('I built weekly rotas in Excel.');
  expect(text).toContain('Expected result (assumption, has not happened)');
  expect(text).not.toContain(F1);
  expect(text).not.toMatch(/근거|origin|verified|가설/);
  const [download] = await Promise.all([page.waitForEvent('download'), region.getByRole('button', { name: '.txt로 내려받기' }).click()]);
  expect(download.suggestedFilename()).toBe('interview-en-v1.txt');
  expect([...hosts].every((h) => h.startsWith('127.0.0.1') || h.startsWith('localhost'))).toBe(true);
  await cleanup(page);
});

test('interview: revisit list, stale after a profile change, no overflow on a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const { option } = await setup(page, 2);
  let region = await open(page);
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: option });
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await goTo(region, page, /Python/);
  await region.getByRole('button', { name: '이 질문에 답변 쓰기(새로 시작)' }).click();
  await region.getByLabel('다시 볼 질문으로 표시').check();
  await region.getByRole('button', { name: '초안으로 저장(새 버전)' }).click();
  await expect(region.getByRole('region', { name: '다시 볼 질문' })).toContainText('Python');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await send(page, { action: 'fact', fact: { kind: 'project', mode: 'fact', text: 'Planned a small warehouse layout (interview spec).', quote: '', source: 'manual' } });
  region = await open(page);
  await region.getByRole('combobox', { name: /^지원 건/ }).selectOption({ label: option });
  await region.getByRole('combobox', { name: /^언어/ }).selectOption('en');
  await goTo(region, page, /Python/);
  await expect(region.getByRole('list', { name: '답변 저장 버전' })).toContainText('버전 1 · 초안');
  await expect(region.getByRole('list', { name: '답변 저장 버전' })).not.toContainText('현재 기록과 일치');
  const snap = await snapshot(page);
  await send(page, { action: 'remove', id: snap.facts.find((f) => f.text.includes('(interview spec)') && f.text.startsWith('Planned'))!.id });
  await cleanup(page);
});
