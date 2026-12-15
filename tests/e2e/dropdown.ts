import type { Locator, Page } from '@playwright/test';

/** Picks `value` in the game's dropdown at `selector`: opens its list, clicks the row. */
export async function pickDropdown(scope: Page | Locator, selector: string, value: string): Promise<void> {
  const page = 'page' in scope && typeof scope.page === 'function' ? scope.page() : (scope as Page);
  await scope.locator(selector).click();
  await page.locator(`#ddList .ddi[data-v="${value}"]`).click();
}

/** The value a dropdown box holds. */
export const dropdownValue = (box: Locator): Promise<string | null> => box.getAttribute('data-value');

/** The labels of a dropdown's rows: opens it, reads them, closes it with Escape. */
export async function dropdownLabels(page: Page, selector: string): Promise<string[]> {
  await page.locator(selector).click();
  const labels = await page.locator('#ddList .ddi').allTextContents();
  await page.keyboard.press('Escape');
  return labels;
}
