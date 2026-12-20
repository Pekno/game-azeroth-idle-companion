import { test } from '@playwright/test';
import { bootStory, heroSave, endStory, STORY_TIMEOUT } from './playthrough/fixture.ts';
import { outingAndRoad } from './playthrough/steps/02-outing-and-road.ts';
import { actionBarAndSpellbook } from './playthrough/steps/03-action-bar-and-spellbook.ts';
import { spellTooltipPostureAndLoot } from './playthrough/steps/04-spell-tooltip-posture-and-loot.ts';
import { questGiver } from './playthrough/steps/05-quest-giver.ts';
import { trackerAndQuestLog } from './playthrough/steps/06-tracker-and-quest-log.ts';

/*
 * The zone story (playthrough steps 2 to 6): a level-1 troll mage in Durotar (`heroSave`) on the road: the outing bar and its fog,
 * a walk and a fight, the cast bar and the Combat tab, the action bar and the spellbook, the spell tooltips and the posture, the loot
 * window, the quest giver's frame, the tracker, the quest log and a quest killed and turned in.
 */

test('story: zone and quests', async ({ page }) => {
  test.setTimeout(STORY_TIMEOUT);
  // (The seed's first route has five stops, one more than the bar shows ahead: the fog has a stop to cover.)
  const ctx = await bootStory(page, heroSave(), '?seed=55');
  await test.step('outing-and-road', () => outingAndRoad(ctx));
  await test.step('action-bar-and-spellbook', () => actionBarAndSpellbook(ctx));
  await test.step('spell-tooltip-posture-and-loot', () => spellTooltipPostureAndLoot(ctx));
  await test.step('quest-giver', () => questGiver(ctx));
  await test.step('tracker-and-quest-log', () => trackerAndQuestLog(ctx));
  endStory(ctx);
});
