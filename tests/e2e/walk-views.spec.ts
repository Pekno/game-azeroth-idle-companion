import { test, expect } from '@playwright/test';
import { CONFIG } from '../../src/sim/config.ts';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The views of the real walks (issue #285): while the group walks, the outing bar and the tracker say what the walk is and how far, the minimap's picture
 * scrolls under the arrow with the zone's marks, and the world map shows the hero, its destination and the quests where they happen, with a legend and
 * a tooltip on each mark. A level-12 human warrior in Westfall at ×8, seeded; at 1152 and 1512 wide.
 * The paths (issue #286): the minimap's and the map's dotted line follows the route's points; on a route forced through a swim and a lift (the real ones are
 * wherever the zone's water is), the bar, the tracker and the map's legend say « à la nage » and « dans l'ascenseur », the map draws the water stretch in its
 * own stroke, and a mounted hero is on foot in the water.
 */

for (const w of [1152, 1512]) {
  test(`the walk in the outing bar, the tracker, the minimap and the world map at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Marcheur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    // A long walk, a third of the way.
    await page.waitForFunction(() => {
      const g = (window as any).__ga.game;
      const l = g.zone.leg;
      return g.zone.phase === 'wait' && l && !l.done && !l.flat && l.yd > 120 && g.zone.t / ((l.yd / 7) * 1000) > 0.3;
    }, null, { timeout: 180_000, polling: 50 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(400);
    // The bar's caption, in words, metres and seconds.
    await expect(page.locator('#trip .tcm')).toHaveText(/En route .* · \d[\d\s]*\sm · \d+ s/);
    // The tracker's line.
    await expect(page.locator('#tracker .tkwalk')).toHaveText(/En route .* · \d[\d\s]*\sm/);
    // The world map on the hero's zone: marks, arrow, legend, tooltip.
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.locator('[data-zone="zone:40"]').first().click();
    await expect(page.locator('#wmmk .wmk[data-mk]').first()).toBeVisible();
    await expect(page.locator('#wmmk .wmhero')).toBeVisible();
    await expect(page.locator('#wmleg')).toContainText(/Auberge \d/);
    await expect(page.locator('#wmleg')).toContainText('En route');
    // The path ahead is drawn along the route's points (the land stroke has at least one stretch), and the walked part is not.
    const d = await page.locator('#wmmk .wml.land').getAttribute('d');
    expect(d).toMatch(/^M[\d. ]+L/);
    // The path ahead starts at the arrow (what is walked is not drawn).
    const [mx, my] = d!.slice(1).split('L')[0].split(' ').map(Number);
    const at = await page.locator('#wmmk .wmhero').evaluate((el) => [parseFloat((el as HTMLElement).style.left), parseFloat((el as HTMLElement).style.top)]);
    expect(Math.hypot(mx - at[0], my - at[1])).toBeLessThan(2);
    // (The layer rebuilds its marks when their list changes: a hover that lands on a mark being replaced is made again.)
    await expect(async () => {
      await page.mouse.move(5, 5);
      await page.locator('#wmmk .wmk[data-mk]').first().hover({ force: true });
      await expect(page.locator('#tip')).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15_000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/walk-views-map-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    // The minimap scrolls as the hero walks: its picture is not the same a few steps on.
    const snap = () => page.evaluate(() => (document.getElementById('mm') as HTMLCanvasElement).toDataURL());
    const before = await snap();
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForTimeout(1500);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(300);
    expect(await snap()).not.toBe(before);
    await page.screenshot({ path: `${SHOTS}/walk-views-${w}.png` });
    expect(errors).toEqual([]);
  });
}

// The docks on the zoomed zone map (issues #416, #460): Auberdine's boats for an Alliance hero in Darkshore, Orgrimmar's zeppelins for a Horde one in Durotar,
// each mark the transport's own sheet cut to 16 px, its tooltip one line a crossing, and the legend's row for the nearest dock.
// Looked at in `walk-views-docks-<zone>-<w>.png`.
for (const w of [1152, 1512])
  for (const [zone, race, word] of [['zone:148', 'humain', 'Bateau'], ['zone:14', 'orc', 'Zeppelin']] as const)
    test(`the docks on the ${zone} map at ${w} wide`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: w, height: 648 });
      await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Marin', race, gender: 'm', cls: 'Guerrier', level: 20, zone, spells: null }) });
      await inZone(page);
      await page.evaluate(() => (window as any).__ga.setSpeed(0));
      await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
      await page.locator(`[data-zone="${zone}"]`).first().click();
      const dock = page.locator('#wmmk .wmk.dock').first();
      await expect(dock).toBeVisible();
      // The icon is a picture, square, at the mark's 16 px.
      const box = await dock.locator('img').boundingBox();
      expect(box && Math.round(box.width) === Math.round(box.height)).toBe(true);
      await expect(page.locator('#wmleg')).toContainText(`${word} vers `);
      // The picture may hold a dock of the other kind (Durotar's takes in Ratchet's boats): hover each until one is of this kind.
      await expect(async () => {
        const n = await page.locator('#wmmk .wmk.dock').count();
        for (let i = 0; i < n; i++) {
          await page.mouse.move(5, 5);
          await page.locator('#wmmk .wmk.dock').nth(i).hover({ force: true });
          await expect(page.locator('#tip')).toBeVisible({ timeout: 1500 });
          if ((await page.locator('#tip').textContent())?.includes(`${word} vers `)) return;
        }
        throw new Error(`no dock mark says « ${word} vers »`);
      }).toPass({ timeout: 15_000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/walk-views-docks-${zone.replace(':', '')}-${w}.png` });
      expect(errors).toEqual([]);
    });

