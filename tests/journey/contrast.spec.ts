import { expect, test } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';
import { auditText, focusRing, ratio } from '../contrast';
import { openPage } from '../support/nav';

test('contrast ratio matches published WCAG reference values', () => {
  expect(ratio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
  expect(ratio([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 1);
  expect(ratio([255, 255, 255], [255, 255, 255])).toBe(1);
});

test('rendered text and focus indicators meet WCAG AA contrast on every screen', async ({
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
  const title = 'Contrast synthetic role';
  const state = await write({
    action: 'job',
    job: {
      title,
      company: 'Synthetic GmbH',
      url: 'https://example.org/contrast-only',
      description: 'Anforderungen\nProjektkoordination erforderlich.',
    },
  });
  await write({
    action: 'application_create',
    job: state.jobs.find((j) => j.title === title)!.id,
  });
  // Reduced motion disables transitions, so hover colours are read at their final value.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const failures: Record<string, unknown> = {};
  for (const name of [
    '오늘의 브리핑',
    '경력 노트',
    '인터뷰',
    '강점과 진로',
    '공고 연구',
    '지원 관리',
    '성장 탐색',
    '커리어 브리핑',
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(
      page.getByRole('button', { name, exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('div[role="status"]')).toHaveText('');
    const found = await auditText(page);
    // Guard against a vacuous pass: a real screen has many text elements.
    expect(found.measured, name).toBeGreaterThan(5);
    console.log(
      `contrast ${name}: ${found.measured} text elements, lowest ratio ${found.lowest}`,
    );
    if (found.findings.length) failures[name] = found.findings;
  }
  expect(failures).toEqual({});
  // Hover and disabled states: the first version missed a dark hover fill on nav tabs.
  for (const name of ['공고 연구', '커리어 브리핑']) {
    const tab = page.getByRole('button', { name, exact: true });
    await tab.hover();
    const hovered = await auditText(page);
    expect(hovered.findings, `hover ${name}`).toEqual([]);
    const fill = await tab.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    // A hover fill is allowed only when it stays light: the first version painted a dark fill.
    const channels = (fill.match(/\d+/g) ?? []).slice(0, 3).map(Number);
    expect(
      channels.length === 3 && channels.every((c) => c >= 225),
      `nav item ${name} keeps a light fill on hover (${fill})`,
    ).toBe(true);
  }
  for (const text of ['지원 관리 열기', '성장 탐색 열기']) {
    await openPage(page, '오늘의 브리핑');
    const quiet = page.getByRole('button', { name: text });
    await quiet.hover();
    expect((await auditText(page)).findings, `hover ${text}`).toEqual([]);
  }
  // Checkboxes: a visible control inside a 44px label, in the palette (not browser blue).
  await openPage(page, '커리어 브리핑');
  const box = page.getByRole('checkbox', { name: '일일 브리핑 예약 켜기' });
  const size = await box.boundingBox();
  expect(size!.width).toBeGreaterThanOrEqual(20);
  expect(size!.height).toBeGreaterThanOrEqual(20);
  const label = await box.locator('xpath=ancestor::label').boundingBox();
  expect(label!.height).toBeGreaterThanOrEqual(44);
  expect(await box.evaluate((el) => getComputedStyle(el).accentColor)).toBe(
    'rgb(101, 88, 176)',
  );
  const ring = await focusRing(page, 'button');
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(ratio(ring.outline, ring.bg)).toBeGreaterThanOrEqual(3);
});
