import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';
import { openPage } from '../support/nav';

// D2.1 capture of the ACTUAL running app (not the lab). SYNTHETIC fictional fixtures only, fresh temporary
// database. Output: docs/design-audit/d2-1-explore/. Run: npx playwright test --config playwright.capture.config.ts explore-d2
const root = 'docs/design-audit/d2-1-explore';
const D = { width: 1440, height: 900 }, M = { width: 390, height: 844 };

test('explore and atlas, empty then populated, desktop and mobile', async ({ page, request, baseURL }) => {
  mkdirSync(root, { recursive: true });
  const origin = { Origin: new URL(baseURL!).origin };
  const snapshot = async () => journalSchema.parse(await (await request.get('/api/journal')).json());
  const write = async (command: Command) => {
    const r = await request.post('/api/journal', { headers: origin, data: { revision: (await snapshot()).revision, command } });
    expect(r.ok(), await r.text()).toBe(true);
    return journalSchema.parse(await r.json());
  };
  const shot = async (name: string, size: { width: number; height: number }, full = false) => {
    await page.setViewportSize(size);
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${root}/${name}.png`, fullPage: full });
  };
  const tab = (name: string | RegExp) => page.getByRole('group', { name: '공고 연구 보기' }).getByRole('button', { name });

  // Empty workspace.
  for (const [kind, size] of [['desktop', D], ['mobile', M]] as const) {
    await page.setViewportSize(size);
    await page.goto('/');
    await openPage(page, '공고 연구');
    await shot(`explore-empty-${kind}`, size);
    await openPage(page, '커리어 지도');
    await shot(`atlas-empty-${kind}`, size);
  }

  // Populated with two fictional vacancies; one reviewed with exact evidence, one stale-looking long DE/KO text.
  const evidence = 'Synthetic: coordinated customer project schedules and wrote weekly reports.';
  await write({ action: 'fact', fact: { kind: 'project', mode: 'fact', text: evidence, quote: '', source: 'manual' } });
  await write({ action: 'job', job: { title: 'Projektkoordinator Digitalisierung (m/w/d)', company: 'Synthetic GmbH', url: 'https://example.org/d2-explore-1', description: 'Anforderungen\nProjektkoordination erforderlich.\nDeutsch B2 erforderlich.\nPreferred\nSQL Kenntnisse von Vorteil.' } });
  const s = await write({ action: 'job', job: { title: 'Senior Projektkoordinator Digitalisierungsprojekte im Gesundheitswesen (m/w/d) Donaudampfschifffahrtsgesellschaft', company: 'Synthetic Gesundheitsdienstleistungsgesellschaft mbH', url: 'https://example.org/d2-explore-2', description: '요건\n독일어 B2와 English 업무 경험이 필요합니다.\nRequirements\nExperience with stakeholder communication.' } });
  const first = s.jobs.find((j) => j.title.startsWith('Projektkoordinator Digitalisierung'))!;
  const fid = s.facts.find((f) => f.text === evidence)!.id;
  await write({ action: 'review', id: first.id, constraints: [], reviews: first.requirements.map((r, i) => ({ quote: r.quote, kind: i < 2 ? 'mandatory' : 'preferred', status: i === 0 ? 'met' : 'unknown', evidenceIds: i === 0 ? [fid] : [] })) });
  await write({ action: 'application_create', job: first.id });

  for (const [kind, size] of [['desktop', D], ['mobile', M]] as const) {
    await page.setViewportSize(size);
    await page.goto('/');
    await openPage(page, '공고 연구');
    if (kind === 'mobile') {
      await shot('explore-detail-mobile', size);
      await tab(/^저장한 공고/).click();
      await shot('explore-list-mobile', size);
      await tab('찾기·추가').click();
      await shot('explore-add-mobile', size);
      await tab('선택한 공고').click();
    } else {
      await shot('explore-split-desktop', size);
    }
    // Selected requirement with the owner's evidence open.
    await page.getByText('경력 근거 선택', { exact: true }).first().click();
    await page.locator('.analysis').getByRole('combobox', { name: '판단', exact: true }).first().focus();
    await shot(`explore-evidence-${kind}`, size);
    // Unsaved change flagged and switching asked first.
    await page.locator('.analysis').getByRole('combobox', { name: '판단', exact: true }).nth(1).selectOption('gap');
    await page.getByRole('combobox', { name: '검토할 공고' }).selectOption({ index: 1 });
    await shot(`explore-unsaved-${kind}`, size);
    await page.getByRole('button', { name: '변경을 버리고 이동' }).click();
    // Atlas with a selected evidence path (text-first) and the labelled synthetic visual prototype.
    await openPage(page, '커리어 지도');
    const region = page.getByRole('region', { name: '커리어 지도' });
    await region.getByRole('region', { name: '내 경험(확정한 근거)' }).getByRole('button').first().click();
    await shot(`atlas-path-${kind}`, size);
  }
  await page.setViewportSize(D);
  await page.goto('/?atlas-prototype=synthetic');
  await openPage(page, '커리어 지도');
  await page.getByRole('region', { name: '내 경험(확정한 근거)' }).getByRole('button').first().click();
  await shot('atlas-synthetic-prototype-desktop', D, true);
});
