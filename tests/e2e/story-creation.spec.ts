import { test } from '@playwright/test';
import { endStory, STORY_TIMEOUT, type Ctx } from './playthrough/fixture.ts';
import { loginAndCreation } from './playthrough/steps/01-login-and-creation.ts';
import { reloadAndMenu } from './playthrough/steps/17-reload-and-menu.ts';
import { secondHeroAndNotes } from './playthrough/steps/18-second-hero-and-notes.ts';

/*
 * The creation story (playthrough steps 1, 17, 18), one real hero from the first visit to the notes: the login, the creation screen,
 * the hero made and entering the world, then that same hero reloaded (the road and the posture's picks kept, the Game Menu, the
 * logout), a second hero, the delete dialog and the release notes. The only story that starts from an empty storage.
 */

test('story: creation, reload and the character select', async ({ page }) => {
  test.setTimeout(STORY_TIMEOUT);
  const ctx: Ctx = { page };
  await test.step('login-and-creation', () => loginAndCreation(ctx));
  await test.step('reload-and-menu', () => reloadAndMenu(ctx));
  await test.step('second-hero-and-notes', () => secondHeroAndNotes(ctx));
  endStory(ctx);
});
