import { test, expect, type Page } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The road scene on a swum stretch and on a lift's ride (issue #301). The sim's path stretches are forced onto the leg under way (a route of the sim's own shape, as
 * walk-views.spec.ts does): a mounted hero swims on foot in a band of water (the baked `swim` row), the buff row drops the mount while they do, and the scenery slows to the
 * swim's pace; on a `ride` stretch of a lift (a link of kind `lift` put in the zone's walk grid: the committed grids hold none) the elevator's car stands under the group
 * and slides down or up for the ride, the scenery standing still, a mounted rider staying on its mount. Looked at in `road-swim-<w>.png`, `road-lift-down-<w>.png`,
 * `road-lift-up-<w>.png` and, for the three female tauren heroes (their sheets' cell was widened), `road-tauren-<class>-<state>.png`.
 */

/** The group's part of the screen, cropped for the screenshots to read the bodies (the 1152 wide layout's: the scene's middle). */
const ZOOM = { x: 440, y: 340, width: 260, height: 180 };

// Screenshots at twice the pixels, to read the bodies.
test.use({ deviceScaleFactor: 2 });

const CELL = 533.3333333 / 128;

/** Puts the hero on a route that runs 240 yards of land, then `mid`, then 240 yards of land; `into` ms into the middle stretch. `up`: the lift's ride goes up (else down). */
async function onRoute(page: Page, mid: 'water' | 'lift', into: number, up = false, k = 1): Promise<void> {
  await page.evaluate(([mid, into, up, CELL, k]) => {
    const ga = (window as any).__ga;
    const g = ga.game;
    const z = g.zone;
    const a = z.at as [number, number];
    const P = (dy: number): [number, number] => [a[0], a[1] + dy];
    const water = mid === 'water';
    const pts = [P(0), P(240), P(water ? 560 : 260), P(water ? 800 : 500)];
    const segs = [
      { kind: 'land', yd: 240, ms: 0 },
      water ? { kind: 'water', yd: 320, ms: 0 } : { kind: 'ride', yd: 20, ms: 8000 },
      { kind: 'land', yd: water ? 240 : 240, ms: 0 },
    ];
    if (!water) {
      // A lift of the dump stores its top platform first: the ride from `a` to `b` goes down.
      const grid = g.content.walkGrids[g.player.zone];
      const cell = (p: [number, number]) => Math.floor((grid.x0 - p[0]) / CELL) * grid.cols + Math.floor((grid.y0 - p[1]) / CELL);
      const [top, bottom] = up ? [cell(pts[2]), cell(pts[1])] : [cell(pts[1]), cell(pts[2])];
      grid.links.push({ a: top, b: bottom, ms: 8000, kind: 'lift' });
    }
    const landYd = 480;
    z.leg = {
      kind: 'objective', from: pts[0], to: pts[3], yd: landYd + (water ? 320 : 0), step: z.outing, then: undefined,
      route: { pts, segs, yd: landYd + (water ? 320 : 0), landYd, waterYd: water ? 320 : 0, rideMs: water ? 0 : 8000 },
    };
    z.phase = 'wait';
    z.t = ((240 / 7) * 1000) / k + into;
    g.touch('tracker');
  }, [mid, into, up, CELL, k] as const);
}

/** Lets a little game time pass (the view eases into the water or the car over a few hundred ms of it), then freezes. */
async function settle(page: Page, ms = 700): Promise<void> {
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.waitForTimeout(ms);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(150);
}

async function toWalk(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await page.waitForFunction(() => {
    const g = (window as any).__ga.game;
    const l = g.zone.leg;
    return g.zone.phase === 'wait' && l && !l.done && !l.flat && l.yd > 60;
  }, null, { timeout: 180_000, polling: 50 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

for (const w of [1152, 1512]) {
  test(`a mounted hero swims on foot in a band of water, the buff row and the scenery agree, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Nageur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await toWalk(page);
    await page.evaluate(() => { (window as any).__ga.game.player.mount = 1; (window as any).__ga.game.touch('hud'); });
    // On land, mounted: the buff is there, the scenery runs at the mount's pace, no water.
    await onRoute(page, 'water', -2000, false, 1.6);
    await page.waitForTimeout(100);
    await page.evaluate(() => (window as any).__ga.setSpeed(2));
    await page.waitForTimeout(250);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    const land = await page.evaluate(() => ({ swim: (window as any).__ga.view.walk.swim, v: (window as any).__ga.view.walk.v }));
    expect(land.swim).toBe(0);
    await expect(page.locator('#buffs .bf[data-mount]')).toHaveCount(1);
    // 80 yards into the swim: on foot, in the water.
    await onRoute(page, 'water', (80 / 4.72) * 1000, false, 1.6);
    await settle(page);
    const swum = await page.evaluate(() => ({ swim: (window as any).__ga.view.walk.swim, v: (window as any).__ga.view.walk.v }));
    expect(swum.swim).toBe(1);
    // The scenery's pace is the swim's (4.72 yards a second over the run's 7), slower than the mount's.
    expect(swum.v).toBeGreaterThan(0);
    expect(swum.v / land.v).toBeLessThan(0.5);
    await expect(page.locator('#buffs .bf[data-mount]')).toHaveCount(0);
    await expect(page.locator('#trip .tcm')).toContainText('à la nage');
    await page.screenshot({ path: `${SHOTS}/road-swim-${w}.png` });
    await page.screenshot({ path: `${SHOTS}/road-swim-zoom-${w}.png`, clip: ZOOM });
    expect(errors).toEqual([]);
  });
}

for (const w of [1152, 1512]) {
  test(`the group rides a lift's car down and up, the scenery standing, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Passager', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await toWalk(page);
    await page.evaluate(() => { (window as any).__ga.game.player.mount = 1; (window as any).__ga.game.touch('hud'); });
    // Down: half the ride, the car under the group, lower than the ground, the road standing, the mount still on the row.
    await onRoute(page, 'lift', 2000, false, 1.6);
    await settle(page, 900);
    const down = await page.evaluate(() => ({ ...(window as any).__ga.view.walk.lift, v: (window as any).__ga.view.walk.v, swim: (window as any).__ga.view.walk.swim }));
    expect(down.k).toBe(1);
    expect(down.down).toBe(true);
    expect(down.dy).toBeLessThan(-12);
    expect(down.v).toBeLessThan(1e-3);
    expect(down.swim).toBe(0);
    await expect(page.locator('#buffs .bf[data-mount]')).toHaveCount(1);
    await expect(page.locator('#trip .tcm')).toContainText('dans l’ascenseur');
    await page.screenshot({ path: `${SHOTS}/road-lift-down-${w}.png` });
    await page.screenshot({ path: `${SHOTS}/road-lift-down-zoom-${w}.png`, clip: ZOOM });
    // Up: the same lift the other way round slides the other way.
    await page.evaluate(() => { const g = (window as any).__ga.game; const grid = g.content.walkGrids[g.player.zone]; grid.links.pop(); });
    await onRoute(page, 'lift', 2000, true, 1.6);
    await settle(page, 900);
    const up = await page.evaluate(() => ({ ...(window as any).__ga.view.walk.lift }));
    expect(up.k).toBe(1);
    expect(up.down).toBe(false);
    expect(up.dy).toBeLessThan(-1);
    expect(up.dy).toBeGreaterThan(-8);
    await page.screenshot({ path: `${SHOTS}/road-lift-up-${w}.png` });
    await page.screenshot({ path: `${SHOTS}/road-lift-up-zoom-${w}.png`, clip: ZOOM });
    // Off the lift: the car goes, the group is on the ground again.
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.t = ((240 / 7) * 1000) / 1.6 + 8000 + 1500; g.touch('tracker'); });
    await settle(page, 1500);
    const off = await page.evaluate(() => ({ ...(window as any).__ga.view.walk.lift }));
    expect(off.k).toBe(0);
    expect(off.dy).toBe(0);
    expect(errors).toEqual([]);
  });
}

// The three female tauren heroes' sheets got a larger cell for the swim row (#301): they still stand, run, fight and swim at the right place and size.
for (const cls of ['Chaman', 'Chasseur', 'Guerrier']) {
  test(`the female tauren ${cls} runs, fights and swims in place`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1152, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Taurene', race: 'tauren', gender: 'f', cls, level: 12, zone: 'zone:215', spells: null }) });
    await inZone(page);
    await toWalk(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(1));
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${SHOTS}/road-tauren-${cls}-run.png`, clip: ZOOM });
    await onRoute(page, 'water', 4000);
    await settle(page);
    expect(await page.evaluate(() => (window as any).__ga.view.walk.swim)).toBe(1);
    await page.screenshot({ path: `${SHOTS}/road-tauren-${cls}-swim.png`, clip: ZOOM });
    // A fight: the first one that comes.
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.leg = null; g.zone.phase = 'wait'; g.zone.t = 0; });
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => (window as any).__ga.game.zone.phase === 'fight', null, { timeout: 120_000, polling: 50 });
    await page.waitForTimeout(250);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${SHOTS}/road-tauren-${cls}-fight.png`, clip: { x: 0, y: 280, width: 1152, height: 260 } });
    expect(errors).toEqual([]);
  });
}

// Every race reads as a swimmer: the head and the back over the surface line, the rest seen through the water (the placement is the body's own pixels', not the cell's).
for (const [race, zone] of [['gnome', 'zone:1'], ['nain', 'zone:1'], ['orc', 'zone:14'], ['elfe-de-la-nuit', 'zone:141'], ['tauren', 'zone:215']] as const) {
  test(`a ${race} swims with the head and the back over the water`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1152, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Nageuse', race, gender: 'm', cls: 'Guerrier', level: 12, zone, spells: null }) });
    await inZone(page);
    await toWalk(page);
    await onRoute(page, 'water', 4000);
    await settle(page);
    expect(await page.evaluate(() => (window as any).__ga.view.walk.swim)).toBe(1);
    await page.screenshot({ path: `${SHOTS}/road-swim-race-${race}.png`, clip: ZOOM });
    expect(errors).toEqual([]);
  });
}
