import { test, expect } from '@playwright/test';
import { watchErrors, boot, pvpSave, inZone, setSpeed, SHOTS } from './playthrough/fixture.ts';

// The same rules for everyone on the road: partners ride what their level gives them or run as a beast, as the hero would.
test('the partners ride on the road, a druid in their form or their Travel Form', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.invitePolicy = 'none';
    const mate = (name: string, cls: string, race: string, gender: string, role: string, level: number) => ({ name, cls, race, gender, role, traits: [], known: [], hp: 100, mana: 100, level });
    g.group.push(mate('Cavalier', 'Guerrier', 'humain', 'm', 'dps', 45), mate('Epique', 'Mage', 'gnome', 'f', 'dps', 60), mate('Vitesse', 'Druide', 'elfe-de-la-nuit', 'f', 'dps', 35), mate('Ourson', 'Druide', 'elfe-de-la-nuit', 'm', 'tank', 20));
    g.touch('party');
  });
  const from = await page.evaluate(() => (window as any).__ga.game.zone.outing);
  await setSpeed(page, 2);
  // A step on, everyone at their slot and walking: the walk's first moments would catch them walking in.
  await page.waitForFunction((at) => {
    const g = (window as any).__ga.game;
    return g.zone.outing > at && g.zone.phase === 'wait' && g.zone.t > 200;
  }, from, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/02-road-riders.png` });
  expect(errors).toEqual([]);
});

// The hero's mount is a buff of their row while they ride (issue #106), not a mark on the portrait: there between two steps, gone in a fight.
test('the mount is a buff of the hero while riding on the road, not a mark on the portrait', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.invitePolicy = 'none';
    g.player.mount = 1;
    g.touch('hud');
  });
  await expect(page.locator('#umount')).toHaveCount(0);
  await setSpeed(page, 2);
  // Riding between two steps: the buff is the first of the row.
  await page.waitForFunction(() => { const z = (window as any).__ga.game.zone; return z.phase === 'wait' && z.t > 200; }, undefined, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(300);
  const buff = page.locator('#buffs .bf[data-mount]');
  await expect(buff).toHaveCount(1);
  await buff.hover();
  await expect(page.locator('#tip')).toContainText('+60 %');
  await page.screenshot({ path: `${SHOTS}/02-mount-buff.png` });
  // In a fight, on foot: no buff.
  await setSpeed(page, 4);
  await page.waitForFunction(() => (window as any).__ga.game.zone.phase === 'fight', undefined, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(300);
  await expect(page.locator('#buffs .bf[data-mount]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// A partner warlock whose demon fell summons it anew as the hero does: the group stands and waits, the partner in the cast pose (even one who rides), no cast bar.
test('a partner summons their fallen demon, the group waiting', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.invitePolicy = 'none';
    g.group.push({ name: 'Grimval', cls: 'Démoniste', race: 'humain', gender: 'f', role: 'dps', traits: [], known: [], hp: 100, mana: 100, level: 45 });
    g.touch('party');
  });
  const from = await page.evaluate(() => (window as any).__ga.game.zone.outing);
  await setSpeed(page, 2);
  await page.waitForFunction((at) => {
    const g = (window as any).__ga.game;
    return g.zone.outing > at && g.zone.phase === 'wait' && g.zone.t > 200 && g.group.every((m: any) => m.hp > 50);
  }, from, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  // The demon falls and the partner has just said so: the fight's end does it (pet.ts revivePet), the walk starts the cast.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.group.find((m: any) => m.name === 'Grimval').demonGone = true;
    g.pets.delete('Grimval');
    g.touch('party');
  });
  await setSpeed(page, 1);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'cast' && z.cast?.who?.name === 'Grimval' && z.t > 500;
  }, undefined, { polling: 16, timeout: 30_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/02-road-demon-summon.png` });
  await expect(page.locator('#castbar')).toBeHidden();
  await setSpeed(page, 4);
  await page.waitForFunction(() => {
    const g = (window as any).__ga.game;
    return !g.zone.cast && g.pets.has('Grimval');
  }, undefined, { polling: 16, timeout: 30_000 });
  expect(errors).toEqual([]);
});

// An enemy player has what a partner has: they ride in, then fight on foot with their pet and their totems; one who flees rides off.
test('enemy players ride in, with their pets and totems, and ride off', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox,#tracker{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    // (The enemies come first: a plain fight before them is a real pack of the zone now (#499) that can kill the hero before the road reaches them.)
    z.track.splice(z.outing, 0, { kind: 'pvp', pvp: [
      { name: 'Traqueur', race: 'orc', cls: 'Chasseur', gender: 'm', role: 'dps', level: 40, gs: 0.02 },
      { name: 'Sombre', race: 'mort-vivant', cls: 'Démoniste', gender: 'f', role: 'dps', level: 60, gs: 0.02 },
      { name: 'Foudre', race: 'tauren', cls: 'Chaman', gender: 'm', role: 'dps', level: 41, gs: 0.02 },
    ] });
    // (The walk to the first fight is not what this looks at: a minute of game, which a starved runner did not play, with the fight, inside the two minutes below.)
    if (z.phase === 'wait') z.t = 1e9;
    g.touch('tracker');
  });
  await setSpeed(page, 4);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    return !!z.fight?.pvp && z.phase === 'come';
  }, undefined, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  // Close to the hero, set rather than waited for: the approach's last 10 px last ~140 ms of game time, which a loaded runner's frame at ×4 steps over.
  await page.evaluate(() => { const z = (window as any).__ga.game.zone; z.mobX = Math.min(z.mobX, 312); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/02-pvp-riding-in.png` });
  // The hero holds out long enough to see the fight.
  await page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    const hero = z.fight.combat.units.get('hero');
    hero.base.hpMax = hero.stats.hpMax = hero.hp = 1e7;
  });
  await setSpeed(page, 2);
  await page.waitForFunction(() => (window as any).__ga.game.zone.phase === 'fight', undefined, { polling: 16, timeout: 60_000 });
  await page.waitForTimeout(1800);
  await setSpeed(page, 0);
  await page.waitForTimeout(150);
  const fight = await page.evaluate(() => {
    const f = (window as any).__ga.game.zone.fight;
    return { foes: f.foeIds.length, pets: f.pvpPets.length, totems: f.combat.totems.length };
  });
  expect(fight.pets).toBe(2);
  expect(fight.foes).toBe(5);
  expect(fight.totems).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/02-pvp-pets-totems.png` });
  // They give up: the fight's time is up.
  await page.evaluate(() => { (window as any).__ga.game.zone.fight.t = 90_000; });
  await setSpeed(page, 1);
  await page.waitForFunction(() => (window as any).__ga.game.zone.phase !== 'fight', undefined, { polling: 16, timeout: 60_000 });
  await page.waitForTimeout(350);
  await setSpeed(page, 0);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SHOTS}/02-pvp-riding-off.png` });
  expect(errors).toEqual([]);
});
