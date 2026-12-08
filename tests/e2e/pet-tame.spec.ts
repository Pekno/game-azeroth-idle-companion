import { test, expect } from '@playwright/test';
import { watchErrors, boot, inZone, setSpeed, SHOTS, screenBoxes } from './playthrough/fixture.ts';
import { dollOf } from '../unit/helpers/gear.ts';
import { CONTENT } from '../unit/helpers/content.ts';

/*
 * The « Familier » window (issue #225): a level-12 orc hunter in Durotar (seven families to tame) opens it from the pet frame, sees the list and the pane
 * at 1152 and 1512 wide, tames the first creature through the channel (the cast bar names it, the chat says it) and the zone plays on.
 */

const hunterSave = () => ({ v: 4, name: 'Chasseur', race: 'orc', gender: 'm', cls: 'Chasseur', level: 12, xp: 0.2, zone: 'zone:14', equipment: dollOf(CONTENT, 'Chasseur', 12, 'green'), savedAt: Date.now() });

const VIEWS = [{ w: 1152, vp: { width: 1280, height: 720 } }, { w: 1512, vp: { width: 1680, height: 720 } }];

test('a hunter tames a creature of the zone from the Familier window, and the zone plays on', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hunterSave() });
  await inZone(page);
  await expect(page.locator('#petf')).toBeVisible();
  // Durotar offers families the wolf is not: the dot is on the pet frame.
  await expect(page.locator('#petf .pdot')).toHaveCount(1);
  for (const v of VIEWS) {
    await page.setViewportSize(v.vp);
    await page.locator('#petf').click();
    await expect(page.locator('#wPet')).toBeVisible();
    await expect(page.locator('#wPet .ftitle')).toHaveText('Familier');
    await expect(page.locator('#wPet .pfam').first()).toBeVisible();
    await expect(page.locator('#wPet .ppm')).toContainText('Vie');
    // Nothing runs out of the window or its list.
    const [win] = await screenBoxes(page, '#wPet:not([hidden])');
    expect(win[1] + win[3]).toBeLessThanOrEqual(v.w + 0.5);
    await page.screenshot({ path: `${SHOTS}/pet-window-${v.w}.png` });
    await page.keyboard.press('Escape');
    await expect(page.locator('#wPet')).toBeHidden();
    if (await page.locator('#gamemenu').isVisible()) await page.keyboard.press('Escape');
  }
  await page.locator('#petf').click();
  const first = page.locator('#wPet [data-psel]:not([data-psel="@active"])').first();
  await first.click();
  await expect(page.locator('#wPet .ppname')).toBeVisible();
  const name = (await page.locator('#wPet .ppname').textContent())!;
  // Between two fights: the button works once the group is not fighting.
  await setSpeed(page, 1);
  await page.waitForFunction(() => ['wait', 'come'].includes((window as any).__ga.game.zone.phase), undefined, { polling: 16, timeout: 120_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  const btn = page.locator('#wPet .qpb[data-act="petTame"]');
  await btn.click();
  await expect(page.locator('#wPet .ppwhy')).toContainText('Apprivoisement en cours');
  await setSpeed(page, 8);
  await expect(page.locator('#chatbox')).toContainText(`Vous apprivoisez ${name}`, { timeout: 120_000 });
  expect(await page.evaluate(() => (window as any).__ga.game.player.hunterPet?.creature)).toBeTruthy();
  const from = await page.evaluate(() => (window as any).__ga.game.zone.outing);
  await page.waitForFunction((at) => (window as any).__ga.game.zone.outing > at, from, { polling: 50, timeout: 120_000 });
  expect(errors).toEqual([]);
});
