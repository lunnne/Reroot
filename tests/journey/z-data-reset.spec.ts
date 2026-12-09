import { expect, test } from '@playwright/test';

// Runs last on purpose: it deletes the shared synthetic workspace.
test('owner export is private JSON and reset needs the typed phrase', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '공고 연구', exact: true }).click();
  await page.getByLabel('직무명').fill('Reset synthetic role');
  await page.getByLabel('원문 링크').fill('https://example.org/reset-only');
  await page.getByLabel('공고 원문', { exact: true }).fill('Requirements\nProject coordination required.');
  await page.getByRole('button', { name: '공고 기록', exact: true }).click();
  await expect(page.getByText('Reset synthetic role').first()).toBeAttached();

  await page.getByRole('button', { name: '내 데이터', exact: true }).click();
  await expect(page.getByRole('heading', { name: '내 데이터' })).toBeVisible();
  const link = page.getByRole('link', { name: 'JSON 파일 내려받기' });
  await expect(link).toHaveAttribute('href', '/api/journal/export');
  await expect(link).toHaveAttribute('download', '');

  const exported = await page.request.get('/api/journal/export');
  expect(exported.status()).toBe(200);
  expect(exported.headers()['cache-control']).toBe('no-store');
  expect(exported.headers()['content-disposition']).toMatch(/^attachment; filename="reroot-export-/);
  const data = (await exported.json()) as { format: string; version: number; tables: { opportunities: { content: { title: string } }[] } };
  expect(data.format).toBe('reroot-owner-export');
  expect(data.version).toBe(1);
  expect(data.tables.opportunities.map((o) => o.content.title)).toContain('Reset synthetic role');

  // Cross-site and non-JSON resets are refused by the server even from a logged-in browser.
  const refused = await page.request.post('/api/journal/reset', {
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    data: { revision: 0, confirm: 'DELETE MY REROOT DATA' },
  });
  expect(refused.status()).toBe(403);

  await page.getByRole('button', { name: '삭제 절차 시작' }).click();
  const submit = page.getByRole('button', { name: '개인 기록 모두 삭제' });
  await expect(submit).toBeDisabled();
  const phrase = page.getByLabel(/계속하려면 아래 문구/);
  await phrase.fill('delete my reroot data');
  await expect(submit).toBeDisabled();
  await phrase.fill('DELETE MY REROOT DATA');
  await expect(submit).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await submit.click();
  await expect(page.getByText('개인 기록을 삭제했습니다.')).toBeVisible();

  await page.getByRole('button', { name: '공고 연구', exact: true }).click();
  await expect(page.getByText('Reset synthetic role')).toHaveCount(0);
  const after = await (await page.request.get('/api/journal/export')).json() as { tables: { opportunities: unknown[]; career_facts: unknown[] } };
  expect(after.tables.opportunities).toHaveLength(0);
  expect(after.tables.career_facts).toHaveLength(0);
});
