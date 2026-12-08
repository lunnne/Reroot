import { expect, test } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';

test('builds and reopens a private manual briefing from owner records', async ({
  page,
  request,
  baseURL,
}) => {
  const snapshot = async () =>
    journalSchema.parse(await (await request.get('/api/journal')).json());
  const write = async (command: Command) => {
    const response = await request.post('/api/journal', {
      headers: { Origin: new URL(baseURL!).origin },
      data: { revision: (await snapshot()).revision, command },
    });
    expect(response.ok()).toBe(true);
    return journalSchema.parse(await response.json());
  };
  const title = 'Briefing synthetic vacancy';
  const state = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic employer',
      url: 'https://example.org/briefing-synthetic',
      description: 'Minimum requirements\nSQL required.',
    },
  });
  const job = state.jobs.find((item) => item.title === title)!;
  const tracked = await write({ action: 'application_create', job: job.id });
  const application = tracked.applications.find((a) => a.jobId === job.id)!;
  await write({
    action: 'application_update',
    id: application.id,
    status: 'preparing',
    appliedOn: null,
    dueOn: '2026-01-15',
    nextAction: 'Synthetic owner next action.',
    notes: 'Synthetic note omitted from briefing.',
    correction: false,
  });

  const external: string[] = [];
  page.on('request', (req) => {
    if (
      !req.url().startsWith(baseURL!) ||
      /\/api\/journal\/(?:ai|discover)/.test(req.url())
    )
      external.push(req.url());
  });
  const localWorkflow = process.env.REROOT_LOCAL_BRIEFING_WORKFLOW === '1';
  await page.goto('/');
  const nav = page.getByRole('button', { name: '커리어 브리핑', exact: true });
  await nav.click();
  const start = page.getByRole('button', { name: '브리핑 시작' });
  await expect(start).toBeEnabled();
  if (localWorkflow)
    await expect(
      page.getByText('로컬 Workflow 실행 모드', { exact: true }),
    ).toBeVisible();
  await start.click();
  await expect(
    page.getByText('완료 · 체크포인트 5/5', { exact: false }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByText(/새로 검색한 출처 0개 · 활성 여부를 확인한 공고 0건/),
  ).toBeVisible();
  await expect(page.getByText(/Synthetic owner next action/)).toBeVisible();
  await expect(
    page.getByText(/Synthetic note omitted from briefing/),
  ).toHaveCount(0);
  expect(external).toEqual([]);

  await write({
    action: 'disposition',
    id: job.id,
    status: 'saved',
    feedback: '',
  });
  await page.reload();
  await nav.click();
  await expect(
    page.getByText(/작성 이후 기록이나 브리핑 규칙이 바뀌었습니다/),
  ).toBeVisible();
  await expect(page.getByText(/당시 다음 행동 기록 있음/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: '브리핑 삭제' }).click();
  await expect(
    page.getByText('이 페이지에 완료된 브리핑이 없습니다.'),
  ).toBeVisible();
});
