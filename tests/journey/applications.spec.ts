import { expect, test } from '@playwright/test';

test('private application tracker persists and removes only its own record', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '공고 연구', exact: true }).click();
  await page.getByLabel('직무명').fill('Tracker synthetic role');
  await page.getByLabel('원문 링크').fill('https://example.org/tracker-only');
  await page
    .getByLabel('공고 원문', { exact: true })
    .fill('Requirements\nProject coordination required.');
  await page.getByRole('button', { name: '공고 기록', exact: true }).click();
  await page
    .locator('.analysis')
    .getByRole('button', { name: '지원 기록 만들기' })
    .click();
  await expect(
    page.getByText('이 공고는 지원 관리에 기록되어 있습니다.'),
  ).toBeVisible();

  await page.getByRole('button', { name: '지원 관리', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Tracker synthetic role' }),
  ).toBeVisible();
  await expect(page.getByText('채용 상태는 확인되지 않았습니다')).toBeVisible();
  await page.getByRole('combobox', { name: /^상태/ }).selectOption('applied');
  await page.getByLabel(/^지원일/).fill('2026-01-15');
  await page.getByLabel(/^기한/).fill('2099-02-01');
  await page.getByLabel('다음 행동').fill('Nachfassen per E-Mail');
  await page.getByLabel('메모').fill('Synthetic note.');
  await page.getByRole('button', { name: '지원 기록 저장' }).click();
  await expect(
    page.getByText('다음 행동 · Nachfassen per E-Mail'),
  ).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: '지원 관리', exact: true }).click();
  await expect(
    page.getByText('다음 행동 · Nachfassen per E-Mail'),
  ).toBeVisible();
  await expect(
    page.getByRole('paragraph').filter({ hasText: 'Synthetic note.' }),
  ).toBeVisible();
  await expect(page.getByRole('combobox', { name: /^상태/ })).toHaveValue(
    'applied',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await page.getByRole('button', { name: '지원 기록 삭제' }).click();
  await expect(
    page.getByText('공고 검토와 경력 근거는 그대로 남습니다'),
  ).toBeVisible();
  await page.getByRole('button', { name: '삭제 확인' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tracker synthetic role' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: '공고 연구', exact: true }).click();
  await expect(
    page.getByRole('option', { name: /Tracker synthetic role/ }),
  ).toBeAttached();
});
