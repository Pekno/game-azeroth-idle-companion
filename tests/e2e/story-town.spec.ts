import { test } from '@playwright/test';
import { bootStory, townSave, endStory, lowCamp, STORY_TIMEOUT } from './playthrough/fixture.ts';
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
  // (The road is the valley's, where a level-3 hero would be: `lowCamp`. Its first walk is a real one of #285, to a camp nearby, some twenty seconds at ×1: hurried at ×8,
  // then back to ×1.)
  await lowCamp(page);
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await page.waitForFunction(() => (window as any).__ga.game.zone.phase === 'fight', undefined, { timeout: 60_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await test.step('bag-and-town', () => bagAndTown(ctx));
  await test.step('trainers-and-food', () => trainersAndFood(ctx));
  await test.step('hearthstone-forge-and-death', () => hearthstoneForgeAndDeath(ctx));
  endStory(ctx);
});
