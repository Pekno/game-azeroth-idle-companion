import { test, expect } from '@playwright/test';
import { watchErrors, boot, pvpSave, inZone, setSpeed, SHOTS, closeOpen } from './playthrough/fixture.ts';
import { CONTENT } from '../unit/helpers/content.ts';
import { dollOf } from '../unit/helpers/gear.ts';

test('PvP on the road: the pin pulses in the Horde’s red, the fight, the honorable kill, the hearthstone before a ganker', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...pvpSave(), equipment: dollOf(CONTENT, 'Guerrier', 20, 'blue') } });
  await inZone(page);
  // Out of the inn and on the road before the track is touched (a track rolled as the group sets off would drop the step).
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 4);
  // Two weak Horde players (a hunter brings their pet: the hero must win this one) two steps ahead of the group (never between a giver and its objective).
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    // Plain fights only ahead (a quest giver's offer would wait for a click).
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    const k = z.outing + 2;
    z.track.splice(k, 0, { kind: 'pvp', pvp: [
      { name: 'Grumak', race: 'orc', cls: 'Guerrier', gender: 'm', role: 'dps', level: 15, gs: 0.05 },
      { name: 'Zogra', race: 'orc', cls: 'Chasseur', gender: 'f', role: 'dps', level: 12, gs: 0.05 },
    ] });
    g.touch('tracker');
  });
  // The pin: the Horde's emblem, a running animation (it is a looping pulse, not a one-shot), its glow in red.
  const pin = page.locator('#trip .tk.pvp.horde');
  await expect(pin).toBeVisible();
  await expect.poll(() => pin.evaluate((e) => e.getAnimations().length)).toBeGreaterThan(0);
  // (Polled: under a loaded run the pin can be read on the frame it is redrawn, its variable not set yet.)
  await expect.poll(() => pin.evaluate((e) => getComputedStyle(e).getPropertyValue('--pv').trim())).toBe('#ff2a1a');
  expect(await pin.evaluate((e) => e.getAnimations().some((a) => (a as CSSAnimation).animationName === 'pvpbeat' || (a as CSSAnimation).animationName === 'pvpburst'))).toBe(true);
  // The tracker's red line says it is coming.
  await expect(page.locator('#tracker .pvpl')).toContainText(/Joueurs de la Horde (dans \d étapes|à la prochaine étape)|Des joueurs de la Horde attaquent/);
  // The sim frozen, the pin hovered: the enemies, the rules, the way out.
  await setSpeed(page, 0);
  await page.waitForTimeout(1200);
  // forced: the pin never holds still (Playwright waits for a stable box).
  await pin.hover({ force: true });
  await expect(page.getByText('Ni XP ni butin : de l’honneur.')).toBeVisible();
  await expect(page.getByText('Grumak (Orc, Guerrier')).toBeVisible();
  await expect(page.getByText('Zogra (Orque, Chasseresse')).toBeVisible();
  await expect(page.getByText('Ta pierre de foyer te ramène à l’auberge avant.')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/01-zone-pvp-pin.png` });
  await page.mouse.move(5, 5);
  // The fight: the enemy in front on the target frame, with the Horde's emblem; the pin and the tracker go on.
  await setSpeed(page, 4);
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'fight' && !!z.fight?.pvp;
  }), { timeout: 120_000, intervals: [20] }).toBe(true);
  await setSpeed(page, 1);
  await page.waitForTimeout(900);
  const target = page.locator('#target');
  await expect(target).toBeVisible();
  await expect(target).toContainText(/Grumak|Zogra/);
  await expect(target.locator('.pvpic.horde')).toBeVisible();
  await expect(page.locator('#tracker .pvpl')).toContainText('Des joueurs de la Horde attaquent');
  await page.screenshot({ path: `${SHOTS}/01-zone-pvp.png` });
  // Won (no XP, no loot): an honorable kill, and the JcJ tab of the achievements.
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.stats.pvpWins ?? 0), { timeout: 120_000, intervals: [50] }).toBeGreaterThan(0);
  await setSpeed(page, 1);
  expect(await page.evaluate(() => (window as any).__ga.game.player.stats.honorKills ?? 0)).toBeGreaterThan(0);
  await page.keyboard.press('y');
  const ach = page.locator('#wAch');
  await expect(ach).toBeVisible();
  await ach.locator('[data-achview="pvp"]').click();
  await expect(ach.locator('[data-achview="pvp"]')).toHaveClass(/\bon\b/);
  await expect(ach).toContainText('An Honorable Kill');
  await expect(ach.locator('.achit .achrow.on')).toHaveCount(1);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-achievements-pvp.png` });
  await closeOpen(page);

  // A ganker two steps ahead, then the hearthstone: the group goes back to the inn, no PvP fight is played.
  const fights = await page.evaluate(() => (window as any).__ga.game.player.stats.pvpFights ?? 0);
  await setSpeed(page, 4);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    // Plain fights only ahead (a quest giver's offer would wait for a click).
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    const k = z.outing + 2;
    z.track.splice(k, 0, { kind: 'pvp', pvp: [{ name: 'Edric', race: 'orc', cls: 'Voleur', gender: 'm', role: 'dps', level: 32, ganker: true }] });
    g.touch('tracker');
    g.player.hearthCd = 0;
    g.dispatch({ type: 'hearth' });
  });
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.phase), { timeout: 120_000, intervals: [50] }).toBe('inn');
  expect(await page.evaluate(() => (window as any).__ga.game.player.stats.pvpFights ?? 0)).toBe(fights);
  expect(errors).toEqual([]);
});

test('PvP: an enemy player under the engine’s Polymorph is drawn as a sheep', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 4);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    z.track.splice(z.outing + 2, 0, { kind: 'pvp', pvp: [
      { name: 'Grumak', race: 'orc', cls: 'Guerrier', gender: 'm', role: 'dps', level: 15, gs: 0.05 },
      { name: 'Zogra', race: 'orc', cls: 'Chasseur', gender: 'f', role: 'dps', level: 14, gs: 0.05 },
    ] });
    g.touch('tracker');
  });
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'fight' && !!z.fight?.pvp;
  }), { timeout: 120_000, intervals: [20] }).toBe(true);
  // Frozen, the engine's own Polymorph laid on the first enemy player by the hero (the same call the cast makes), then a few frames drawn.
  await setSpeed(page, 0);
  const sheep = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const combat = g.zone.fight.combat;
    const spell = Object.values(g.content.spells as Record<string, any>).find((s) => s.morph && s.breaksOnDamage && /^Polymorph$/.test(s.name));
    const by = [...combat.units.values()].find((u: any) => u.side === 'party');
    const to = combat.foes.find((u: any) => u.kind === 'mate');
    if (!spell || !by || !to) return false;
    combat.layAuras(by, spell, to);
    return to.auras.some((a: any) => a.spell.morph);
  });
  expect(sheep).toBe(true);
  await setSpeed(page, 1);
  await page.waitForTimeout(700);
  await setSpeed(page, 0);
  await page.screenshot({ path: `${SHOTS}/pvp-polymorph.png` });
  expect(errors).toEqual([]);
});