// The quest marks on the minimap (issue #309): the « ? » of a ready quest at its ender and the « ! » of a giver, over the arrow with their halo, and the ones
// beyond the round map held on its rim. Looked at in `walk-views-quests-<w>.png` (the hero moved a long way off its hub so both are on the rim).
for (const w of [1152, 1512]) {
  test(`the quest marks on the minimap at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Marcheur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => (window as any).__ga.game.zone.log.length > 0, null, { timeout: 120_000, polling: 100 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    const snap = () => page.evaluate(() => (document.getElementById('mm') as HTMLCanvasElement).toDataURL());
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.log.forEach((t: any) => { t.done = true; }); g.touch('tracker'); });
    await page.waitForTimeout(1200);
    await page.locator('#mm').screenshot({ path: `${SHOTS}/walk-views-quests-${w}.png` });
    const near = await snap();
    // Far from its hub the marks are held on the rim: the picture is another one.
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.leg = null; g.zone.at = [g.zone.at[0] - 330, g.zone.at[1] + 100]; g.touch('tracker'); });
    await page.waitForTimeout(1200);
    expect(await snap()).not.toBe(near);
    await page.locator('#mm').screenshot({ path: `${SHOTS}/walk-views-quests-rim-${w}.png` });
    expect(errors).toEqual([]);
  });
}

// The grey « ? » (issue #314): a quest held and not finished wears it at its ender on the minimap and the world map, with « Quête en cours » on its tooltip
// and « n en cours » in the legend. Looked at in `walk-views-incomplete-<w>.png` (minimap) and `walk-views-incomplete-map-<w>.png` (world map).
for (const w of [1152, 1512]) {
  test(`the grey « ? » of a quest in progress at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Marcheur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => {
      const g = (window as any).__ga.game;
      return g.zone.log.some((t: any) => !t.done && t.zone === g.player.zone && t.plan.goals.some((x: any) => x.kind === 'kill' || x.kind === 'loot'));
    }, null, { timeout: 120_000, polling: 100 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(1200);
    await page.locator('#mm').screenshot({ path: `${SHOTS}/walk-views-incomplete-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.locator('[data-zone="zone:40"]').first().click();
    await expect(page.locator('#wmmk .wmk.incomplete').first()).toBeVisible();
    await expect(page.locator('#wmleg')).toContainText(/\d+ en cours/);
    await expect(async () => {
      await page.mouse.move(5, 5);
      // (The tooltip is asked of the mark itself: a grey « ? » may stand under the inn's icon at a hub, and a hover would reach the top one.)
      await page.locator('#wmmk .wmk.incomplete').first().dispatchEvent('pointerover', { bubbles: true });
      await expect(page.locator('#tip')).toContainText('Quête en cours', { timeout: 1500 });
    }).toPass({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/walk-views-incomplete-map-${w}.png` });
    expect(errors).toEqual([]);
  });
}

