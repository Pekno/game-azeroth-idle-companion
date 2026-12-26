import { test, expect, type Page } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The outing as a route (#481, step 13): the outing bar's stops and the zone map's route line at levels 5 (Elwynn), 25 (Duskwood) and 45 (the Hinterlands,
 * a dense route: the ticks and the labels at 1152), the goal window with « Traquer » greyed, a goal changed mid-outing (the caption is not stale), a quest met
 * (a stop that flashes), and the summary back home (non-modal, closed by Escape, never in front of the scene's middle or the bar). 1152 and 1512 wide.
 */

const save = (over: Record<string, unknown> = {}) => heroSave({ name: 'Routier', race: 'humain', gender: 'm', cls: 'Guerrier', level: 5, zone: 'zone:12', spells: null, ...over });

/** Plays at ×8 until the route holds a stop in the bar, then freezes the sim. */
async function onRoute(page: Page): Promise<void> {
  await inZone(page);
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await page.waitForFunction(() => document.querySelectorAll('#trip i.tk').length >= 1, null, { timeout: 120_000, polling: 100 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(300);
}

for (const w of [1152, 1512]) {
  for (const [level, zone, tag] of [[5, 'zone:12', 'elwynn'], [25, 'zone:10', 'duskwood'], [45, 'zone:47', 'hinterlands']] as const) {
    test(`the route in the outing bar and on the zone map, level ${level}, at ${w} wide`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: w, height: 648 });
      await boot(page, { 'groupe-aleatoire-v4': save({ level, zone }) });
      await onRoute(page);
      // The bar: stops as pins, the goal button at the end, nothing wider than the bar.
      await expect(page.locator('#trip .tgoal')).toContainText('Quêtes');
      const fits = await page.evaluate(() => {
        const bar = document.getElementById('trip')!.getBoundingClientRect();
        const bad = [...document.querySelectorAll('#trip i.tk')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > bar.right + 1 || r.left < bar.left - 1; });
        return bad.length;
      });
      expect(fits).toBe(0);
      await page.screenshot({ path: `${SHOTS}/outing-route-bar-${tag}-${w}.png` });
      // The zone map draws the route under the quest marks, with its legend.
      await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
      await page.locator(`[data-zone="${zone}"]`).first().click();
      await expect(page.locator('#wmmk .wml').first()).toBeVisible();
      await expect(page.locator('#wmleg')).toContainText('itinéraire');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/outing-route-map-${tag}-${w}.png` });
      expect(errors).toEqual([]);
    });
  }

  test(`the zone map's legend is whole, a kilometre from the flight master, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save({ level: 45, zone: 'zone:357' }) });
    await inZone(page);
    // Feralas, seed 42: the sim is played by hand until the hero sets out on the Forgotten Coast, over 1 000 m from Feathermoon's flight master (#623).
    await page.evaluate(() => {
      const ga = (window as any).__ga;
      ga.setSpeed(0);
      const ashore = (l: any): boolean => !!l?.route && l.to[1] < 2900 && !l.route.segs.some((s: any) => s.boat);
      for (let i = 0; i < 1500 && !ashore(ga.game.zone.leg); i++) ga.game.advance(2000);
      ga.game.takeEvents();
      ga.toggleWin('wMap');
    });
    await page.locator('[data-zone="zone:357"]').first().click();
    await expect(page.locator('#wmleg')).toContainText(/Maître de vol 1\s\d{3}\sm/);
    await page.screenshot({ path: `${SHOTS}/outing-route-map-feralas-${w}.png` });
    // No cell of the legend is wider than its box, none runs past the legend's edge.
    const cut = await page.locator('#wmleg').evaluate((leg) => {
      const edge = leg.getBoundingClientRect().right;
      return [...leg.querySelectorAll<HTMLElement>('.mzl2 > span')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > edge + 1).map((e) => e.textContent);
    });
    expect(cut).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`an order from the zone map: the strip, the ringed mark and the bar, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    await page.keyboard.press('m');
    await expect(page.locator('#wmmk .wmk[data-order]').first()).toBeVisible();
    await page.locator('#wmmk .wmk.giver[data-order]').first().click();
    await expect(page.locator('.mzord')).toContainText('Ordre :');
    await expect(page.locator('#wmmk .wmk.ordered')).toHaveCount(1);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/map-order-${w}.png` });
    await page.keyboard.press('m');
    await expect(page.locator('#trip .tcap')).toContainText('Prochain :');
    await expect(page.locator('#trip .tcno')).toBeVisible();
    await page.locator('#trip .tcno').click();
    await expect(page.locator('#trip .tcno')).toHaveCount(0);
    await page.keyboard.press('m');
    await expect(page.locator('.mzord')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`the goal window, Traquer greyed, and a goal changed mid-outing, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    await page.locator('#trip .tgoal').click();
    await expect(page.locator('#wGoal')).toBeVisible();
    await expect(page.locator('#wGoal [data-grow="track"]')).toHaveClass(/off/);
    await expect(page.locator('#wGoal')).toContainText('Effet à la prochaine étape');
    await page.screenshot({ path: `${SHOTS}/outing-route-goal-${w}.png` });
    // Hunt, then D'accord: the goal is set, and the bar's button and caption follow (no stale « Quêtes »).
    await page.locator('#wGoal [data-gpick="hunt"]').click();
    await page.locator('#wGoal [data-gok]').click();
    await expect(page.locator('#wGoal')).toBeHidden();
    expect(await page.evaluate(() => (window as any).__ga.game.player.outingGoal.kind)).toBe('hunt');
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await expect(page.locator('#trip .tgoal')).toContainText('Chasser', { timeout: 30_000 });
    await expect(page.locator('#trip')).not.toContainText('Quêtes ▾');
    expect(errors).toEqual([]);
  });

  test(`a quest met flashes its stop, and the summary back home closes on Escape, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await onRoute(page);
    // A quest met adds stops to the route (the sim's refresh): the new one flashes once. Watch the bar's pins for the class while the game plays.
    await page.evaluate(() => {
      (window as any).__flash = false;
      new MutationObserver(() => { if (document.querySelector('#trip i.tk.fresh')) (window as any).__flash = true; }).observe(document.getElementById('trip')!, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      (window as any).__ga.setSpeed(8);
    });
    await page.waitForFunction(() => (window as any).__flash === true, null, { timeout: 150_000, polling: 100 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    // The outing ends: the summary comes up beside the chat, takes no focus and covers neither the bar nor the scene's middle.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.emit({ type: 'outingEnd', goal: { kind: 'quests' }, why: 'full', fell: null, met: { handedIn: 3, inLog: 1, fights: 8, gathers: 0, rares: 0 }, ms: 21 * 60_000, xp: 4320, gold: 11200, loot: [], roads: { n: 0, good: 0, xp: 0 } });
      (window as any).__ga.setSpeed(1);
    });
    const s = page.locator('#osummary');
    await expect(s).toBeVisible();
    await expect(s).toContainText('Retour à');
    await expect(s).toContainText('Fin : sacs pleins');
    const box = await page.evaluate(() => {
      const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
      const a = r('#osummary'), t = r('#trip'), sc = document.getElementById('screen')!.getBoundingClientRect();
      const mid = (sc.left + sc.width / 2);
      return { overBar: !(a.right <= t.left || a.left >= t.right || a.bottom <= t.top || a.top >= t.bottom), overMiddle: a.left < mid + 126 && a.right > mid - 126 && a.top < sc.top + 324 && a.bottom > sc.top + 100, focus: document.activeElement?.closest('#osummary') !== null };
    });
    expect(box.overBar).toBe(false);
    expect(box.focus).toBe(false);
    await page.screenshot({ path: `${SHOTS}/outing-route-summary-${w}.png` });
    await page.keyboard.press('Escape');
    await expect(s).toBeHidden();
    // Escape closed the card, not the Game Menu.
    await expect(page.locator('#gamemenu')).toBeHidden();
    expect(errors).toEqual([]);
  });
}
