import { test } from '@playwright/test';
import { bootStory, townSave, endStory, STORY_TIMEOUT } from './playthrough/fixture.ts';
import { bagAndTown } from './playthrough/steps/07-bag-and-town.ts';
import { trainersAndFood } from './playthrough/steps/08-trainers-and-food.ts';
import { hearthstoneForgeAndDeath } from './playthrough/steps/09-hearthstone-forge-and-death.ts';

/*
 * The Town story (playthrough steps 7 to 9): the troll mage at the third level (`townSave`, where the zone steps left them): the bag
 * and the hearthstone, the night at the inn and the Town window's tabs (inn, forge, guild registrar, emissary, stables), the class and
 * profession trainers, the food, the hearthstone in mid-outing and the forge, a death and the ghost's walk, the worn-gear figure and
 * every window opened by its key.
 */

test('story: the Town', async ({ page }) => {
  test.setTimeout(STORY_TIMEOUT);
  const ctx = await bootStory(page, townSave());
  // On the road, in the first fight of the outing: the night step below puts the group on the last step of the track under way.
  // (The first walk is the real one of #285, from the inn to a camp, a minute or two at ×1: hurried at ×8, then back to ×1.)
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  // The fight is a real pack's now (a level-3 mage can lose it at once): the game is held the moment it begins, while the bag and the Aventure window
  // are looked at, and the night step lets it run again.
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    if (ga.game.zone.phase !== 'fight') return false;
    ga.setSpeed(0);
    // (The pack is not what this story looks at: the hero's health is kept full until the night begins, step 07.)
    (window as any).__keepAlive = setInterval(() => {
      const u = ga.game.zone.fight?.combat?.units.get('hero');
      if (u?.alive) u.hp = u.stats.hpMax;
    }, 20);
    return true;
  }, undefined, { timeout: 60_000, polling: 'raf' });
  await test.step('bag-and-town', () => bagAndTown(ctx));
  await test.step('trainers-and-food', () => trainersAndFood(ctx));
  await test.step('hearthstone-forge-and-death', () => hearthstoneForgeAndDeath(ctx));
  endStory(ctx);
});
