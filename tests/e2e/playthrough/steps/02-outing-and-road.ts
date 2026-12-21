import { expect } from '@playwright/test';
import { SHOTS, type Ctx, need } from '../fixture.ts';
import { CONFIG } from '../../../../src/sim/config.ts';

export async function outingAndRoad(ctx: Ctx): Promise<void> {
  const { page, chat } = need(ctx, 'chat');
  // The troll starts in Durotar, the orcs' and trolls' start zone of the world.
  expect(await page.evaluate(() => (window as any).__ga.game.player.zone)).toBe('zone:14');
  await expect(page.locator('#loc')).toHaveText('Durotar');
  await expect(page.locator('#uname')).toHaveText('Zéphyrin');
  // (The hero is a saved one here: the welcome of a hero just made is checked by the creation story.)
  await expect(chat).toContainText('Zéphyrin, mage');
  await expect(chat).toContainText('en quête : Durotar.');
  // The outing bar is the route's road: a pin per stop (a giver, an objective, what the walk meets), a tick per fight met on the way, the map arrow.
  const trip = page.locator('#trip');
  await expect(trip).toBeVisible();
  await expect(trip.locator('.tn')).toHaveText(/^\d+\/\d+$/);
  // Only the next stops are known (CONFIG.zone.route.ahead, and the one the group walks to): the rest of the route is fog. The first route is the walk to the valley's giver, and
  // what it meets (the world's real chests and strangers) is the seed's: three stops at most, none beyond the horizon. Two strangers are planted past the giver while the game is
  // frozen, so that the fog has stops to cover, and taken off again before the walk goes on.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(0);
    const z = ga.game.zone;
    const end = z.track[z.track.length - 1];
    for (const k of [1, 2]) z.track.push({ kind: 'adventurer', at: [end.at[0] + 40 * k, end.at[1]] });
  });
  await expect(trip.locator('.tk').first()).toBeVisible();
  await expect(trip.locator('.td.fog')).not.toHaveCount(0);
  expect(await trip.locator('.tk').count()).toBeLessThanOrEqual(CONFIG.zone.route.ahead + 1);
  // A fog canvas lies over them (render/road-fog.ts): some of its pixels are drawn.
  await expect.poll(() => trip.locator('canvas.tfog').evaluate((c) => {
    const x = (c as HTMLCanvasElement).getContext('2d')!;
    const d = x.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data;
    let a = 0;
    for (let i = 3; i < d.length; i += 4) a += d[i];
    return a;
  })).toBeGreaterThan(0);
  // The canvas lets the pointer through: a fogged step still has its tooltip.
  await trip.locator('.td.fog').first().hover({ force: true });
  await expect(page.locator('#tip')).toContainText('Encore inconnue');
  await page.mouse.move(5, 5);
  await page.evaluate(() => { const ga = (window as any).__ga; ga.game.zone.track.splice(-2, 2); ga.setSpeed(1); });
  await expect(trip.locator('.tok .tarrow')).toHaveAttribute('src', /^data:image\/png/);
  // Over the XP bar's right half, its right end on the XP bar's.
  const [tb, xb] = await Promise.all([trip.boundingBox(), page.locator('#xpbar').boundingBox()]);
  expect(Math.abs(tb!.x + tb!.width - (xb!.x + xb!.width))).toBeLessThan(2);
  expect(tb!.y + tb!.height).toBeLessThanOrEqual(xb!.y);
  expect(tb!.width).toBeGreaterThan(xb!.width * 0.45);
  await page.screenshot({ path: `${SHOTS}/01-zone.png` });

  // On the road: the scene goes by as the group walks up to the next monster, which stands on the ground until its charge.
  const road = () => page.evaluate(() => (window as any).__ga.view.walk.x as number);
  // (The first walk is the real one of #285, from the inn to the starting valley, over a thousand yards at 7 a second. Its monsters are the world's own (#499), and
  // the valley's boars and scorpids attack nobody on sight: the first monster is the first quest's, past the valley's givers, about six minutes in at ×1. The road
  // there is hurried at ×8, but for the last seconds of a walk to an objective, played at ×1: the approach of the monster, which this step looks at, lasts under a second.)
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    const z = ga.game.zone;
    if (z.phase === 'come') return true;
    const k = z.track[z.outing]?.kind;
    ga.setSpeed(z.phase === 'wait' && !!z.leg && (k === 'objective' || k === 'fight') && z.t >= (z.leg.yd / 7) * 1000 - 2_000 ? 1 : 8);
    return false;
  }, null, { polling: 'raf', timeout: 150_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await expect.poll(() => page.evaluate(() => {
    const ga = (window as any).__ga;
    return ga.game.zone.phase === 'come' && ga.game.zone.mobX > 344 && ga.view.walk.v > 0.05;
  }), { timeout: 30_000, intervals: [20] }).toBe(true);
  const walked = await road();
  await page.screenshot({ path: `${SHOTS}/01-zone-road.png` });
  await expect.poll(road, { timeout: 5_000 }).toBeGreaterThan(walked + 5);

  // A fight: the hero's name over their head, the monster's in red with its life, blows landing.
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'fight' && z.fight.t > z.fight.ttkMs * 0.35;
  }), { timeout: 30_000, intervals: [50] }).toBe(true);
  await expect(page.locator('#plates .plate.me')).toContainText('Zéphyrin');
  await expect(page.locator('#plates .plate.foe .php')).not.toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/01-zone-fight.png` });
  // The road stops for the fight.
  const stopped = await road();
  await page.waitForTimeout(300);
  expect(await road()).toBe(stopped);

  // The engine's fight is read out in the Combat tab (a list of its own: the other tabs never show it), and the cast bar
  // follows the hero's cast over the action bar.
  await expect.poll(() => page.locator('#castbar').isVisible(), { timeout: 30_000, intervals: [30] }).toBe(true);
  await expect(page.locator('#castbar .ct')).not.toHaveText('');
  // Its fill follows the cast: a cast past its middle fills over 40 % of the bar.
  await expect.poll(() => page.locator('#castf').evaluate((e) => parseFloat((e as HTMLElement).style.width)), { timeout: 30_000, intervals: [20] }).toBeGreaterThan(40);
  await page.screenshot({ path: `${SHOTS}/castbar.png` });
  await page.locator('.ctab[data-t="combat"]').click();
  const combatLog = page.locator('#chatc');
  await expect(combatLog).toBeVisible();
  await expect(chat).toBeHidden();
  await expect(combatLog).toContainText(/te touche|Tu touches|touche/, { timeout: 30_000 });
  expect(await combatLog.locator('div').count()).toBeLessThanOrEqual(200);
  await page.screenshot({ path: `${SHOTS}/combat-tab.png` });
  await page.locator('.ctab[data-t="all"]').click();
  await expect(chat).toBeVisible();
  await expect(chat).not.toContainText('te touche');
  ctx.road = road;
  ctx.trip = trip;
}
