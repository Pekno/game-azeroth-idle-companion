import { expect } from '@playwright/test';
import { onStage, SHOTS, BREAD, type Ctx, need } from '../fixture.ts';

export async function trainersAndFood(ctx: Ctx): Promise<void> {
  const { page, tab, tabPage, chat, shop, trip, steps } = need(ctx, 'tab', 'tabPage', 'chat', 'shop', 'trip', 'steps');
  // The class trainer: a mage has one role, so one row, marked, with nothing to change to (the role is free to change), then « Oublier tes
  // talents » on Classic's ladder, greyed while there is no talent to forget; the hero walks to his hall at the street's far west.
  await tab('trainer').click();
  await expect(tabPage).toContainText('Oublier tes talents coûte de plus en plus cher');
  await expect(tabPage).toContainText('Ta spécialisation');
  await expect(tabPage).toContainText('Favorise');
  await expect(tabPage.locator('[data-act="setRole"]')).toHaveCount(0);
  await expect(tabPage.locator('[data-act="resetTalents"]')).toBeDisabled();
  // « Plus tard »: the spells still to come, each row blocked with its level.
  await expect(tabPage.locator('.tsec', { hasText: 'Plus tard' })).toHaveCount(1);
  await expect(tabPage).toContainText(/Niveau \d+ requis/);
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-trainer.png` });
  // The profession trainer (west of the class trainer's hall): three gathering trades, two at most. Minage first, then
  // Dépeçage; the third's button greyed with its reason; « Oublier » loses one for free, and it can be learned again.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.gold = Math.max(g.player.gold, 600);
    g.touch('shop');
  });
  await expect(tab('professions')).toHaveAttribute('title', 'Aucun métier');
  await tab('professions').click();
  await expect(tab('professions')).toHaveClass(/\bon\b/);
  await expect(tabPage).toContainText('Deux métiers principaux');
  // Three gathering trades, then the crafts (Forge, Travail du cuir, Couture, Alchimie, Enchantement) and Fonderie, which comes with the Mining.
  await expect(tabPage.locator('.rrow')).toHaveCount(9);
  await expect(tabPage).toContainText('Métiers de fabrication');
  await expect(tabPage.locator('[data-act="learnCraft"]')).toHaveCount(5);
  await expect(tabPage.locator('[data-act="learnCraft"][data-craft="blacksmithing"]')).toBeDisabled();
  await expect(tabPage.locator('[data-act="learnCraft"][data-craft="blacksmithing"]')).toHaveAttribute('title', /niveau 5/);
  const learnBtn = (id: string) => tabPage.locator(`[data-act="learnProfession"][data-prof="${id}"]`);
  await expect(tabPage).toContainText('Non appris');
  await expect(learnBtn('mining')).toBeEnabled();
  await learnBtn('mining').click();
  await expect(chat).toContainText('Tu apprends Minage');
  await expect(tabPage).toContainText('Apprenti 1/75');
  await expect(learnBtn('mining')).toBeDisabled();
  await learnBtn('skinning').click();
  await expect(chat).toContainText('Tu apprends Dépeçage');
  await expect(learnBtn('herbalism')).toBeDisabled();
  await expect(learnBtn('herbalism')).toHaveAttribute('title', /Tu connais déjà deux métiers/);
  await expect(tab('professions')).toHaveAttribute('title', 'Minage 1 · Dépeçage 1');
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-professions.png` });
  await tabPage.locator('[data-act="unlearnProfession"][data-prof="skinning"]').click();
  await expect(chat).toContainText('Tu oublies Dépeçage');
  await expect(learnBtn('herbalism')).toBeEnabled();
  await learnBtn('skinning').click();
  await expect(tabPage).toContainText('Dépeçage');
  expect(await page.evaluate(() => Object.keys((window as any).__ga.game.player.professions).sort())).toEqual(['mining', 'skinning']);
  await tab('inn').click();
  expect(await page.evaluate(() => (window as any).__ga.game.zone.shop.t)).toBeLessThan(1500);
  // The innkeeper sells every tier of food as the merchant's items, in level order (and as many drinks: a mage drinks): those above
  // the hero's level greyed (their name in the client's grey red), the tier carried with its count, the night's pick
  // on it (« Toujours la meilleure »); what one restores in its tooltip.
  expect(await page.evaluate(() => (window as any).__ga.game.player.level)).toBeLessThan(5);
  // Food and drink only (the potions are the goods vendor's, issue #27): two columns of six tiers.
  await expect(shop.locator('.mgood')).toHaveCount(12);
  await expect(shop.locator('.mgood[data-stip^="potion"], .mgood[data-stip^="mana"]')).toHaveCount(0);
  await expect(shop.locator('.mkeep .mkrow')).toHaveCount(2);
  await expect(shop.locator('.mkeep [data-kind="potion"], .mkeep [data-kind="mana"]')).toHaveCount(0);
  const good = (lv: number) => shop.locator(`.mgood[data-stip="food:${lv}"]`);
  await expect(good(5)).toHaveClass(/\boff\b/);
  await expect(good(5).locator('.mbuy')).toHaveAttribute('aria-disabled', 'true');
  expect(await good(5).locator('.mbuy').getAttribute('data-act')).toBeNull();
  await expect(good(15).locator('[data-act="pick"]')).toBeDisabled();
  await expect(good(1)).toHaveClass(/\bcarry\b/);
  await expect(good(1).locator('.mname')).toHaveText(BREAD);
  await expect(good(1).locator('[data-act="pick"] .cbx')).toHaveClass(/\bon\b/);
  await expect(shop.locator('.mkeep [data-act="pickBest"][data-kind="food"] .cbx')).toHaveClass(/\bon\b/);
  await good(1).hover();
  await expect(page.locator('#tip')).toContainText('rend 61 points de vie en 18 s');
  await expect(page.locator('#tip')).toContainText('Clic : en acheter 1 · clic droit : 5');
  const food = good(1).locator('.cnt');
  await expect(food).toHaveText('5');
  await good(1).locator('.mbuy').click();
  await expect(food).toHaveText('6');
  await expect(chat).toContainText(`Tu achètes 1 × [${BREAD}]`);
  // A right click buys five.
  await good(1).locator('.mbuy').click({ button: 'right' });
  await expect(food).toHaveText('11');
  await expect(chat).toContainText(`Tu achètes 5 × [${BREAD}]`);
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-inn.png` });
  // A tier above the hero's level, hovered: what it would restore, and the level it wants.
  await good(15).hover();
  await expect(page.locator('#tip')).toContainText('Niveau 15 requis');
  await page.screenshot({ path: `${SHOTS}/10-shop.png` });
  await page.mouse.move(5, 5);
  await expect(shop).toBeHidden({ timeout: 15_000 });
  await expect(trip.locator('.tn')).toHaveText(`0/${steps + 5}`, { timeout: 10_000 });
  await expect(chat).toContainText('Bien reposé');
}
