import { expect } from '@playwright/test';
import type { MAP_TIPS } from '../../../src/save/sanitize/tips.ts';
import { craftSave, heroSave, hearthTo, setSpeed } from '../playthrough/fixture.ts';
import type { Staging } from './kit.ts';

/* How each lesson of ui/lessons/map.ts is put on screen (tests/e2e/lessons.spec.ts). */

/** A new hero in their zone: enough for a lesson on the HUD. */
const fresh: Staging = { save: () => heroSave() };

/**
 * A night in Orgrimmar, which has every page, for a hero high enough to see every tab (the stables come at the mount's level): the hearthstone, the Town window
 * open every night, the game frozen once it is up (its countdown waits, as the lesson holds it), then the tab the lesson speaks of picked.
 */
const night = (tab?: string): Staging => ({
  save: () => heroSave({ level: 45, hearthCd: 0, settings: { innShop: true } }),
  stage: async (page) => {
    await setSpeed(page, 8);
    await hearthTo(page, 'Orgrimmar');
    await expect(page.locator('#wTown')).toBeVisible({ timeout: 120_000 });
    await setSpeed(page, 0);
    if (tab) await page.locator(`#wTown .ftab[data-tab="${tab}"]`).click();
  },
});

export const MAP_STAGING: Record<(typeof MAP_TIPS)[number], Staging> = {
  orders: fresh,
  wMap: fresh,
  town: night(),
  'town.forge': night('forge'),
  'town.trainer': night('trainer'),
  'town.merchant': night('merchant'),
  'town.professions': night('professions'),
  // A smith with its recipes: the window has something to list, the minimap its round button.
  profession: { save: craftSave },
  wTrade: { save: craftSave },
  'town.stables': night('stables'),
  'town.emissary': night('emissary'),
  'town.quartermaster': night('quartermaster'),
  'town.dummy': night('dummy'),
};