for (const w of [1152, 1512]) {
  test(`a walk through the water and up a lift is told by the bar, the tracker and the maps at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Nageur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => {
      const g = (window as any).__ga.game;
      const l = g.zone.leg;
      return g.zone.phase === 'wait' && l && !l.done && !l.flat && l.yd > 60;
    }, null, { timeout: 180_000, polling: 50 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    // The leg under way is replaced by a route of the same ends with a swum stretch and a lift in the middle (the sim's own `Route`: points in world yards, west is +y).
    await page.evaluate(() => {
      const ga = (window as any).__ga;
      const g = ga.game;
      const z = g.zone;
      g.player.mount = 1;
      const a = z.at as [number, number];
      const P = (dy: number): [number, number] => [a[0], a[1] + dy];
      const pts = [P(0), P(240), P(560), P(720), P(960)];
      z.leg = {
        kind: 'objective', from: pts[0], to: pts[4], yd: 800, step: z.outing, then: undefined,
        route: { pts, segs: [{ kind: 'land', yd: 240, ms: 0 }, { kind: 'water', yd: 320, ms: 0 }, { kind: 'ride', yd: 160, ms: 8000 }, { kind: 'land', yd: 240, ms: 0 }], yd: 800, landYd: 480, waterYd: 320, rideMs: 8000 },
      };
      z.phase = 'wait';
      // 240 yards of land at the mount's pace, then 80 yards into the swim.
      z.t = ((240 / 7) * 1000) / 1.6 + (80 / 4.72) * 1000;
      g.touch('tracker');
    });
    await page.waitForTimeout(500);
    await expect(page.locator('#trip .tcm')).toContainText('à la nage');
    await expect(page.locator('#tracker .tkwalk')).toContainText('à la nage');
    await page.screenshot({ path: `${SHOTS}/walk-swim-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.locator('[data-zone="zone:40"]').first().click();
    await expect(page.locator('#wmmk .wmhero')).toBeVisible();
    await expect(page.locator('#wmleg')).toContainText('à la nage');
    await expect(page.locator('#wmleg')).toContainText('ascenseur');
    expect(await page.locator('#wmmk .wml.water').getAttribute('d')).toMatch(/^M/);
    expect(await page.locator('#wmmk .wml.ride').getAttribute('d')).toMatch(/^M/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/walk-swim-map-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    // Into the lift: the bar says so.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.zone.t = ((240 / 7) * 1000) / 1.6 + (320 / 4.72) * 1000 + 3000;
      g.touch('tracker');
    });
    await page.waitForTimeout(400);
    await expect(page.locator('#trip .tcm')).toContainText('dans l’ascenseur');
    expect(errors).toEqual([]);
  });
}

