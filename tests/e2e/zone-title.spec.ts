import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, SHOTS } from './playthrough/fixture.ts';

test('the zone title card after a flight plays on the walk into the zone, not under the Town window', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Voyageuse', level: 60, settings: { autoTravel: false, awayDungeons: false }, zone: 'zone:12' } });
  await inZone(page);
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'travel', zoneId: 'zone:40' }));
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  // The Town window opens on landing: no card is playing then.
  await expect.poll(() => page.evaluate(() => !!(window as any).__ga.game.zone.shop && (window as any).__ga.game.player.zone === 'zone:40'), { timeout: 60_000 }).toBe(true);
  expect(await page.evaluate(() => document.getElementById('zone')!.getAnimations().some((a) => a.playState === 'running'))).toBe(false);
  // Once the window shuts and the group walks into the zone, the card plays.
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.zone.shop) g.dispatch({ type: 'closeShop' });
    return document.getElementById('zt')!.textContent === 'Westfall' && document.getElementById('zone')!.getAnimations().some((a) => a.playState === 'running');
  }), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.screenshot({ path: `${SHOTS}/zone-title-walk.png` });
  expect(errors).toEqual([]);
});
