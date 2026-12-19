import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, setSpeed, SHOTS, pvpSave } from './playthrough/fixture.ts';

// Hidden, a character is drawn see-through: the screenshots show it (render/zone-scene.ts, HIDDEN_ALPHA).
for (const [race, cls, line, level, zone] of [['humain', 'Voleur', 'Stealth', 20, 'zone:10'], ['tauren', 'Druide', 'Prowl', 40, 'zone:405']] as const) {
  test(`a ${cls} in ${line} is on the road, hidden`, async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Furtif', race, gender: 'm', cls, level, zone, role: 'dps', spells: null, posture: line } });
    await inZone(page);
    await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.posture)).toBe(line);
    // A partner of each kind, and a mage who stays solid to compare with: they hide by their role's posture, as the hero does.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.settings.invitePolicy = 'none';
      const mate = (name: string, cls: string, race: string) => ({ name, cls, race, gender: 'f', role: 'dps', traits: [], known: [], hp: 100, mana: 100, level: 40 });
      g.group.push(mate('Dague', 'Voleur', g.player.race === 'tauren' ? 'orc' : 'humain'), mate('Griffe', 'Druide', 'tauren'), mate('Glace', 'Mage', g.player.race === 'tauren' ? 'mort-vivant' : 'humain'));
      g.touch('party');
      // Fights all the way: a short outing ends (the hero goes back to town) before the phases below come, which timed the test out.
      const z = g.zone;
      z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
      Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
      g.touch('tracker');
    });
    // (The chat would cover the partners' slots.)
    await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
    const freezeAt = async (phases: string[]) => {
      // (×8: the walk to the first camp is the real one of #285, a minute or more of game time; the phase waited for lasts long enough to freeze on at this speed.)
      await setSpeed(page, 8);
      await page.waitForFunction((ps) => ps.includes((window as any).__ga.game.zone.phase), phases, { polling: 16, timeout: 60_000 });
      await setSpeed(page, 0);
      await page.waitForTimeout(150);
    };
    // Running at the monster, not yet seen: all who hide are see-through, the mage solid.
    await freezeAt(['fight']);
    await page.screenshot({ path: `${SHOTS}/02-hidden-${cls}-run.png` });
    // Their openers landed, everyone is solid.
    await setSpeed(page, 1);
    await page.waitForTimeout(1200);
    await setSpeed(page, 0);
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${SHOTS}/02-hidden-${cls}-seen.png` });
    // The fight over, back on the road: all three who hide are see-through, the mage solid.
    await freezeAt(['wait']);
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${SHOTS}/02-hidden-${cls}-walk.png` });
    expect(errors).toEqual([]);
  });
}

// An enemy player who hides (a rogue in Stealth, a druid in Prowl) is not drawn at all until their opener: no body, shadow, nameplate or target frame.
// The party's own stealthers above stay see-through; a mage beside the enemy is solid from the start.
// What the scene shows of the enemy's names: the plates' text, and the target frame's.
const grumakShown = (page: import('@playwright/test').Page) => page.evaluate(() => ({
  plate: [...document.querySelectorAll('#plates .plate b')].some((b) => b.textContent === 'Grumak'),
  target: !(document.getElementById('target') as HTMLElement).hidden && (document.getElementById('target')!.textContent ?? '').includes('Grumak'),
}));

