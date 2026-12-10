import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';
import { openPage } from '../support/nav';

test('prepares, reviews, exports and reopens a private draft', async ({
  page,
  context,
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
  const title = 'Preparation synthetic role';
  const fact = {
    kind: 'project',
    mode: 'fact',
    text: '테스트 프로젝트를 조율했다.',
    quote: '테스트 출처',
    source: 'manual',
  } as const;
  const withFact = await write({ action: 'fact', fact });
  const factId = withFact.facts.find((f) => f.text === fact.text)!.id;
  const quote = 'Project coordination required.';
  const withJob = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic GmbH',
      url: 'https://example.org/preparation-only',
      description: quote,
    },
  });
  const id = withJob.jobs.find((job) => job.title === title)!.id;
  await write({ action: 'application_create', job: id });

  await page.goto('/');
  const open = async () => {
    await openPage(page, '지원 관리');
    await page
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
      .getByRole('button', { name: '지원서 준비 열기' })
      .click();
  };
  await open();
  const generate = page.getByRole('button', {
    name: '선택한 근거로 서식 만들기',
  });
  await expect(
    page.getByText('저장된 요건별 검토가 없습니다.', { exact: false }),
  ).toBeVisible();
  await expect(generate).toBeDisabled();
  await page.getByRole('button', { name: '이 공고 검토 열기' }).click();
  await expect(page.getByRole('combobox', { name: '검토할 공고' })).toHaveValue(
    id,
  );
  await page.getByRole('combobox', { name: '판단', exact: true }).selectOption('met');
  await page.getByText('경력 근거 선택', { exact: true }).click();
  await page.getByRole('checkbox', { name: fact.text }).check();
  await page.getByRole('button', { name: '매칭 검토 저장' }).click();
  await expect
    .poll(
      async () =>
        (await snapshot()).jobs.find((j) => j.id === id)?.reviews[0]
          ?.evidenceIds,
    )
    .toEqual([factId]);

  await open();
  await expect(page.getByText('테스트 출처', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('link', { name: '공고 원문 열기' }),
  ).toHaveAttribute('href', 'https://example.org/preparation-only');
  await page.getByRole('combobox', { name: '문서 종류' }).selectOption('letter');
  await page.getByRole('combobox', { name: '문서 언어' }).selectOption('en');
  await page.getByRole('checkbox', { name: fact.text }).check();
  await generate.click();
  const body = page.getByLabel('초안 본문');
  await expect(body).toHaveValue(
    /Application: Preparation synthetic role · Synthetic GmbH/,
  );
  await expect(body).toHaveValue(new RegExp(fact.text));
  const content = 'Synthetic owner-edited letter.\nSecond line.';
  await body.fill(content);
  const review = page.getByRole('button', { name: '검토 완료로 저장' });
  await expect(review).toBeDisabled();
  for (const box of await page
    .getByRole('group', { name: '저장 전 본인 검토' })
    .getByRole('checkbox')
    .all())
    await box.check();
  await review.click();
  await expect(
    page.getByText('상태 · 검토 완료', { exact: true }),
  ).toBeVisible();

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: '본문 복사' }).click();
  await expect(page.getByText('현재 본문을 복사했습니다.')).toBeVisible();
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
  // Windows clipboard text uses CRLF. The fixture uses LF.
  expect(clipboardText.replace(/\r\n/g, '\n')).toBe(content);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '텍스트 다운로드' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('reroot-letter-en.txt');
  expect(await readFile(await download.path(), 'utf8')).toBe(content);

  await write({
    action: 'fact',
    id: factId,
    fact: { ...fact, text: '업데이트한 테스트 경력' },
  });
  await page.reload();
  await open();
  await page.getByRole('combobox', { name: '문서 종류' }).selectOption('letter');
  await page.getByRole('combobox', { name: '문서 언어' }).selectOption('en');
  await expect(body).toHaveValue(content);
  await expect(
    page.getByText('경력 기록이 바뀌어 공고 검토가 오래되었습니다.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(generate).toBeDisabled();
  await expect(review).toBeDisabled();
  await expect(page.getByText('상태 · 초안', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: '초안 삭제', exact: true }).click();
  await page.getByRole('button', { name: '초안 삭제 확인' }).click();
  await expect(body).toHaveValue('');
  await expect(
    page.getByRole('heading', { name: /지원서 준비/ }),
  ).toBeVisible();
});
