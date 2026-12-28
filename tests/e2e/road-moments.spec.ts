import { test, expect, type Page } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';
import { CONTENT } from './content.ts';
import { isRareRank } from '../../src/sim/rares.ts';
import { chestPoints } from '../../src/sim/zone/spawns.ts';

/*
 * Road moments (#482, step 9): the « Sur la route » frame on a routed outing. A rare is put on the route right under the walk and the outing's clock moved back
 * two minutes, so the budget allows a moment without waiting on chance. One is answered by a click (« Y aller »: the fight starts), one runs out at ×8 (the
 * cautious « Continuer »: « Tu continues ta route. », the stop done unfought), Escape takes the default, and the pointer moving over the frame holds the timer.
 * The frame's screenshots (2 options; 3 with a camp) and the zone map's ★ at 1152 and 1512 wide.
 */

const LEVEL = 10;
const save = () => heroSave({ name: 'Routier', race: 'humain', gender: 'm', cls: 'Guerrier', level: LEVEL, zone: 'zone:12', spells: null });
/** The rare of Elwynn nearest the hero's level, so its fight can be priced. */
const rare = (CONTENT.zones.find((z) => z.id === 'zone:12')?.mobs ?? []).filter((m) => isRareRank(m.rank) && m.at?.length).sort((a, b) => Math.abs(a.level[0] - LEVEL) - Math.abs(b.level[0] - LEVEL))[0];

