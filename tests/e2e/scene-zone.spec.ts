import { test, expect, type Page } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The road draws the zone under the hero's place (issue #475, render/scene-zone.ts). A zone change whose route is one walk from Westfall's Town to Elwynn Forest's is put on the
 * hero through `window.__ga`: the road starts on Westfall, the border into Elwynn comes in from the right and goes by with the road (a blend under way: `view.scene.from`), and
 * the road ends on Elwynn, all before the trip lands (the sim's zone is still Westfall); the minimap's title (`#loc`) and picture follow it, and Elwynn's title card plays at the border (the trip goes on to Redridge: Elwynn is a zone on its way). Looked at in `scene-zone-<westfall|border|elwynn>-<w>.png`.
 */

test.use({ deviceScaleFactor: 2 });

const WALK_MS = 120_000;
const scene = (page: Page) => page.evaluate(() => { const g = (window as any).__ga; return { zone: g.view.scene.zone, from: g.view.scene.from, sim: g.game.player.zone }; });

for (const w of [1152, 1512]) {
  test(`a walk from Westfall into Elwynn Forest changes the road's zone at the border, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Voyageur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate((ms) => {
      const g = (window as any).__ga;
      g.setSpeed(0);
      const z = g.game.zone;
      // (A trip on to Redridge Mountains: Elwynn is on its way, so its title card plays at the border; a trip's own destination has its card at the arrival.)
      z.travel = { to: 'zone:44', route: { ms, fare: 0, paid: true, legs: [{ kind: 'walk', ms, from: 'Marche de l’Ouest', to: 'Forêt d’Elwynn', yd: 1500 }] } };
      z.walk = 0;
      z.phase = 'travel';
      // The flight's own mark (the hearthstone's cast, then the Town's street), a tenth into the walk.
      z.t = 2500 + 3500 + ms * 0.1;
      g.game.touch('tracker');
    }, WALK_MS);
    await page.waitForFunction(() => (window as any).__ga.view.scene.zone === 'zone:40', null, { timeout: 10_000 });
    await expect(page.locator('#loc')).toHaveText('Marche de l’Ouest');
    await page.screenshot({ path: `${SHOTS}/scene-zone-westfall-${w}.png` });
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => (window as any).__ga.view.scene.from === 'zone:40', null, { timeout: 60_000, polling: 50 });
    await page.waitForTimeout(400);
    const mid = await scene(page);
    expect(mid).toMatchObject({ zone: 'zone:12', from: 'zone:40', sim: 'zone:40' });
    // The zone's title card, as at an arrival.
    await expect(page.locator('#zt')).toHaveText('Forêt d’Elwynn');
    expect(await page.evaluate(() => document.getElementById('zone')!.getAnimations().some((a) => a.playState === 'running'))).toBe(true);
    await page.screenshot({ path: `${SHOTS}/scene-zone-border-${w}.png` });
    await page.waitForFunction(() => { const s = (window as any).__ga.view.scene; return s.zone === 'zone:12' && !s.from; }, null, { timeout: 30_000, polling: 50 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    // Still on the way: the sim's zone is Westfall's until the trip lands.
    expect(await scene(page)).toMatchObject({ zone: 'zone:12', from: null, sim: 'zone:40' });
    // The minimap's title and picture are the zone the road draws (scene-zone-elwynn: Elwynn's map round the arrow).
    await expect(page.locator('#loc')).toHaveText('Forêt d’Elwynn');
    await page.screenshot({ path: `${SHOTS}/scene-zone-elwynn-${w}.png` });
    expect(errors).toEqual([]);
  });
}
