import { test } from '@playwright/test';
import { boot } from './playthrough/fixture.ts';
const TAG = process.env.TAG ?? 'after';
for (const w of [1152, 1512]) {
  test(`mock ${w}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: w, height: Math.round((w * 648) / 1152) });
    await boot(page);
    await page.locator('#create').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-race="troll"]').click();
    await page.waitForTimeout(1500);
    await page.locator('[data-cls="Mage"]').click();
    await page.waitForTimeout(Number(process.env.DT ?? 250));
    await page.locator('#create').screenshot({ path: `.pipeline/spike/shots/${TAG}-${w}.png` });
  });
}