/** Plays until the hero walks his route, then freezes the sim. */
async function onRoute(page: Page): Promise<void> {
  await inZone(page);
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await page.waitForFunction(() => document.querySelectorAll('#trip i.tk').length >= 1, null, { timeout: 120_000, polling: 100 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

/** Puts a rare under the walk, the outing two minutes old and the budget fresh, then lets the game run until the frame is up (and freezes it again). */
async function raise(page: Page, kind: 'rare' | 'node' = 'rare'): Promise<void> {
  await page.evaluate(({ id, kind, n }) => {
    const ga = (window as any).__ga;
    const g = ga.game, z = g.zone;
    // The zone's real chests (#545) are all opened for the night: one met on the way to the planted stop would be walked to first, and the moment is asked only on the
    // first tick of a walk, which a loot window's stood time (restOrWait's walkSkipped) has already passed.
    const back = (g.player.spawnBack[g.player.zone] ??= { m: {}, n: {}, c: {} });
    for (let i = 0; i < n; i++) back.c[i] = [g.time + 1e9, 0];
    const node = kind === 'rare' ? { kind: 'rare', mob: g.zoneDef().mobs.find((m: any) => m.id === id) } : { kind: 'node', node: g.zoneDef().nodes[0] };
    z.track.splice(z.outing, 0, node);
    z.leg = null;
    z.phase = 'wait';
    z.t = 0;
    z.sum.t = g.time - 120_000;
    z.roads.lastAt = -Infinity;
    z.roads.raised = 0;
    ga.setSpeed(8);
  }, { id: rare.id, kind, n: chestPoints(CONTENT.zones.find((z) => z.id === "zone:12")!).length });
  // A fight met on the way to it may come first (the walk's own aggro), or the frame of a pack the hero would not pull (#499), which is given its cautious pick
  // and its share of the outing's budget back: the frame waited for comes when the walk to the rare is planned. The game is frozen in the page as it comes up.
  await page.waitForFunction((kind) => {
    const ga = (window as any).__ga;
    const z = ga.game.zone;
    const m = z.moment;
    if (!m) return false;
    if (m.kind !== kind) {
      ga.game.dispatch({ type: 'roadChoice', id: m.id, pick: m.defaultPick });
      z.roads.lastAt = -Infinity;
      z.roads.raised = 0;
      return false;
    }
    ga.setSpeed(0);
    return true;
  }, kind, { timeout: 90_000, polling: 100 });
  await expect(page.locator('#roadMoment')).toBeVisible();
}

const open = (page: Page) => page.evaluate(() => { const m = (window as any).__ga.game.zone.moment; return m ? { id: m.id, t: m.t, kind: m.kind } : null; });

for (const w of [1152, 1512]) {
  test(`a moment answered by a click, one that times out at ×8, Escape and the hover hold, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);

    // One answered: « Y aller » by click, and the fight with the rare starts.
    await raise(page);
    const f = page.locator('#roadMoment');
    await expect(f).toContainText('Détour');
    await expect(f).toContainText('Risque');
    await expect(f.locator('button[data-pick]')).toHaveCount(2);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/road-moments-frame-${w}.png` });
    await f.locator('button[data-pick="go"]').click();
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await expect(f).toBeHidden();
    await page.waitForFunction(() => !!(window as any).__ga.game.zone.fight, null, { timeout: 60_000, polling: 100 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));

    // One timed out at ×8: the cautious pick, the chat line, the stop done and unfought.
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.fight = null; });
    await raise(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await expect(f).toBeHidden({ timeout: 30_000 });
    await expect(page.locator('#chat')).toContainText('Tu continues ta route.');
    // The rare was passed unfought: no fight under way, the stop done, no pick taken.
    const left = await page.evaluate(() => { const z = (window as any).__ga.game.zone; const n = z.track.find((x: any) => x.asked && x.kind === 'rare' && x.done && !x.roadPick); return { moment: z.moment, passed: !!n }; });
    expect(left.moment).toBeNull();
    expect(left.passed).toBe(true);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));

    // Escape takes the default (and does not open the Game Menu).
    await raise(page);
    await page.keyboard.press('Escape');
    await expect(f).toBeHidden();
    await expect(page.locator('#gamemenu')).toBeHidden();

    // The pointer moving over the frame holds the timer, at ×8.
    await raise(page);
    const box = (await f.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 20);
    await page.mouse.move(box.x + box.width / 2 + 5, box.y + 25);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    const t0 = (await open(page))!.t;
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(400);
      await page.mouse.move(box.x + box.width / 2 + (i % 2 ? 5 : -5), box.y + 25);
    }
    const t1 = (await open(page))?.t;
    expect(t1).toBe(t0);
    expect(errors).toEqual([]);
  });

  test(`the frame with three options, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    // A camp of enemy players: « Contourner », « Combattre » and « Attendre ».
    await page.evaluate(() => {
      const ga = (window as any).__ga;
      const g = ga.game, z = g.zone;
      const mob = g.zoneDef().mobs.find((m: any) => !m.rank || m.rank === 'normal') ?? g.zoneDef().mobs[0];
      z.track.splice(z.outing, 0, { kind: 'pvp', pvp: [{ name: 'Gankor', level: g.player.level + 1, cls: 'Voleur', race: 'orc' }, { name: 'Bloodfang', level: g.player.level, cls: 'Mage', race: 'troll' }], mob });
      z.leg = null; z.phase = 'wait'; z.t = 0;
      z.sum.t = g.time - 120_000;
      z.roads.lastAt = -Infinity;
      z.roads.raised = 0;
      ga.setSpeed(8);
    });
    const f = page.locator('#roadMoment');
    await expect(f).toBeVisible({ timeout: 90_000 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await expect(f.locator('button[data-pick]')).toHaveCount(3);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/road-moments-camp-${w}.png` });
    expect(errors).toEqual([]);
  });

  test(`the frame of a hero arriving hurt, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    // A pack ahead, the hero at a third of his life: « Se reposer » (the default) and « Continuer ».
    await page.evaluate(() => {
      const ga = (window as any).__ga;
      const g = ga.game, z = g.zone;
      const mob = g.zoneDef().mobs.find((m: any) => !m.rank || m.rank === 'normal') ?? g.zoneDef().mobs[0];
      g.group[0].hp = 30;
      z.track.splice(z.outing, 0, { kind: 'fight', mob, met: true });
      z.leg = null; z.phase = 'wait'; z.t = 0;
      z.sum.t = g.time - 120_000;
      z.roads.lastAt = -Infinity;
      z.roads.raised = 0;
      ga.setSpeed(8);
    });
    const f = page.locator('#roadMoment');
    await expect(f).toBeVisible({ timeout: 90_000 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await expect(f).toContainText('blessé');
    await expect(f).toContainText('de repos');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/road-moments-hurt-${w}.png` });
    expect(errors).toEqual([]);
  });

  test(`the frame of a giver moment, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    // A planted giver moment (the sim raises it from a real giver or stranger; here only the frame is looked at).
    await page.evaluate(() => {
      const g = (window as any).__ga.game, z = g.zone;
      z.moment = { id: ++z.roads.seq, kind: 'giver', step: z.outing, name: 'Maréchal McBride', t: g.time, dur: 600_000, defaultPick: 'on', options: [{ pick: 'on', label: 'Continuer', addMs: 0, risk: 0, xp: 0, reward: '' }, { pick: 'take', label: 'Prendre la quête', addMs: 9000, risk: 0, xp: 250, reward: '250 XP, « Le nettoyage du camp des kobolds »' }] };
      g.touch('tracker');
    });
    const f = page.locator('#roadMoment');
    await expect(f).toBeVisible();
    await expect(f).toContainText('Maréchal McBride');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/road-moments-giver-${w}.png` });
    expect(errors).toEqual([]);
  });

  test(`the frame of a help moment, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    // A planted help moment (the sim raises it from a real giver or stranger; here only the frame is looked at).
    await page.evaluate(() => {
      const g = (window as any).__ga.game, z = g.zone;
      z.moment = { id: ++z.roads.seq, kind: 'help', step: z.outing, name: 'Nervi défias', t: g.time, dur: 600_000, defaultPick: 'on', options: [{ pick: 'on', label: 'Continuer', addMs: 0, risk: 0, xp: 0, reward: '' }, { pick: 'help', label: 'Aider', addMs: 20000, risk: 1, xp: 90, reward: 'monstre, 90 XP' }] };
      g.touch('tracker');
    });
    const f = page.locator('#roadMoment');
    await expect(f).toBeVisible();
    await expect(f).toContainText('Nervi défias');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/road-moments-help-${w}.png` });
    expect(errors).toEqual([]);
  });

  test(`the zone map's ★ on a rare ahead, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    // A rare ahead on the route, the outing two minutes old: the map marks it with a ★ and the legend names it.
    await page.evaluate(({ id }) => {
      const g = (window as any).__ga.game, z = g.zone;
      const mob = g.zoneDef().mobs.find((m: any) => m.id === id);
      z.track.splice(z.outing + 1, 0, { kind: 'rare', mob, at: [mob.at[0][0], mob.at[0][1]] });
      z.sum.t = g.time - 120_000;
      z.roads.raised = 0;
      g.touch('tracker');
      (window as any).__ga.toggleWin('wMap');
    }, { id: rare.id });
    await page.locator('[data-zone="zone:12"]').first().click();
    await expect(page.locator('#wmmk')).toBeVisible();
    await expect(page.locator('#wmleg')).toContainText('moment');
    await page.waitForTimeout(500);
    // The ★ is on the map (a mark of kind moment), and its tooltip names the rare and says how far it is.
    const star = page.locator('#wmmk .wmk.moment');
    await expect(star).toHaveCount(1);
    await star.hover();
    await expect(page.locator('#tip')).toContainText(rare.name);
    await expect(page.locator('#tip')).toContainText('de toi');
    await page.screenshot({ path: `${SHOTS}/road-moments-map-${w}.png` });
    // Once the outing's budget is spent the star goes (the legend keeps no « moment » either).
    await page.evaluate(() => { const z = (window as any).__ga.game.zone; z.roads.raised = 99; });
    await expect(star).toHaveCount(0);
    await expect(page.locator('#wmleg')).not.toContainText('moment');
    expect(errors).toEqual([]);
  });
}
