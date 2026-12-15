import { test, expect, type Page } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The road scene on a swum stretch and on a lift's ride (issue #301). The sim's path stretches are forced onto the leg under way (a route of the sim's own shape, as
 * walk-views.spec.ts does): a mounted hero swims on foot in a band of water (the baked `swim` row), the buff row drops the mount while they do, and the scenery slows to the
 * swim's pace; on a `ride` stretch of a lift (a link of kind `lift` put in the zone's walk grid: the committed grids hold none) the client's landing (its deck on stilts and
 * its ramp, #323) and the elevator's car at its deck's level come up under the group, which walks the ramp onto the car (up) or off it (down) and rides it up or down, the
 * scenery standing still, a mounted rider staying on its mount. Looked at in `road-swim-<w>.png`, `road-lift-<phase>-<w>.png` (and `-zoom-`: `up-foot`, `up-ramp`,
 * `up-car`, `down-car`, `down-ramp`) and, for the three female tauren heroes (their sheets' cell was widened), `road-tauren-<class>-<state>.png`.
 * #421: the water's shores scroll through the frame at the road's pace: `road-shore-in-<w>.png` (the near shore coming in from the right, the hero still on land),
 * `road-shore-swim-<w>.png` (opaque water to the canvas's bottom row, no road or grass under the swimmer), `road-shore-out-<w>.png` (the far shore coming in), and the
 * descent's landing leaving to the left with the road: `road-lift-leaving-<w>.png`.
 */

/** The group's part of the screen, cropped for the screenshots to read the bodies (the 1152 wide layout's: the scene's middle). */
const ZOOM = { x: 440, y: 340, width: 260, height: 180 };
/** The lift's landing and car: the scene's lower two thirds, where the ramp, the deck and the car stand. */
const LANDING = { x: 150, y: 150, width: 850, height: 420 };

// Screenshots at twice the pixels, to read the bodies.
test.use({ deviceScaleFactor: 2 });

const CELL = 533.3333333 / 128;

/** The shore shots' crop: the scene's lower band, where the ground, the water and the bodies are (the canvas fills the screen's width). */
const bandOf = (w: number) => ({ x: 0, y: 150, width: w, height: 430 });
/** The ground's deep water (render/road-water.ts `SEA_DEEP`, #22587a). */
const SEA_DEEP = [0x22, 0x58, 0x7a];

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
      grid.links = grid.links.filter((l: { kind: string }) => l.kind !== 'lift');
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
    // (The forced routes of the test stand in for legs; an earlier route's span may be kept, so the spans are looked up by where they lie.)
    // The near shore comes in from the right, the hero still on land (the spans are in road px, ahead of the road's x).
    await onRoute(page, 'water', -2500, false, 1.6);
    await settle(page, 250);
    const near = await page.evaluate(() => { const v = (window as any).__ga.view.walk; const sp = v.water.at(-1); return { a: sp?.a, x: v.x, swim: v.swim }; });
    expect(near.a).toBeGreaterThan(near.x);
    expect(near.swim).toBe(0);
    await page.screenshot({ path: `${SHOTS}/road-shore-in-${w}.png`, clip: bandOf(w) });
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
    // The ground is water: the canvas's bottom row, at the hero's x, is the deep sea under the wading tint, no road or grass.
    // (The party's home is the stage's right of centre; the water covers the whole view 80 yards in, so the canvas's middle stands for it.)
    const px = await page.evaluate(() => {
      const c = document.getElementById('sc') as HTMLCanvasElement;
      const d = c.getContext('2d')!.getImageData(Math.floor(c.width / 2), c.height - 1, 1, 1).data;
      return [d[0], d[1], d[2]];
    });
    for (let i = 0; i < 3; i++) expect(Math.abs(px[i] - SEA_DEEP[i])).toBeLessThanOrEqual(20);
    // (The translucent wading surface is drawn over the ground, so the sea's deep colour reads a few levels lighter; a road or grass would not be blue.)
    expect(px[2]).toBeGreaterThan(px[1]);
    expect(px[1]).toBeGreaterThan(px[0]);
    await page.screenshot({ path: `${SHOTS}/road-shore-swim-${w}.png`, clip: bandOf(w) });
    // The far shore comes in: 320 yards of water, 80 walked, the span's far edge is inside the frame (the view's width is the canvas's).
    await onRoute(page, 'water', (300 / 4.72) * 1000, false, 1.6);
    await settle(page, 250);
    const far = await page.evaluate(() => { const v = (window as any).__ga.view.walk; return { b: v.water.at(-1)?.b, x: v.x, W: (document.getElementById('sc') as HTMLCanvasElement).width }; });
    expect(far.b).toBeGreaterThan(far.x);
    expect(far.b).toBeLessThan(far.x + far.W);
    await page.screenshot({ path: `${SHOTS}/road-shore-out-${w}.png`, clip: bandOf(w) });
    // A hero loaded mid-swim (a jump of the view) is in full water at once, the shore already behind them.
    await onRoute(page, 'water', 20000, false, 1.6);
    await page.evaluate(() => { (window as any).__ga.view.walk.at = -1; });
    await settle(page, 100);
    const loaded = await page.evaluate(() => { const v = (window as any).__ga.view.walk; const sp = v.water.find((s: { a: number; b: number }) => s.a < v.x && s.b > v.x); return { swim: v.swim, a: sp?.a, b: sp?.b, x: v.x }; });
    expect(loaded.swim).toBe(1);
    expect(loaded.a).toBeLessThan(loaded.x);
    expect(loaded.b).toBeGreaterThan(loaded.x);
    expect(errors).toEqual([]);
  });
}

