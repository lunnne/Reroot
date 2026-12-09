import { expect, test, type Page } from '@playwright/test';

// SYNTHETIC data only. A fictional restaurant trainer; no real owner detail and no live model.
async function command(page: Page, cmd: unknown) {
  const status = await page.evaluate(async (c) => {
    const state: { revision: number } = await (
      await fetch('/api/journal', { cache: 'no-store' })
    ).json();
    const res = await fetch('/api/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: state.revision, command: c }),
    });
    return res.status;
  }, cmd);
  expect(status).toBe(200);
}

test('adaptive question, original quote, then confirm, correct or reject', async ({ page }) => {
  await page.goto('/');
  await command(page, {
    action: 'fact',
    fact: {
      kind: 'employment',
      mode: 'fact',
      text: 'Restaurant service: trained new staff and wrote shift checklists.',
      quote: '',
      source: 'manual',
    },
  });
  await page.reload();
  await page.getByRole('button', { name: '인터뷰', exact: true }).click();

  // The question is planned from a recorded experience (it quotes it) and says why it is asked. The shared workspace may hold earlier synthetic facts, so only the shape is asserted.
  await expect(page.getByRole('heading', { level: 2 }).first()).toContainText(/“.+”/u);
  await expect(page.getByText('모르면 건너뛰어도 됩니다.')).toBeVisible();

  await page
    .getByLabel('내 답변')
    .fill('I wrote a one-page checklist that the team kept using. Ich habe die Neuen eingearbeitet.');
  await page.getByRole('button', { name: '답변 기록' }).click();

  // Candidate review: the owner's original words come first and the type is shown in text.
  const review = page.getByRole('region', { name: '답변에서 찾은 후보 검토' });
  await expect(review).toContainText('키워드 규칙으로 만든 후보이며 AI 분석이 아닙니다');
  await expect(review.getByText('내가 쓴 원문').first()).toBeVisible();
  await expect(review.getByText('확인한 사실').first()).toBeVisible();
  await expect(review.getByText('아직 모름').first()).toBeVisible();

  // Confirm: stored with the owner's own wording only.
  const observed = review.getByRole('region', { name: '확인한 사실' }).first();
  await observed.getByLabel('내 말로 확인 또는 정정').fill('신규 직원에게 체크리스트를 만들어 안내했습니다.');
  await expect(observed.getByRole('button', { name: '정정해서 저장' })).toBeVisible();
  await observed.getByRole('button', { name: '정정해서 저장' }).click();
  await expect(review.getByRole('region', { name: '확인한 사실' })).toHaveCount(0);

  // Reject hides a card for this visit only and stores nothing.
  const before = await page.evaluate(async () => {
    const s: { facts: unknown[] } = await (
      await fetch('/api/journal', { cache: 'no-store' })
    ).json();
    return s.facts.length;
  });
  const candidate = review.getByRole('region', { name: '해석' }).first();
  if (await candidate.count()) {
    await expect(candidate).toContainText('의미를 분석한 결과가 아닙니다');
    await candidate.getByRole('button', { name: '거절' }).click();
  }
  const after = await page.evaluate(async () => {
    const s: { facts: unknown[] } = await (
      await fetch('/api/journal', { cache: 'no-store' })
    ).json();
    return s.facts.length;
  });
  expect(after).toBe(before);

  // The next planned question asks for the next missing dimension and can be skipped.
  await expect(page.getByRole('button', { name: '건너뛰기' })).toBeVisible();
  const first = await page.getByRole('heading', { level: 2 }).first().innerText();
  await page.getByRole('button', { name: '건너뛰기' }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).not.toHaveText(first);

  // Mobile layout: nothing overflows horizontally.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});

test('keyboard reaches the confirm controls in order', async ({ page }) => {
  await page.goto('/');
  await command(page, {
    action: 'fact',
    fact: { kind: 'project', mode: 'fact', text: 'Synthetic scripts project.', quote: '', source: 'manual' },
  });
  await page.reload();
  await page.getByRole('button', { name: '인터뷰', exact: true }).click();
  await page.getByLabel('내 답변').fill('매주 하던 정리를 스크립트로 자동화했습니다.');
  await page.getByRole('button', { name: '답변 기록' }).click();
  const area = page.getByLabel('내 말로 확인 또는 정정').first();
  await area.focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('기록 유형').first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /확인하고 저장|정정해서 저장/ }).first()).toBeFocused();
});
