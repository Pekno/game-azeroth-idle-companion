import { test, expect } from '@playwright/test';
import { watchErrors, boot, walkerSave, inZone, SHOTS } from './playthrough/fixture.ts';

test('the zone title card after a flight plays on the walk into the zone, not under the Town window', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': walkerSave('Voyageuse') });
  await inZone(page);
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'travel', zoneId: 'zone:40' }));
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  // The Town window opens on landing: no card is playing then.
  // (The walk there meets the world's own monsters, #499: about ten minutes of game time, 75 s at ×8.)
  await expect.poll(() => page.evaluate(() => !!(window as any).__ga.game.zone.shop && (window as any).__ga.game.player.zone === 'zone:40'), { timeout: 150_000 }).toBe(true);
  expect(await page.evaluate(() => document.getElementById('zone')!.getAnimations().some((a) => a.playState === 'running'))).toBe(false);
  // Once the window shuts and the group walks into the zone, the card plays.
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.zone.shop) g.dispatch({ type: 'closeShop' });
    return document.getElementById('zt')!.textContent === 'Marche de l’Ouest' && document.getElementById('zone')!.getAnimations().some((a) => a.playState === 'running');
  }), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.screenshot({ path: `${SHOTS}/zone-title-walk.png` });
  expect(errors).toEqual([]);
});
