import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, setSpeed, background } from './playthrough/fixture.ts';

test('plays on in the background: a short hide, a dungeon in a hidden tab, slow frames', async ({ page }) => {
  const errors = watchErrors(page);
  // A human warrior of level 18 in Westfall, saved just now (no catch-up).
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Ailleurs', level: 18, zone: 'zone:40' } });
  await inZone(page);
  const time = () => page.evaluate(() => (window as any).__ga.game.time as number);
  const wait = (ms: number) => page.evaluate((ms) => new Promise((r) => setTimeout(r, ms)), ms);
  const twoFrames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await setSpeed(page, 2);

  // Hidden a moment in the zone (under a minute: no catch-up): nothing plays meanwhile, the first frame back plays it.
  const z0 = await time();
  await background(page, 'hidden');
  await wait(2_000);
  expect(await time()).toBeLessThan(z0 + 1_000);
  await background(page, 'visible');
  await twoFrames();
  expect(await time()).toBeGreaterThan(z0 + 3_500);

  // The random dungeon, accepted as it pops (a stranger may refuse: again), until the teleport starts.
  await setSpeed(page, 8);
  // The hero's spec (the warrior's is tank), as the finder would tick it.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.dispatch({ type: 'startQueue', roles: [g.hero.role], random: true, dungeons: [] });
  });
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.queue?.phase === 'prop' && !g.queue.meReady) g.dispatch({ type: 'acceptProposal' });
    return g.queue?.phase ?? null;
  }), { timeout: 60_000, intervals: [20] }).toBe('go');

  // The tab hidden during the teleport: the group doesn't wait. A timer takes the hero in (no teleport to watch) and
  // plays the run on at the game's speed.
  await setSpeed(page, 2);
  await background(page, 'hidden');
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.mode), { timeout: 5_000 }).toBe('dungeon');
  await expect(page.locator('#tp')).toBeHidden();
  const t0 = await time();
  await expect.poll(time, { timeout: 8_000 }).toBeGreaterThan(t0 + 4_000);
  // Back in view: the frames take over, nothing to catch up.
  await background(page, 'visible');
  await expect.poll(time, { timeout: 2_000 }).toBeGreaterThan(t0 + 4_500);
  await expect(page.locator('#chat')).not.toContainText('Ton groupe t’a attendu');

  // A window in the background may get few frames (here 4 a second): each plays all the time since the last, so the
  // game keeps its speed.
  await background(page, 'slow');
  const at = () => page.evaluate(() => [(window as any).__ga.game.time as number, performance.now()]);
  const [g0, r0] = await at();
  await wait(2_000);
  const [g1, r1] = await at();
  expect(g1 - g0).toBeGreaterThan((r1 - r0) * 2 * 0.75);
  await background(page, 'visible');
  expect(errors).toEqual([]);
});
