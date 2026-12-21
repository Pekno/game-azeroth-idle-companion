import { expect, test } from '@playwright/test';
import { barrensSave, boot, inZone, watchErrors, SHOTS } from './playthrough/fixture.ts';

/*
 * A dungeon's loot (ui/loot-window.ts, render/arena.ts, ui/app.ts arenaView): while the hero's share of a fight waits in the loot
 * window, the fight's side view stays on screen, its fallen monsters sparkle, the pointer over one is the client's loot purse and a
 * right click there shows a hidden window again; once the pile is closed nothing sparkles and the run moves on (the map again, or the
 * group's rest in the same view). The road's half is story-zone.spec.ts.
 * The screenshots (dungeon-loot*) land in test-results/screens/. Any page error fails the test.
 */

test('a dungeon’s fallen monsters sparkle while the hero’s loot waits: the purse pointer, the right click, then nothing sparkles', async ({ page }) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': barrensSave() });
  await inZone(page);
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.settings.autoAccept = true;
    ga.setSpeed(8);
    if (!ga.game.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })) throw new Error('the queue did not start');
  });
  // A real run at ×8, until a fight leaves the hero a share: the pile's time is stretched as it opens, and the game goes back to ×1.
  await expect.poll(() => page.evaluate(() => {
    const ga = (window as any).__ga;
    const pile = ga.game.loot;
    if (ga.game.mode !== 'dungeon' || pile?.src !== 'run') return false;
    pile.dur = 600_000;
    ga.setSpeed(1);
    return true;
  }), { timeout: 360_000, intervals: [20] }).toBe(true);
  const lootw = page.locator('#lootw');
  const sc = page.locator('#sc');
  await expect(lootw).toBeVisible();
  // The side view outlasts its half second after a win: the map's frame keeps aside while the pile is open, and the fallen sparkle.
  await page.waitForTimeout(1500);
  await expect(page.locator('#mapf')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.lootSpots().length as number)).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/dungeon-loot.png` });
  // The × hides the window; over a fallen monster the pointer is the loot purse, and a right click there brings the window back.
  await lootw.locator('[data-lootx]').click();
  await expect(lootw).toBeHidden();
  const body = await page.evaluate(() => {
    const el = document.getElementById('sc') as HTMLCanvasElement;
    const r = el.getBoundingClientRect();
    for (const b of (window as any).__ga.lootSpots() as Array<{ x: number; y: number; w: number; h: number }>) {
      const x = r.left + ((b.x + b.w / 2) * r.width) / el.width;
      const y = r.top + ((b.y + b.h / 2) * r.height) / el.height;
      // (One the HUD does not cover: the party frames and the tracker stand over the scene's edges.)
      if (document.elementFromPoint(x, y) === el) return { x, y };
    }
    return null;
  });
  expect(body).not.toBeNull();
  const pointer = () => sc.evaluate((el) => getComputedStyle(el).cursor);
  const gauntlet = await pointer();
  await page.mouse.move(body!.x, body!.y);
  await expect(sc).toHaveClass(/\bloot\b/);
  expect(await pointer()).not.toBe(gauntlet);
  await page.screenshot({ path: `${SHOTS}/dungeon-loot-pointer.png` });
  await page.mouse.click(body!.x, body!.y, { button: 'right' });
  await expect(lootw).toBeVisible();
  // « Tout ramasser » closes the pile: nothing sparkles any more, the pointer is the gauntlet, and the run moves on.
  await lootw.locator('[data-lootall]').click();
  await expect(lootw).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.loot)).toBeNull();
  await expect(sc).not.toHaveClass(/\bloot\b/);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.lootSpots().length as number)).toBe(0);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run?.mode as string), { timeout: 30_000 }).not.toBe('loot');
  expect(errors).toEqual([]);
});