// A trip to a zone never visited (issue #417): Desolace → Mulgore is one walk route; the minimap's picture scrolls along its walk leg.
for (const w of [1152, 1512]) {
  test(`the minimap follows the walk of a trip to an unvisited zone at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Voyageur', race: 'orc', gender: 'm', cls: 'Voleur', level: 30, zone: 'zone:405', spells: null }) });
    await inZone(page);
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.player.gold = 1_000_000;
      g.player.taxi = ['taxi:38'];
      g.dispatch({ type: 'travel', zoneId: 'zone:215' });
    });
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => {
      const ga = (window as any).__ga;
      if (ga.game.zone.phase !== 'travel' || !ga.game.zone.travel?.route) return false;
      ga.setSpeed(0);
      return true;
    }, null, { timeout: 120_000, polling: 50 });
    const walk = await page.evaluate(() => {
      const legs = (window as any).__ga.game.zone.travel.route.legs as Array<{ kind: string; ms: number }>;
      const i = legs.findIndex((l) => l.kind === 'walk');
      return { kinds: legs.map((l) => l.kind), at: legs.slice(0, i).reduce((a, l) => a + l.ms, 0), ms: legs[i].ms };
    });
    expect(walk.kinds).not.toContain('fly');
    const snap = () => page.evaluate(() => (document.getElementById('mm') as HTMLCanvasElement).toDataURL());
    const at = async (f: number) => {
      await page.evaluate((t) => ((window as any).__ga.game.zone.t = t), CONFIG.zone.inn.hearthMs + CONFIG.zone.flight.townMs + walk.at + walk.ms * f);
      await page.waitForTimeout(300);
      return snap();
    };
    const a = await at(0.2);
    await page.screenshot({ path: `${SHOTS}/walk-views-trip-a-${w}.png` });
    const b = await at(0.6);
    await page.screenshot({ path: `${SHOTS}/walk-views-trip-b-${w}.png` });
    expect(b).not.toBe(a);
    expect(errors).toEqual([]);
  });
}

for (const w of [1152, 1512]) {
  test(`the minimap and M open the map on the hero's zone at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Marcheur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    const zoomed = () => page.evaluate(() => (window as any).__ga.UI.mapZoom);
    const name = await page.evaluate(() => (window as any).__ga.game.zoneDef().name);
    await page.locator('#mm').click();
    await expect(page.locator('#wMap')).toBeVisible();
    expect(await zoomed()).toBe(true);
    await expect(page.locator('#wMap .wmzbar')).toContainText(name);
    await expect(page.locator('[data-mapzoom="out"]')).toBeVisible();
    await expect(page.locator('#wMap .mz.on[data-zone="zone:40"]')).toHaveCount(1);
    await expect(page.locator('#wmmk .wmhero')).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/walk-views-map-zone-${w}.png` });
    await page.locator('#wmapc').click({ button: 'right' });
    expect(await zoomed()).toBe(false);
    await expect(page.locator('#wmcap')).toBeVisible();
    await expect(page.locator('#wMap .mz.on[data-zone="zone:40"]')).toHaveCount(1);
    // (The open window covers the minimap: the second click is the event itself.)
    await page.locator('#mm').dispatchEvent('click');
    await expect(page.locator('#wMap')).toBeHidden();
    await page.keyboard.press('m');
    await expect(page.locator('#wMap')).toBeVisible();
    expect(await zoomed()).toBe(true);
    await expect(page.locator('#wMap .mz.on[data-zone="zone:40"]')).toHaveCount(1);
    await page.keyboard.press('m');
    await expect(page.locator('#wMap')).toBeHidden();
    await page.locator('#micro .mbtn[data-w="wMap"]').click();
    await expect(page.locator('#wMap')).toBeVisible();
    expect(await zoomed()).toBe(true);
    await page.locator('#micro .mbtn[data-w="wMap"]').click();
    await expect(page.locator('#wMap')).toBeHidden();
    expect(errors).toEqual([]);
  });
}

// The zone change's walk to a flight master the hero has not discovered (issue #415): the path is drawn on the minimap and the zoomed map, ending on the gray taxi icon.
for (const w of [1152, 1512]) {
  test(`the walk to an undiscovered flight master is drawn on both maps at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Voyageur', race: 'humain', gender: 'm', cls: 'Voleur', level: 12, zone: 'zone:12', spells: null }) });
    await inZone(page);
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.player.taxi = [];
      g.player.gold = 100_000;
      g.dispatch({ type: 'travel', zoneId: 'zone:40' });
    });
    await page.evaluate(() => (window as any).__ga.setSpeed(4));
    // Until the walk to the master is under way: the map (opened again, in the page, if the trip shut it) holds the gray taxi icon at the end of the path.
    await page.waitForFunction(() => {
      const ga = (window as any).__ga;
      if (!document.querySelector('#wmmk .wmhero')?.getBoundingClientRect().width) {
        ga.toggleWin('wMap');
        (document.querySelector('[data-zone="zone:12"]') as HTMLElement | null)?.click();
      }
      return document.querySelector('#wmmk .wmdest:not([hidden])')?.getAttribute('data-ic') === 'taxiUnknown';
    }, null, { timeout: 120_000, polling: 30 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(400);
    await expect(page.locator('#wmleg')).toContainText('En route vers le maître de vol');
    await expect(page.locator('#wmmk .wmdest')).toBeVisible();
    await expect(page.locator('#wmmk .wmdest')).toHaveAttribute('data-ic', 'taxiUnknown');
    expect(await page.locator('#wmmk .wml.land').getAttribute('d')).toMatch(/^M[\d. ]+L/);
    await page.screenshot({ path: `${SHOTS}/walk-flightmaster-map-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/walk-flightmaster-${w}.png` });
    expect(errors).toEqual([]);
  });
}
