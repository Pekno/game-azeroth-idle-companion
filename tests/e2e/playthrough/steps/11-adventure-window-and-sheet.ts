import { expect } from '@playwright/test';
import { dropdownLabels, dropdownValue, pickDropdown } from '../../dropdown.ts';
import { savedHero, SHOTS, closeOpen, setSpeed, type Ctx, need } from '../fixture.ts';

export async function adventureWindowAndSheet(ctx: Ctx): Promise<void> {
  const { page, advWin, steps, trip, chat, dura } = need(ctx, 'advWin', 'steps', 'trip', 'chat', 'dura');
  // The Aventure window (A): every standing rule of the hero in one place, in the dialog's border, a section each. Its
  // stepper sets the outing's length (saved at once; the bar follows on the next outing), its dropdowns the answer to the
  // road's invitations (the popup's own never shows again once it isn't « Je décide ») and the recruiting, its rows the
  // innkeeper's window (the Forge's rule, turned off at the Town, reads the same here). Escape closes it; a click on the
  // outing bar opens it.
  const savedNow = () => savedHero(page);
  await page.keyboard.press('a');
  await expect(advWin).toBeVisible();
  await expect(advWin.locator('.wtt')).toHaveText('Aventure');
  await expect(advWin.locator('.advh')).toHaveText(['La route', /^Les repas/, 'La nuit en ville', 'Les rencontres', 'La recherche de groupe', 'Le butin']);
  // When the hero eats, beside the meals' header (and mana: a mage drinks).
  await expect(advWin.locator('.advhn')).toHaveText('sous 80 % de vie et de mana');
  // Its two columns hold without scrolling, above the main menu bar.
  expect(await advWin.locator('.wb').evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  const [ab, mb] = await Promise.all([advWin.boundingBox(), page.locator('#xpbar').boundingBox()]);
  expect(ab!.y + ab!.height).toBeLessThanOrEqual(mb!.y + 1);
  await advWin.locator('[data-act="steps"][data-d="5"]').click();
  await expect(advWin.locator('.stpr b').first()).toHaveText(String(steps + 10));
  await expect.poll(async () => (await savedNow()).outingSteps).toBe(steps + 10);
  await advWin.locator('[data-act="steps"][data-d="-5"]').click();
  await expect(advWin.locator('.stpr b').first()).toHaveText(String(steps + 5));
  await expect.poll(async () => (await savedNow()).outingSteps).toBe(steps + 5);
  expect(await dropdownLabels(page, '#advInv')).toEqual(['Je décide', 'Tout accepter', 'Tanks et soigneurs seulement', 'Tout refuser']);
  await pickDropdown(advWin, '#advInv', 'all');
  await expect.poll(async () => (await savedNow()).settings.invitePolicy).toBe('all');
  expect(await dropdownValue(advWin.locator('#advInv'))).toBe('all');
  await pickDropdown(advWin, '#advInv', 'manual');
  await expect.poll(async () => (await savedNow()).settings.invitePolicy).toBe('manual');
  // « Recrutement »: who joins the guild (the guild-to-be before the charter) by themselves (a dungeon's end, a road partner leaving); back to
  // « Je décide » for the summary's « Inviter » below.
  expect(await dropdownLabels(page, '#advRec')).toEqual(['Je décide', 'Les bons coéquipiers', 'Tout le monde']);
  await pickDropdown(advWin, '#advRec', 'good');
  await expect.poll(async () => (await savedNow()).settings.recruitPolicy).toBe('good');
  await expect(advWin.locator('#advRec')).toHaveAttribute('data-value', 'good');
  await expect(advWin.locator('.advn', { hasText: 'Ceux dont tu as vu un bon trait' })).toHaveCount(1);
  await pickDropdown(advWin, '#advRec', 'manual');
  await expect.poll(async () => (await savedNow()).settings.recruitPolicy).toBe('manual');
  // With the longest notes picked, the two columns still hold without scrolling; then back to the defaults.
  const pick = async (id: string, value: string) => {
    await pickDropdown(advWin, id, value);
    await expect(advWin.locator(id)).toHaveAttribute('data-value', value);
  };
  for (const [id, value] of [['#advInv', 'support'], ['#advRec', 'good'], ['#advRoll', 'aggressive'], ['#advLoot', 'keep']]) await pick(id, value);
  expect(await advWin.locator('.wb').evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  for (const [id, value] of [['#advInv', 'manual'], ['#advRec', 'manual'], ['#advRoll', 'manual'], ['#advLoot', 'all']]) await pick(id, value);
  expect(await page.evaluate(() => (window as any).__ga.game.settings)).toMatchObject({ invitePolicy: 'manual', recruitPolicy: 'manual', rollPolicy: 'manual', lootPolicy: 'all' });
  const advShop = advWin.locator('[data-act="innShop"]');
  await expect(advShop.locator('.cbx')).toHaveClass(/\bon\b/);
  await advShop.click();
  await expect(advShop.locator('.cbx')).not.toHaveClass(/\bon\b/);
  await advShop.click();
  await expect(advShop.locator('.cbx')).toHaveClass(/\bon\b/);
  await expect(advWin.locator('[data-act="autoRepair"] .cbx')).not.toHaveClass(/\bon\b/);
  // The potions are the Town merchant's (issue #27): their restock row says « au marchand », the meals' « à l’auberge »; « La nuit en ville »
  // has the night's bigger bag (off by default, the owner 2026-11-16).
  await expect(advWin.locator('.advk .advr', { hasText: 'à l’auberge' })).toHaveCount(2);
  await expect(advWin.locator('.advk .advr', { hasText: 'au marchand' }).first()).toContainText('garder');
  const advBag = advWin.locator('[data-act="autoBag"]');
  await expect(advBag).toContainText('Acheter chaque nuit un plus grand sac');
  await expect(advBag.locator('.cbx')).not.toHaveClass(/\bon\b/);
  await advBag.click();
  await expect(advBag.locator('.cbx')).toHaveClass(/\bon\b/);
  expect(await page.evaluate(() => (window as any).__ga.game.player.autoBag)).toBe(true);
  await advBag.click();
  await expect(advBag.locator('.cbx')).not.toHaveClass(/\bon\b/);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/14-adventure.png` });
  await closeOpen(page);
  await expect(advWin).toBeHidden();
  await expect(trip).toBeVisible();
  // The bar's body is inert: only the gear opens the window.
  await trip.locator('.tcap').click();
  await expect(advWin).toBeHidden();
  // The bar's + and − stretch or cut the outing under way (the command is journaled) and the next ones (saved at once),
  // the gear opens the Aventure window.
  const n0 = Number(await trip.getAttribute('aria-valuemax'));
  await trip.locator('[data-act="stretch"][data-d="5"]').click();
  await expect(trip).toHaveAttribute('aria-valuemax', String(n0 + 5));
  await expect(chat).toContainText('Tu pousses la sortie');
  await expect.poll(async () => (await savedNow()).outingSteps).toBe(n0 + 5);
  await trip.locator('[data-act="stretch"][data-d="-5"]').click();
  await expect(trip).toHaveAttribute('aria-valuemax', String(n0));
  await expect(chat).toContainText('Tu raccourcis la sortie');
  await expect.poll(async () => (await savedNow()).outingSteps).toBe(n0);
  await trip.locator('.tgear').hover();
  await expect(page.locator('#tip')).toContainText('Régler ta sortie');
  await trip.locator('.tgear').click();
  await expect(advWin).toBeVisible();
  await closeOpen(page);
  await expect(advWin).toBeHidden();
  await page.mouse.move(5, 5);

  // The character sheet, on the client's paper doll: the hero's name on the title, the level line, the slots on their
  // wells; tooltip on an equipped item.
  await page.keyboard.press('c');
  const sheet = page.locator('#wChar');
  await expect(sheet.locator('.ftitle')).toHaveText('Zéphyrin');
  // (The level line keeps the class and the race together with a no-break space; the first fights may have given a level.)
  await expect(sheet.locator('.clevel')).toHaveText(/^Mage\strollesse de niveau \d$/);
  await expect(sheet.locator('.cmodel .crest')).toContainText('Horde');
  // The paper doll shows icons: the item's name is on the image and in its tooltip; the shirt well holds the start outfit's shirt and the tabard well is empty.
  await expect(sheet.locator('[data-slot="chest"] img[data-tip]')).toHaveAttribute('alt', "Apprentice's Robe");
  await expect(sheet.locator('[data-slot].empty')).toHaveCount(14);
  await expect(sheet.locator('[data-slot="shirt"] img[data-tip]')).toHaveAttribute('alt', "Apprentice's Shirt");
  await expect(sheet.locator('[data-slot="tabard"].empty')).toHaveCount(1);
  await expect(sheet.locator('.dslot')).toHaveCount(19);
  // Beside the frame: the reputations and the rares' collection, none killed yet; no Dungeon Set before 60.
  await expect(sheet.locator('.csidep .cset')).toHaveCount(0);
  await expect(sheet.locator('.csidep .creps')).toContainText('Réputations');
  await expect(sheet.locator('.csidep .ccol1')).toContainText('Collection : zones complètes 0/');
  await expect(sheet.locator('.csidep .ccol1')).toHaveAttribute('title', /Aucun rare abattu encore/);
  await sheet.locator('[data-slot="weapon"] img[data-tip]').hover();
  await expect(page.locator('#tip')).toContainText('Bent Staff');
  await expect(page.locator('#tip')).toContainText('dégâts par seconde');
  await expect(page.locator('#tip')).toContainText(/Durabilité \d+ \/ \d+/);
  // The broken robe: red on the doll, and the tooltip says what it no longer does.
  await expect(sheet.locator('[data-slot="chest"]')).toHaveClass(/\bbroken\b/);
  await sheet.locator('[data-slot="chest"] img[data-tip]').hover();
  await expect(page.locator('#tip')).toContainText(/Durabilité 0 \/ \d+/);
  await closeOpen(page);
  // Mended for what follows: the figure goes.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    delete g.player.equipment.chest.dur;
    delete g.player.equipment.weapon.dur;
    g.touch('hud', 'inventory');
  });
  await expect(dura).toBeHidden();

  // A new hero can't queue yet: the finder says when the random dungeon opens (Ragefire Chasm, 13, three levels early).
  await page.keyboard.press('i');
  await expect(page.locator('#wLfg')).toContainText('Ouvert au niveau 10');
  await closeOpen(page);

  await setSpeed(page, 8);

  // The troll starts at level 1 in Durotar (a few levels in by now, on Classic's XP: 50 a kill at the first level, 400 for the second); the world map takes them to another zone.
  await expect(page.locator('#ulvl')).toHaveText(/^[0-9]{1,2}$/);
  await expect(page.locator('#loc')).toHaveText('Durotar');
  // Skip the leveling: up to level 14, where the first dungeons are open.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.level = 14;
    g.touch('hud', 'save');
  });
  await expect(page.locator('#ulvl')).toHaveText('14');
  await page.keyboard.press('m');
  const map = page.locator('#wMap');
  await expect(map.locator('canvas')).toBeVisible();
  await expect(map.locator('.ftitle')).toHaveText('Carte du monde');
  await expect(map.locator('.mz')).toHaveCount(39);
  await expect(map.locator('.wmd')).toContainText('Tu es ici');
  await map.locator('[data-zone="zone:17"]').click();
  await expect(map.locator('.wmd')).toContainText('The Barrens');
  await expect(map.locator('.wmd')).toContainText('Faction : Orgrimmar');
  ctx.map = map;
}