for (const w of [1152, 1512]) {
  test(`the group walks up the lift's ramp, rides the car up and down, and walks down it, the scenery standing, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Passager', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await toWalk(page);
    await page.evaluate(() => { (window as any).__ga.game.player.mount = 1; (window as any).__ga.game.touch('hud'); });
    const lift = () => page.evaluate(() => ({ ...(window as any).__ga.view.walk.lift, v: (window as any).__ga.view.walk.v, swim: (window as any).__ga.view.walk.swim }));
    const shot = async (name: string): Promise<void> => {
      await page.screenshot({ path: `${SHOTS}/road-lift-${name}-${w}.png` });
      await page.screenshot({ path: `${SHOTS}/road-lift-${name}-zoom-${w}.png`, clip: LANDING });
    };
    const mountOn = () => expect(page.locator('#buffs .bf[data-mount]')).toHaveCount(1);
    await page.mouse.move(2, 2);
    // Up, from the lowest stop: the landing comes up the road to the group, its ramp then at the group's feet and the car on its deck.
    await onRoute(page, 'lift', -5200, true, 1.6);
    await settle(page, 250);
    const lead = await lift();
    expect(lead.ride).toBe(false);
    expect(lead.ahead).toBeGreaterThan(20);
    expect(lead.k).toBe(1);
    expect(lead.v).toBeGreaterThan(0);
    await shot('up-lead');
    await onRoute(page, 'lift', 0, true, 1.6);
    await settle(page, 400);
    const foot = await lift();
    expect(foot.ride).toBe(true);
    expect(foot.down).toBe(false);
    expect(foot.on).toBe(true);
    expect(foot.walk).toBeLessThan(0.3);
    expect(foot.swim).toBe(0);
    await mountOn();
    await shot('up-foot');
    // Half way up the ramp: the group is on its slope, walking, the car on the deck.
    await onRoute(page, 'lift', 1100, true, 1.6);
    await settle(page, 350);
    const ramp = await lift();
    expect(ramp.moving).toBe(true);
    expect(ramp.walk).toBeGreaterThan(0.3);
    expect(ramp.walk).toBeLessThan(0.9);
    // The walk of the ramp is the road going by.
    expect(ramp.v).toBeGreaterThan(0.01);
    await expect(page.locator('#trip .tcm')).toContainText('dans l’ascenseur');
    await shot('up-ramp');
    // On the car: the walk is done, the car stands level with the landing's deck, the group on its floor.
    await onRoute(page, 'lift', 2800, true, 1.6);
    await settle(page, 300);
    const car = await lift();
    expect(car.moving).toBe(false);
    expect(car.walk).toBe(1);
    expect(car.v).toBeLessThan(1e-3);
    expect(car.dy).toBeLessThan(0);
    expect(car.dy).toBeGreaterThan(-40);
    await shot('up-car');
    // Down: the car comes onto the landing with the group, turned about, the ramp leading the way the road goes.
    await onRoute(page, 'lift', 3300, false, 1.6);
    await settle(page, 300);
    const lowered = await lift();
    expect(lowered.down).toBe(true);
    expect(lowered.on).toBe(true);
    expect(lowered.moving).toBe(false);
    expect(lowered.dy).toBeLessThan(0);
    expect(lowered.k).toBeGreaterThan(0.3);
    await shot('down-car');
    await onRoute(page, 'lift', 7200, false, 1.6);
    await settle(page, 400);
    const down = await lift();
    expect(down.moving).toBe(true);
    expect(down.dy).toBe(0);
    expect(down.walk).toBeGreaterThan(0.1);
    expect(down.v).toBeGreaterThan(0.01);
    await mountOn();
    await shot('down-ramp');
    // A second on, the landing has moved left with the road, still drawn (not faded in place).
    const x0 = await page.evaluate(() => (window as any).__ga.view.walk.x - (window as any).__ga.view.walk.lift.x0);
    await settle(page, 1000);
    const leaving = await page.evaluate(() => ({ k: (window as any).__ga.view.walk.lift.k, d: (window as any).__ga.view.walk.x - (window as any).__ga.view.walk.lift.x0 }));
    expect(leaving.k).toBe(1);
    expect(leaving.d).toBeGreaterThan(x0);
    expect(leaving.d).toBeGreaterThan(0);
    await page.screenshot({ path: `${SHOTS}/road-lift-leaving-${w}.png`, clip: bandOf(w) });
    // Off the lift: the group is on the road's ground again; the landing, after a descent, scrolls away with the road (#421) rather than fading, so it still stands here.
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.t = ((240 / 7) * 1000) / 1.6 + 8000 + 1500; g.touch('tracker'); });
    await settle(page, 1500);
    const off = await lift();
    expect(off.ride).toBe(false);
    expect(off.on).toBe(false);
    // Walked on until the road has gone a scene and a landing past the ride's start: the landing is gone.
    await page.evaluate(() => { const g = (window as any).__ga.game; g.zone.t = ((240 / 7) * 1000) / 1.6 + 8000 + 30000; g.touch('tracker'); });
    // The sim is frozen by `settle`: run it so the road is walked past the landing's reach.
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await expect.poll(async () => (await lift()).k, { timeout: 20000 }).toBe(0);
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
