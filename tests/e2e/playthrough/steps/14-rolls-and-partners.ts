import { expect } from '@playwright/test';
import { setSpeed, SHOTS, closeOpen, type Ctx, need } from '../fixture.ts';

export async function rollsAndPartners(ctx: Ctx): Promise<void> {
  const { page, advWin, dmap, errors } = need(ctx, 'advWin', 'dmap', 'errors');
  // The fights are the engine's, a few minutes each at the hero's pace: the rest of the run goes by at a faster clock.
  await setSpeed(page, 40);

  // Roll on every item until the summary shows.
  const summary = page.locator('#veil .prop');
  let rolled = 0;
  // The run goes by at a fast clock, slowed to ×8 while a roll waits for its click. The switch runs in the page, every 20 ms: a roll
  // lasts 15 s of game time (0.4 s at ×40), and one that came and went between two of the test's polls was never rolled on (rolled 0).
  await page.evaluate(() => {
    const w = window as any;
    w.__rollClock = setInterval(() => w.__ga.setSpeed(w.__ga.game.rolls.some((x: any) => !x.done) ? 8 : 40), 20);
  });
  try {
    await expect(async () => {
      const btn = page.locator('#rolls [data-c="greed"]').first();
      if (await btn.isVisible()) {
        if (!rolled) {
          await page.screenshot({ path: `${SHOTS}/05-roll.png` });
          // The item rolled on: its tooltip.
          await page.locator('#rolls .roll .ic').first().hover();
          await expect(page.locator('#tip')).toContainText('Prix de vente', { timeout: 500 });
        }
        await btn.click().catch(() => {});
        rolled++;
      }
      await expect(summary).toContainText(/Donjon terminé|exclu|renoncé/, { timeout: 500 });
      // (A run with wipes takes its time, even at this clock: the seed's group decides.)
    }).toPass({ timeout: 540_000, intervals: [200] });
  } finally {
    await page.evaluate(() => clearInterval((window as any).__rollClock)).catch(() => {});
  }
  expect(rolled).toBeGreaterThan(0);
  // The battleground scoreboard's frame: the title on its bar, the run on the band, the rest on the black.
  await expect(summary).toHaveClass(/\bsframed\b/);
  await expect(summary.locator('.ftitle')).toHaveText(/Donjon terminé !|Tu as été exclu du groupe|Le groupe a renoncé/);
  // The damage table: a line a member of the group, the hero's among them.
  await expect(summary.locator('.sdms .sdm.me')).toHaveCount(1);
  // The group's bonus on its own line: what it gave, or why there was none.
  if (await summary.textContent().then((t) => /Donjon terminé/.test(t ?? ''))) await expect(summary).toContainText(/Prime du groupe|Pas de prime du groupe/);
  await page.screenshot({ path: `${SHOTS}/06-summary.png` });
  await setSpeed(page, 8);

  // In a run, A opens on the « Butin » tab: the run's items under a « Donjon · … » header (the veil put aside for the shot).
  await page.keyboard.press('a');
  await expect(advWin).toBeVisible();
  await expect(advWin.locator('[data-advtab="loot"]')).toHaveClass(/\bon\b/);
  await expect(advWin.locator('.advh').first()).toContainText(/^Donjon · \S/);
  await page.evaluate(() => { document.getElementById('veil')!.hidden = true; });
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/04-dungeon-loot-history.png` });
  await page.evaluate(() => { document.getElementById('veil')!.hidden = false; });
  await closeOpen(page);
  await expect(advWin).toBeHidden();

  // Invite someone if possible (before the charter, a recruit joins the guild-to-be), then back to the zone. A level-14 hero in their
  // first outfit can lose this run (this test skips their leveling), and a group that gave up has no one to recruit.
  if ((await summary.locator('.ftitle').textContent()) !== 'Le groupe a renoncé') {
    await expect(page.locator('#veil')).toContainText('Recrute les bons coéquipiers');
    const invite = page.locator('#veil [data-rec]').first();
    if (await invite.isVisible()) {
      await invite.click();
      await expect(page.locator('#veil')).toContainText(/a rejoint ta future guilde|a décliné/);
    }
  }
  await page.locator('#home').click();
  await expect(dmap).toBeHidden();
  await expect(page.locator('#tracker')).toContainText('Quêtes');
  await expect(page.locator('#loc')).toHaveText('The Barrens');

  // A zone invitation arrives; accepting adds a party frame (a frame that threw would have stopped the game: no error so far).
  // (The hero has the gold to restock at the inn: the engine's mage drinks a lot, and a poor one would go back every step.)
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.gold = Math.max(g.player.gold, 20_000);
  });
  expect(errors).toEqual([]);
  // A stranger comes only on an `adventurer` step, and the dump's quests of The Barrens may keep the group on a long
  // objective. Back from the run the group may first go to the inn, whose dawn rolls a new outing: a track set once would
  // be gone by then (the invitation then came only if the new track's own stranger was early enough, a race against the
  // timeout). So until the invitation shows, every step after the one under way is a stranger's, on whatever track is on;
  // once it shows, the strangers left become fights again (the next part needs a fight with the partner).
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    const kind = z.invite ? 'fight' : 'adventurer';
    // (Off the outing's route, whose rebuild after each step would take the strangers off again; three steps at least after the one under way.)
    z.routeTrack = null;
    while (z.track.length < z.outing + 4) z.track.push({ kind });
    for (let i = z.outing + 1; i < z.track.length; i++) if (z.invite ? z.track[i].kind === 'adventurer' : true) z.track[i] = { kind };
    return !!z.invite;
  }), { timeout: 90_000, intervals: [500] }).toBe(true);
  await expect(page.locator('#pops')).toContainText('Invitation de groupe');
  await page.screenshot({ path: `${SHOTS}/07-invite.png` });
  // (A clean partner: this step is about the frame, a leeroy who quits at the first fight is the unit tests'.)
  await page.evaluate(() => { const inv = (window as any).__ga.game.zone.invite; if (inv) inv.mate.traits = []; });
  const before = await page.locator('#party .pf').count();
  await page.locator('#zacc').click();
  // (A partner's frame, and their pet's when they have one: at least one more.)
  await expect.poll(() => page.locator('#party .pf').count(), { timeout: 10_000 }).toBeGreaterThan(before);
  await page.screenshot({ path: `${SHOTS}/08-zone-group.png` });

  // A partner falls in a fight: they lie there, their frame dims, the fight goes on; won, the group resurrects them or
  // waits for their ghost (phase 'fallen'), then everyone stands again.
  await setSpeed(page, 4);
  // (A fight the partner is in: one begun before they joined has no unit of theirs. The pointer off every window: a Town window under it would hold the game.)
  await page.mouse.move(5, 5);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'fight' && [...z.fight.units.values()].some((x: any) => !x.me && !x.pet);
  }, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    // At the game's own pace from here: the resurrection's phase is a few seconds long, and ×4 would pass it by.
    (window as any).__ga.setSpeed(1);
    const m = g.group.find((x: any) => !x.me);
    // (The engine's unit holds the life.)
    const f = g.zone.fight;
    const id = [...f.units].find(([, x]: any) => x === m)![0];
    const u = f.combat.units.get(id);
    // (Felled by the engine itself, now: a hair of life left to the foes' blows let the fight end first on a fast run, the partner standing and no frame ever dim.)
    f.combat.setLife(u, 0, null);
    // (The hero stands, whatever the monsters then do: the group is only a wipe when nobody does.)
    const hero = f.combat.units.get('hero');
    hero.base.damageTaken.all = hero.stats.damageTaken.all = -95;
    hero.hp = hero.stats.hpMax;
  });
  await expect(page.locator('#party .pf.dead')).toHaveCount(1, { timeout: 5_000 });
  await page.screenshot({ path: `${SHOTS}/08-fallen-fight.png` });
  await setSpeed(page, 1);
  await page.waitForFunction(() => (window as any).__ga.game.zone.phase === 'fallen', null, { timeout: 60_000 });
  // (The bar adds the yards left of the walk, in metres, since the views of #285: « · 0:06 · 47 m ».)
  await expect(page.locator('#trip .tct')).toHaveText(/^·\s\d:\d\d(\s·\s\d+\sm)?$/);
  await page.screenshot({ path: `${SHOTS}/08-fallen.png` });
  await setSpeed(page, 4);
  await page.waitForFunction(() => (window as any).__ga.game.zone.phase !== 'fallen', null, { timeout: 60_000 });
  await expect(page.locator('#party .pf.dead')).toHaveCount(0);
}
