import { expect, type Page } from '@playwright/test';
import { destinationOf, type PageName } from '../../src/web/nav';

// The workspace has two navigation layouts: a rail that lists every page (>= 960 px) and a
// bottom bar of five destinations with a sub-menu for the active destination (< 960 px).
// openPage works in both, so tests keep naming pages the way the owner sees them.
export async function openPage(page: Page, name: PageName) {
  // The menus only exist once the workspace has loaded.
  await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toBeVisible();
  const target = page.getByRole('button', { name, exact: true });
  if (!(await target.isVisible())) {
    const destination = destinationOf(name);
    if (!destination) throw new Error(`Unknown page ${name}`);
    await page
      .getByRole('navigation', { name: '주요 메뉴' })
      .getByRole('button', { name: destination.name, exact: true })
      .click();
    if (destination.pages[0] === name) return expectPage(page, name);
    await expect(target).toBeVisible();
  }
  await target.click();
  await expectPage(page, name);
}
// The page is current when its content region is shown and the matching control is marked.
export async function expectPage(page: Page, name: PageName) {
  await expect(page.locator(`fieldset[aria-label="${name}"]`)).toBeVisible();
}

// On small screens 공고 연구 shows one pane at a time; adding a vacancy lives in the "찾기·추가" pane.
// On wide screens all panes are visible and there is no pane switcher.
export async function showJobForm(page: Page) {
  const tab = page.getByRole('group', { name: '공고 연구 보기' }).getByRole('button', { name: '찾기·추가' });
  if (await tab.isVisible()) await tab.click();
  await expect(page.getByLabel('직무명')).toBeVisible();
}

// 서류 작성 shows one studio at a time (all stay mounted). Name is the picker label.
export async function showStudio(
  page: Page,
  name: 'CV·자기소개서' | '지원 자료' | '프로필·포트폴리오' | '면접 연습' | '후속·감사 메일',
) {
  await page.getByRole('group', { name: '작업 종류' }).getByRole('button', { name, exact: true }).click();
}
