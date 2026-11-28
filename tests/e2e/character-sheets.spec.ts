import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, setSpeed, modelStacks, SHOTS } from './playthrough/fixture.ts';

// The biggest model (the tauren druid, who also has the least room across), the one that just fits at × 4, the longest racial, the smallest model.
for (const [race, gender, cls, name] of [
  ['tauren', 'm', 'Druide', 'Gordin'],
  ['tauren', 'f', 'Chaman', 'Terra'],
  ['elfe-de-la-nuit', 'f', 'Chasseur', 'Lune'],
  ['gnome', 'm', 'Mage', 'Bricolo'],
] as const) {
  test(`the character sheet holds a ${race} ${gender} ${cls}: the model, the racial, the checkbox and the stats don’t overlap`, async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name, race, gender, cls, level: 8 } });
    await inZone(page);
    await setSpeed(page, 0);
    await page.keyboard.press('c');
    const sheet = page.locator('#wChar');
    await expect(sheet.locator('.csprite')).toBeVisible();
    for (const [what, bottom, top] of await modelStacks(page, '#wChar')) expect(bottom, what).toBeLessThanOrEqual(top + 0.5);
    await page.screenshot({ path: `${SHOTS}/02-window-char-${race}-${gender}.png` });
    expect(errors).toEqual([]);
  });
}
