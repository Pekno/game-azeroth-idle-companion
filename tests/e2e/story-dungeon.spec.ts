import { test, expect } from '@playwright/test';
import { bootStory, barrensSave, savedHero, endStory, setSpeed, STORY_TIMEOUT } from './playthrough/fixture.ts';
import { dungeonQueue } from './playthrough/steps/13-dungeon-queue.ts';
import { rollsAndPartners } from './playthrough/steps/14-rolls-and-partners.ts';

/*
 * The dungeon story (playthrough steps 13 and 14), end to end: a level-14 troll mage in The Barrens (`barrensSave`) queues from the
 * finder (a real queue, whoever the queue brings), takes the proposal, runs a real dungeon (the map, the inspect window, a fight, the
 * tracker's tooltips, the meter), rolls on the loot and reads the summary, recruits a teammate, comes back to the zone, takes a zone
 * invitation, sees a partner fall and stand again.
 */

test('story: a dungeon, its rolls and the road partners', async ({ page }) => {
  test.setTimeout(STORY_TIMEOUT);
  // Seed 7, not the stories' 42 (2026-11-24, the bosses' linked adds): on 42 the random queue brings the level-14 mage's group to the
  // Deadmines, Mr. Smite now fights with his two linked Defias Blackguards and the group gives up there before any item the mage can
  // roll on falls (only weapons a mage can't use), so the step had no roll to show. The story needs a run that meets a roll; 13 did
  // until roots held monsters for real (#246: the run's fights changed and 13's group met no roll), 7 does (21 too).
  const ctx = await bootStory(page, barrensSave(), `?seed=${process.env.STORY_SEED ?? 7}`);
  ctx.advWin = page.locator('#wAdv');
  // The windows steps leave the game at x8, the clock the queue's wait is made for.
  await setSpeed(page, 8);
  await test.step('dungeon-queue', () => dungeonQueue(ctx));
  await test.step('rolls-and-partners', () => rollsAndPartners(ctx));
  // The run was played for real: the save counts it.
  await expect.poll(async () => (await savedHero(page)).runs, { timeout: 60_000, intervals: [500] }).toBeGreaterThanOrEqual(1);
  endStory(ctx);
});
