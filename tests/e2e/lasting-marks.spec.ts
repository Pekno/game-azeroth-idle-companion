import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, SHOTS } from './playthrough/fixture.ts';

test('a damage over time keeps its mark on the monster while it lasts', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Sombrefeu', cls: 'Démoniste', level: 14, xp: 0.2, zone: 'zone:12', settings: { ...awaySave(0).settings, autoTravel: false } } });
  await inZone(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__spawns = [];
    w.__ga.view.fx.onSpawn = (n: string) => w.__spawns.push(n);
    // Plain fights ahead, off the outing's route: at this level the zone's quests are hand-ins, and its monsters do not come at the hero on the way.
    const z = w.__ga.game.zone;
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null });
    w.__ga.setSpeed(1);
  });
  // Until Corruption (15 s) holds on the monster in the fight, then a few seconds more.
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run === null && !!(window as any).__ga.game.zone.fight?.combat?.units && [...(window as any).__ga.game.zone.fight.combat.units.values()].some((u: any) => u.auras?.some((a: any) => a.spell.line === 'Corruption'))), { timeout: 120_000, intervals: [250] }).toBe(true);
  const count = () =>
    page.evaluate(() => {
      const w = window as any;
      const names = w.__spawns as string[];
      return {
        // Corruption's mark is the client's plague (the warlock's line), its landing the shadow burst.
        loops: names.filter((n) => n === 'Corruption (plague cloud, lasting)').length,
        landings: names.filter((n) => n === 'Corruption (shadow burst and plague)').length,
        alive: [...w.__ga.view.fx.held.values()].filter((h: any) => h.fx.meta.name === 'Corruption (plague cloud, lasting)').length,
      };
    });
  const t0 = await count();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/lasting-dot.png`, clip: { x: 400, y: 300, width: 600, height: 260 } });
  const t1 = await count();
  // The mark is a loop held on the body while the aura lasts (issue #113): alive all along, not started again every cycle as the
  // one-shot was (about three starts in 2.5 s); a second Corruption on another monster may start one more.
  expect(t1.alive).toBeGreaterThanOrEqual(1);
  expect(t1.loops - t0.loops).toBeLessThanOrEqual(1);
  expect(t1.landings - t0.landings).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
