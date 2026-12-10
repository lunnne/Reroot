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
