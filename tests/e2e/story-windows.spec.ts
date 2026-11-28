import { test } from '@playwright/test';
import { bootStory, windowsSave, endStory, STORY_TIMEOUT } from './playthrough/fixture.ts';
import { achievements } from './playthrough/steps/10-achievements.ts';
import { adventureWindowAndSheet } from './playthrough/steps/11-adventure-window-and-sheet.ts';
import { travelAndFlight } from './playthrough/steps/12-travel-and-flight.ts';

/*
 * The windows story (playthrough steps 10 to 12): the third-level troll mage with what the Town steps left on them (`windowsSave`:
 * the outing five steps longer, the innkeeper's window every night, the repairs by hand, a broken robe and a worn staff): the
 * achievements, the level-up banner and toast, the loot history, the Aventure window and the outing bar's + and -, the character
 * sheet, the finder's level wall, the world map with its rares and options, and the flight from Durotar to The Barrens.
 */

test('story: windows, the map and the flight', async ({ page }) => {
  test.setTimeout(STORY_TIMEOUT);
  const ctx = await bootStory(page, windowsSave());
  // The outing bar's length is the save's (the default and the five steps the Town steps added): `steps` is the default one.
  ctx.steps = Number(await ctx.trip!.getAttribute('aria-valuemax')) - 5;
  ctx.advWin = page.locator('#wAdv');
  ctx.shop = page.locator('#wTown');
  ctx.dura = page.locator('#dura');
  // The hearthstone step's wear: the robe broken and the staff at a tenth (the durability figure shows by the micro menu).
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.equipment.chest.dur = 0;
    g.player.equipment.weapon.dur = Math.round(g.player.equipment.weapon.maxDur * 0.1);
    g.touch('hud', 'inventory');
  });
  await test.step('achievements', () => achievements(ctx));
  await test.step('adventure-window-and-sheet', () => adventureWindowAndSheet(ctx));
  await test.step('travel-and-flight', () => travelAndFlight(ctx));
  endStory(ctx);
});