test('an enemy rogue and druid come on unseen', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    z.track.splice(z.outing + 1, 0, { kind: 'pvp', pvp: [
      { name: 'Grumak', race: 'orc', cls: 'Voleur', gender: 'm', role: 'dps', level: 18, gs: 0.2 },
      { name: 'Zogra', race: 'orc', cls: 'Mage', gender: 'f', role: 'dps', level: 17, gs: 0.2 },
      { name: 'Griffe', race: 'tauren', cls: 'Druide', gender: 'f', role: 'dps', level: 34, gs: 0.2 },
    ] });
    g.touch('tracker');
  });
  await setSpeed(page, 4);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    // (In view: the fight's first moments, or close enough on their way in.)
    return !!z.fight?.pvp && (z.phase === 'fight' || (z.phase === 'come' && z.mobX < 314));
  }, undefined, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(150);
  // The rogue has not opened (`foeSeen` lacks index 0, or the fight is still coming): no plate and no target frame for them.
  const early = await page.evaluate(() => (window as any).__ga.game.zone.phase === 'come' || !(window as any).__ga.view.choreo.foesSeen.has(0));
  if (early) expect(await grumakShown(page)).toEqual({ plate: false, target: false });
  await page.screenshot({ path: `${SHOTS}/02-hidden-pvp.png` });
  // Their opener lands: the rogue stands solid, with a plate.
  await setSpeed(page, 1);
  await page.waitForTimeout(1500);
  await setSpeed(page, 0);
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${SHOTS}/02-hidden-pvp-seen.png` });
  expect(errors).toEqual([]);
});

// A lone enemy rogue: the party waits in its slots, nothing is drawn nor targeted until the rogue opens, then they appear and the melee runs in.
test('a lone enemy rogue comes on unseen', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    z.track.splice(z.outing + 1, 0, { kind: 'pvp', pvp: [{ name: 'Grumak', race: 'orc', cls: 'Voleur', gender: 'm', role: 'dps', level: 18, gs: 0.2 }] });
    g.touch('tracker');
  });
  await setSpeed(page, 4);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    return !!z.fight?.pvp && (z.phase === 'fight' || (z.phase === 'come' && z.mobX < 314));
  }, undefined, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(150);
  const early = await page.evaluate(() => (window as any).__ga.game.zone.phase === 'come' || !(window as any).__ga.view.choreo.foesSeen.has(0));
  if (early) {
    expect(await grumakShown(page)).toEqual({ plate: false, target: false });
    await expect(page.locator('#target')).toBeHidden();
  }
  await page.screenshot({ path: `${SHOTS}/02-hidden-pvp-alone.png` });
  await setSpeed(page, 2);
  await page.waitForFunction(() => (window as any).__ga.view.choreo.foesSeen.has(0) && (window as any).__ga.game.zone.phase === 'fight', undefined, { polling: 16, timeout: 60_000 });
  await setSpeed(page, 0);
  await page.waitForTimeout(150);
  await expect(page.locator('#target')).toBeVisible();
  expect((await grumakShown(page)).target).toBe(true);
  await page.screenshot({ path: `${SHOTS}/02-hidden-pvp-alone-seen.png` });
  expect(errors).toEqual([]);
});

// An enemy druid fights as their beast and lies as one: a monster's poses, and a body on the road.
test('an enemy druid fights and falls in their beast', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': pvpSave() });
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await page.addStyleTag({ content: '#chatbox{visibility:hidden}' });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.track.splice(z.outing, z.track.length - z.outing, ...Array.from({ length: 20 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, leg: null }); // a road set by hand: the route's rebuild leaves it alone, and its walk under way (to a stop minutes away) is dropped
    z.track.splice(z.outing + 1, 0, { kind: 'pvp', pvp: [{ name: 'Griffe', race: 'tauren', cls: 'Druide', gender: 'f', role: 'dps', level: 20, gs: 0.2 }] });
    g.touch('tracker');
  });
  await setSpeed(page, 4);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    return !!z.fight?.pvp && z.phase === 'fight';
  }, undefined, { polling: 16, timeout: 120_000 });
  await setSpeed(page, 1);
  await page.waitForTimeout(1200);
  await setSpeed(page, 0);
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${SHOTS}/02-pvp-druid-fight.png` });
  // Down to their last point of life: the next blow leaves the body on the road.
  await page.evaluate(() => {
    const f = (window as any).__ga.game.zone.fight;
    f.combat.units.get(f.foeIds[0]).hp = 1;
  });
  await setSpeed(page, 1);
  await page.waitForFunction(() => (window as any).__ga.game.zone.fight?.combat.over === 'win' || (window as any).__ga.game.zone.phase !== 'fight', undefined, { polling: 16, timeout: 60_000 });
  await page.waitForTimeout(900);
  await setSpeed(page, 0);
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${SHOTS}/02-pvp-druid-body.png` });
  expect(errors).toEqual([]);
});
