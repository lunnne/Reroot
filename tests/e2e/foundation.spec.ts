import { expect, test } from '@playwright/test';

for (const width of [360, 390, 768, 1440]) {
  test(`Korean workspace fits a ${width}px viewport`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    await expect(page.getByRole('heading', { name: '오늘의 커리어 탐색' })).toBeVisible();
    await expect(page.getByText('비공개 작업 공간에 연결하려면 Access 설정이 필요합니다.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: testInfo.outputPath('workspace.png'), fullPage: true });
    }
  });
}

for (const path of ['/api', '/api/health', '/api/missing']) {
  test(`${path} fails closed as JSON even on navigation`, async ({ request }) => {
    const response = await request.get(path, { headers: { 'Sec-Fetch-Mode': 'navigate' } });
    expect(response.status()).toBe(503);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['content-type']).toContain('application/json');
    await expect(response.json()).resolves.toMatchObject({ code: 'ACCESS_UNAVAILABLE' });
  });
}
