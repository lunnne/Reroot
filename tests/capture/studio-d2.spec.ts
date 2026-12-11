import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { journalSchema, type Command } from '../../src/shared/journal';
import { openPage, showStudio } from '../support/nav';

// D2.2 capture of the ACTUAL running app (not the lab). SYNTHETIC fictional fixtures only, fresh temporary
// database. Output: docs/design-audit/d2-2-studio/. Run: npx playwright test --config playwright.capture.config.ts studio-d2
const root = 'docs/design-audit/d2-2-studio';
const D = { width: 1440, height: 900 }, M = { width: 390, height: 844 };

test('application studio, empty then populated, desktop and mobile', async ({ page, request, baseURL }) => {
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
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${root}/${name}.png`, fullPage: full });
  };
  const region = page.getByRole('region', { name: '서류 작성' });
  const docPart = region.getByRole('region', { name: '문서 만들기' });
  const view = (name: '편집' | 'A4 미리보기' | '근거와 한계') => region.getByRole('group', { name: '문서 보기' }).getByRole('button', { name, exact: true }).click();

  for (const [kind, size] of [['desktop', D], ['mobile', M]] as const) {
    await page.setViewportSize(size);
    await page.goto('/');
    await openPage(page, '서류 작성');
    await shot(`studio-empty-${kind}`, size);
  }

  const fact = 'Synthetic: built Excel sheets for weekly staff rotas for twelve colleagues.';
  await write({ action: 'fact', fact: { kind: 'technical', mode: 'fact', text: fact, quote: '', source: 'manual' } });
  await write({ action: 'job', job: { title: 'Disponent Logistikplanung (m/w/d)', company: 'Beispiel Logistik GmbH', url: 'https://example.org/d2-studio-1', description: 'Minimum requirements:\nExcel Kenntnisse\nPreferred\nSQL Kenntnisse von Vorteil.' } });
  let s = await snapshot();
  const job = s.jobs[0]!;
  await write({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) });
  await write({ action: 'application_create', job: job.id });
  s = await snapshot();
  await write({ action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } });
  await write({ action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Disponentin', employer: 'Café Fiktiv', location: 'Berlin', start: { year: 2020, month: 1 }, end: { year: 2022, month: 6 } }, factIds: [s.facts[0]!.id] } });

  for (const [kind, size] of [['desktop', D], ['mobile', M]] as const) {
    await page.setViewportSize(size);
    await page.goto('/');
    await openPage(page, '서류 작성');
    await shot(`studio-ready-${kind}`, size);
    await docPart.getByLabel('대상').selectOption({ index: 1 });
    await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
    await shot(`cv-edit-${kind}`, size);
    const line = region.getByRole('region', { name: '문서 편집' }).getByRole('textbox').first();
    await line.fill('Excel-Tabellen für wöchentliche Dienstpläne von zwölf Kolleginnen und Kollegen erstellt.');
    if (kind === 'mobile') await view('A4 미리보기');
    await shot(`cv-preview-unsaved-${kind}`, size);
    await docPart.getByLabel('언어', { exact: false }).last().selectOption('en');
    await shot(`cv-unsaved-confirm-${kind}`, size);
    await region.getByRole('button', { name: '계속 편집' }).click();
    await view('근거와 한계');
    await shot(`cv-context-${kind}`, size);
    await view(kind === 'mobile' ? '편집' : 'A4 미리보기');
    // Letter (tailored, needs the application).
    await region.getByRole('button', { name: '변경을 버리고 계속' }).count();
    await docPart.getByLabel('종류').selectOption('letter');
    const confirm = region.getByRole('button', { name: '변경을 버리고 계속' });
    if (await confirm.isVisible()) await confirm.click();
    await docPart.getByLabel('대상').selectOption({ index: 1 });
    await region.getByRole('button', { name: '규칙으로 새로 만들기' }).click();
    if (kind === 'mobile') await view('A4 미리보기');
    await shot(`letter-preview-${kind}`, size);
    for (const [id, name] of [['materials', '지원 자료'], ['profile', '프로필·포트폴리오'], ['interview', '면접 연습'], ['communication', '후속·감사 메일']] as const) {
      await showStudio(page, name);
      await shot(`studio-${id}-${kind}`, size);
    }
  }
});
