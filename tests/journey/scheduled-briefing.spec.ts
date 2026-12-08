import { expect, test } from '@playwright/test';

test('opts into a Berlin-local briefing and simulates one permission-blocked discovery run', async ({
  page,
  baseURL,
}) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (
      !request.url().startsWith(baseURL!) ||
      /\/api\/journal\/(?:ai|discover)/.test(request.url())
    )
      calls.push(request.url());
  });
  await page.goto('/');
  const nav = page.getByRole('button', { name: '커리어 브리핑', exact: true });
  await nav.click();
  const simulate = page.getByRole('button', { name: '예약 실행 시뮬레이션' });
  await expect(
    page.getByText('저장된 예약 · 꺼짐', { exact: true }),
  ).toBeVisible();
  await simulate.click();
  await expect(
    page.getByText('예약이 꺼져 있어 실행하지 않았습니다.'),
  ).toBeVisible();

  await page.getByRole('checkbox', { name: '일일 브리핑 예약 켜기' }).check();
  await page.getByLabel('매일 실행 시간 (베를린)').fill('00:00');
  await page.getByRole('checkbox', { name: '예약 검색 조건 저장' }).check();
  await page
    .getByLabel('검색어 (한 줄에 하나)')
    .fill('Synthetic design\nAccessibility');
  await page.getByLabel('검색 지역 (선택)').fill('Berlin');
  const save = page.getByRole('button', { name: '예약 설정 저장' });
  await expect(save).toBeDisabled();
  await page
    .getByRole('checkbox', { name: /입력한 검색어와 지역을 확인/ })
    .check();
  await save.click();
  await expect(
    page.getByText('저장된 예약 · 매일 00:00 (베를린)', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/다음 예정/)).toBeVisible();

  await simulate.click();
  const blocked = page.getByRole('heading', { name: '예약 검색 권한 차단' });
  await expect(blocked).toBeVisible();
  await expect(
    page.getByText('Arbeitnow · 예약 검색 권한 미확인'),
  ).toBeVisible();
  await expect(page.getByText('Adzuna · 제공업체 미설정')).toBeVisible();
  await expect(
    page.getByText(/예약 실행 · 완료 · 체크포인트 5\/5/),
  ).toBeVisible();
  await simulate.click();
  await expect(
    page.getByText(/같은 베를린 날짜의 예약 실행이 이미 있습니다/),
  ).toBeVisible();
  await expect(blocked).toHaveCount(1);

  await page.reload();
  await nav.click();
  await expect(page.getByLabel('검색어 (한 줄에 하나)')).toHaveValue(
    'Synthetic design\nAccessibility',
  );
  await page.getByRole('checkbox', { name: '일일 브리핑 예약 켜기' }).uncheck();
  await save.click();
  await expect(
    page.getByText('저장된 예약 · 꺼짐', { exact: true }),
  ).toBeVisible();
  await simulate.click();
  await expect(
    page.getByText('예약이 꺼져 있어 실행하지 않았습니다.'),
  ).toBeVisible();
  await expect(blocked).toBeVisible();
  await expect(
    page.getByText(/작성 이후 기록이나 브리핑 규칙이 바뀌었습니다/),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(calls).toEqual([]);
});
