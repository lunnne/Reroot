import { expect, test } from '@playwright/test';

test('synthetic private journal survives reload and keeps unknowns explicit', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '경력 노트', exact: true }).click();
  await expect(page.getByRole('heading', { name: '경력 노트' })).toBeVisible();
  await page.getByLabel('이력서 원문').fill('Coordinated customer projects.');
  await page.getByRole('button', { name: '원문 줄 선택' }).click();
  await page.getByRole('button', { name: '근거로 검토' }).click();
  await page.getByRole('button', { name: '확인하고 저장' }).click();
  await expect(
    page.getByRole('button', { name: '수정', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '인터뷰', exact: true }).click();
  await page.getByLabel('내 답변').fill('I documented the handover steps.');
  await page.getByRole('button', { name: '답변 기록' }).click();
  await page
    .getByRole('button', { name: '내 답변을 경력 근거로 확인' })
    .click();
  await page.getByRole('button', { name: '강점과 진로', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Coordinated customer projects.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '공고 연구', exact: true }).click();
  await page.getByLabel('직무명').fill('Synthetic test role');
  await page.getByLabel('원문 링크').fill('https://example.org/test-only');
  await page
    .getByLabel('공고 원문', { exact: true })
    .fill('Requirements\nProject coordination required.\nGerman B2 required.');
  await page.getByRole('button', { name: '공고 기록', exact: true }).click();
  await page
    .getByRole('combobox', { name: '판단', exact: true })
    .first()
    .selectOption('met');
  await page.getByText('경력 근거 선택', { exact: true }).first().click();
  await page
    .getByLabel('Coordinated customer projects.', { exact: true })
    .first()
    .check();
  await page.getByRole('button', { name: '매칭 검토 저장' }).click();
  await expect(
    page.getByText('지원 근거 · Coordinated customer projects.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: '원문 열기' })).toHaveAttribute(
    'href',
    'https://example.org/test-only',
  );
  await page
    .context()
    .route('https://example.org/test-only', (route) =>
      route.fulfill({
        contentType: 'text/plain',
        body: 'Synthetic source document.',
      }),
    );
  const popup = page.waitForEvent('popup');
  await page.getByRole('link', { name: '원문 열기' }).click();
  const source = await popup;
  await expect(source.locator('body')).toContainText(
    'Synthetic source document.',
  );
  await source.close();
  await page.getByRole('button', { name: '기회 저장' }).click();
  await expect(page.getByRole('option', { name: /저장됨/ })).toBeAttached();
  await page.reload();
  await page.getByRole('button', { name: '공고 연구', exact: true }).click();
  await expect(
    page.getByText('지원 근거 · Coordinated customer projects.'),
  ).toBeVisible();
  await expect(page.getByText('확인 필요 · German B2 required.')).toBeVisible();
  await page.getByRole('button', { name: '기회 제외' }).click();
  await expect(page.getByRole('option', { name: /제외됨/ })).toBeAttached();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
