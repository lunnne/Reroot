import { expect, test } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';

test('tracks a learning action from a selected reviewed vacancy without adding profile evidence', async ({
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
  const compound = 'Deutsch und English required.';
  const credential = 'SQL certificate required.';
  const title = 'Growth synthetic role';
  await write({
    action: 'fact',
    fact: {
      kind: 'project',
      mode: 'fact',
      text: 'Synthetic growth practice.',
      quote: '',
      source: 'manual',
    },
  });
  const state = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic GmbH',
      url: 'https://example.org/growth-sample',
      description: compound + '\n' + credential,
    },
  });
  const job = state.jobs.find((j) => j.title === title)!;
  const review = {
    action: 'review',
    id: job.id,
    reviews: [
      { quote: compound, status: 'gap', evidenceIds: [] },
      { quote: credential, status: 'unknown', evidenceIds: [] },
    ],
    constraints: state.facts
      .filter((f) => f.mode === 'mandatory')
      .map((f) => ({ id: f.id, status: 'unknown' as const })),
  } as const;
  const saveReview = () =>
    write({
      ...review,
      reviews: review.reviews.map((r) => ({ ...r, evidenceIds: [] })),
    });
  await saveReview();

  await page.goto('/');
  const growth = page.getByRole('button', { name: '성장 탐색', exact: true });
  await growth.click();
  const select = page.getByRole('checkbox', { name: /Growth synthetic role/ });
  await select.click();
  await expect(select).toBeChecked();
  await expect(page.getByText(/선택 1건 · 집계 공고 1건/)).toBeVisible();
  await expect(page.getByText(/5건 미만/)).toBeVisible();
  await expect(
    page.getByText(/현재 제안할 학습 과제가 없습니다/),
  ).toBeVisible();
  await page.getByText('원문 요건과 기술 분류 확인', { exact: true }).click();
  await page
    .getByRole('combobox', { name: '기술 분류' })
    .selectOption('english');
  await expect(
    page.getByRole('heading', { name: '영어 업무 후속 메모 연습' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '과제 수락', exact: true }).click();
  const tasks = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: '내 학습 기록' }) });
  await tasks
    .getByText('영어 업무 후속 메모 연습 · 수락', { exact: true })
    .click();
  await tasks.getByLabel('과제 제목').fill('Edited synthetic practice');
  await tasks.getByLabel('완료 기록 (선택)').fill('Synthetic completion note.');
  await tasks.getByRole('button', { name: '완료 표시' }).click();
  await expect(
    tasks.getByText('Edited synthetic practice · 완료', { exact: true }),
  ).toBeVisible();
  await expect(
    tasks.getByRole('button', { name: '경력 노트에서 근거 확인' }),
  ).toBeVisible();
  expect((await snapshot()).facts).toEqual(state.facts);
  await tasks.getByRole('button', { name: '경력 노트에서 근거 확인' }).click();
  await expect(
    page.getByRole('heading', { name: '근거 확인', exact: true }),
  ).toBeFocused();
  expect((await snapshot()).facts).toEqual(state.facts);

  await saveReview();
  await page.reload();
  await growth.click();
  await expect(select).toBeChecked();
  await tasks
    .getByText('Edited synthetic practice · 완료', { exact: true })
    .click();
  await expect(
    tasks.getByText(/이전 과제 기록을 열어볼 수 있습니다/),
  ).toBeVisible();
  await expect(tasks.getByLabel('완료 기록 (선택)')).toHaveValue(
    'Synthetic completion note.',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  page.once('dialog', (dialog) => void dialog.accept());
  await tasks.getByRole('button', { name: '과제 삭제' }).click();
  await expect(tasks.getByText('저장한 학습 과제가 없습니다.')).toBeVisible();
});
