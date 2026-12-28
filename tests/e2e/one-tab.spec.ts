import { test, expect } from '@playwright/test';
import { watchErrors, boot, walkerSave, inZone, enterWorld, SHOTS, savedHero } from './playthrough/fixture.ts';

test('one tab plays the save: a second tab takes it over, the first stops', async ({ page }) => {
  const errors = watchErrors(page);
  // A human warrior of level 12 in Elwynn Forest, saved just now (no catch-up), in the greens of its level (`walkerSave`).
  await boot(page, { 'groupe-aleatoire-v4': walkerSave('Doublon') });
  await inZone(page);
  await expect(page.locator('#loc')).toHaveText('Forêt d’Elwynn');
  // The game opened again in a second tab: it claims the save (save/storage.ts), the first writes its last state and stops.
  const second = await page.context().newPage();
  const errors2 = watchErrors(second);
  await second.goto('/?seed=43');
  await enterWorld(second);
  await inZone(second);
  const elsewhere = page.locator('#elsewhere');
  await expect(elsewhere).toBeVisible();
  await expect(elsewhere).toContainText('Partie ouverte ailleurs');
  await expect(second.locator('#elsewhere')).toHaveCount(0);
  const time = () => page.evaluate(() => (window as any).__ga.game.time);
  const stopped = await time();
  await page.waitForTimeout(500);
  expect(await time()).toBe(stopped);
  await page.screenshot({ path: `${SHOTS}/15-elsewhere.png` });
  // The second tab flies to Westfall; its reload finds it there (the first tab, live, used to write Elwynn over it).
  await second.evaluate(() => (window as any).__ga.game.dispatch({ type: 'travel', zoneId: 'zone:40' }));
  await second.evaluate(() => (window as any).__ga.setSpeed(8));
  await expect.poll(() => second.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.zone.shop) g.dispatch({ type: 'closeShop' });
    return g.player.zone === 'zone:40' && !g.zone.travel;
  }), { timeout: 180_000 }).toBe(true);
  // (The route to Westfall is real now (#339), and so are its monsters (#499): about ten minutes of game time with the fights on the way, so the wait is long.)
  // (Its save is written on the change flag: wait for the stored zone rather than for a while.)
  await expect.poll(() => savedHero(second).then((h) => h?.zone), { timeout: 15_000, intervals: [100] }).toBe('zone:40');
  await second.reload();
  await enterWorld(second);
  await inZone(second);
  await expect(second.locator('#loc')).toHaveText('Marche de l’Ouest');
  expect(await savedHero(page).then((h) => h.zone)).toBe('zone:40');
  // « Jouer ici » takes it back: the first tab reloads on what the second left, and the second stops.
  await page.locator('#playhere').click();
  await enterWorld(page);
  await inZone(page);
  await expect(page.locator('#loc')).toHaveText('Marche de l’Ouest');
  await expect(second.locator('#elsewhere')).toBeVisible();
  expect([...errors, ...errors2]).toEqual([]);
  await second.close();
});
