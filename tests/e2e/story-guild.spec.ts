import { test, expect } from '@playwright/test';
import { bootStory, barrensSave, savedHero, shopTabs, endStory, STORY_TIMEOUT } from './playthrough/fixture.ts';
import { guildWindow } from './playthrough/steps/15-guild-window.ts';
import { guildRaidAndTrial } from './playthrough/steps/16-guild-raid-and-trial.ts';

/*
 * The guild story (playthrough steps 15 and 16): the level-14 troll mage in The Barrens (`barrensSave`), with no guild: the guild-to-be's
 * recruits, five recruits and the charter bought at the registrar, the guild named, its roster (sorted, picked, inspected, « Emmener »),
 * the raid tab and its loot rule, the recruiting tab (applicants and contacts), a candidate on trial and made a member, a member in
 * training.
 */

test('story: the guild', async ({ page }) => {
  test.setTimeout(STORY_TIMEOUT);
  const ctx = await bootStory(page, barrensSave());
  shopTabs(ctx);
  await test.step('guild-window', () => guildWindow(ctx));
  await test.step('guild-raid-and-trial', () => guildRaidAndTrial(ctx));
  // The guild founded, the five recruits its first members: what the save holds.
  await expect.poll(async () => (await savedHero(page)).guild?.name).toBe('Les Trolls');
  const saved = await savedHero(page);
  expect(saved).toMatchObject({ guild: { name: 'Les Trolls', founded: true, places: 1 } });
  expect(saved.guild.members.length).toBeGreaterThanOrEqual(5);
  endStory(ctx);
});
