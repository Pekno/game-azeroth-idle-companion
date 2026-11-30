import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, SHOTS, setSpeed, closeOpen } from './playthrough/fixture.ts';

test('Déconnexion goes back to the character select without reloading the page, and the hero can enter again', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Partante', level: 12 } });
  await inZone(page);
  // A mark on the page: a reload would lose it. The first game's object, to see that nothing of it runs on.
  await page.evaluate(() => {
    (window as any).__stay = true;
    (window as any).__old = (window as any).__ga.game;
  });
  // Dirty the screen: the bag and the spellbook open, the speed raised.
  await setSpeed(page, 4);
  await page.keyboard.press('b');
  await expect(page.locator('#wBag')).toBeVisible();
  await page.keyboard.press('k');
  await expect(page.locator('#wSpell')).toBeVisible();
  await closeOpen(page);
  await closeOpen(page);

  await page.keyboard.press('Escape');
  await expect(page.locator('#gamemenu')).toBeVisible();
  await page.locator('#gmLogout').click();
  await expect(page.locator('#charselect')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('#login')).toHaveCount(0);
  // The same page: no reload; the game is gone (its debug hook too) and the old one no longer plays.
  expect(await page.evaluate(() => (window as any).__stay)).toBe(true);
  expect(await page.evaluate(() => (window as any).__ga)).toBeUndefined();
  const t0 = await page.evaluate(() => (window as any).__old.time as number);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__old.time as number)).toBe(t0);
  await expect(page.locator('.csrow')).toHaveCount(1);
  await expect(page.locator('.csrow').first()).toContainText('Partante');
  await page.screenshot({ path: `${SHOTS}/logout-1-select.png` });

  // Back in: a new game on a clean screen (nothing left open, the windows work again).
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await inZone(page);
  expect(await page.evaluate(() => (window as any).__stay)).toBe(true);
  expect(await page.evaluate(() => (window as any).__ga.game === (window as any).__old)).toBe(false);
  await expect(page.locator('#uname')).toHaveText('Partante');
  await expect(page.locator('#wBag')).toBeHidden();
  await expect(page.locator('#gamemenu')).toBeHidden();
  await setSpeed(page, 4);
  await page.keyboard.press('b');
  await expect(page.locator('#wBag')).toBeVisible();
  await expect(page.locator('#wBag .bslot').first()).toBeVisible();
  await page.keyboard.press('k');
  await expect(page.locator('#wSpell')).toBeVisible();
  await expect(page.locator('#wSpell .bcell').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/logout-2-back.png` });
  // The new game plays, the old one stays still; one key press toggles a window once (no listener of the first game left).
  const t1 = await page.evaluate(() => (window as any).__ga.game.time as number);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__ga.game.time as number)).toBeGreaterThan(t1);
  expect(await page.evaluate(() => (window as any).__old.time as number)).toBe(t0);
  await closeOpen(page);
  await closeOpen(page);
  await page.keyboard.press('c');
  await expect(page.locator('#wChar')).toBeVisible();
  await page.keyboard.press('c');
  await expect(page.locator('#wChar')).toBeHidden();
  // A second logout from the second game works too.
  await page.keyboard.press('Escape');
  await page.locator('#gmLogout').click();
  await expect(page.locator('#charselect')).toBeVisible({ timeout: 90_000 });
  expect(await page.evaluate(() => (window as any).__stay)).toBe(true);
  expect(errors).toEqual([]);
});
