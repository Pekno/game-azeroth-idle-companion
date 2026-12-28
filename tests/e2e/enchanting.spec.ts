import { test, expect } from '@playwright/test';
import { dropdownLabels } from './dropdown.ts';
import { watchErrors, boot, enchantSave, inZone, setSpeed, SHOTS, onStage } from './playthrough/fixture.ts';

test('Enchanting: a cast on a worn piece and its green line, the Désenchanter view, an Argent Dawn mantle bought and used', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': enchantSave() });
  await inZone(page);
  await setSpeed(page, 8);
  const RECIPE = 'recipe:7457';
  await page.evaluate((recipe) => {
    const g = (window as any).__ga.game;
    const items: any[] = Object.values(g.content.items);
    const mk = (pred: (i: any) => boolean) => structuredClone(items.find((i) => !i.suffixPool && pred(i)));
    g.player.equipment.wrist = mk((i) => i.kind === 'bracers' && i.maxDur);
    // (A strong pair worn, so the plain green bracers below are no upgrade.)
    Object.assign(g.player.equipment.wrist, { stats: [{ stat: 'Endurance', v: 500 }], level: 100 });
    g.player.equipment.shoulders = mk((i) => i.kind === 'shoulders' && i.maxDur);
    g.player.recipes.push(recipe);
    const put = (id: string, n = 1) => g.player.bag.push({ ...structuredClone(g.content.items[id]), id, ...(n > 1 ? { count: n } : {}) });
    put('item:6218');
    put('item:10940', 3);
    // Two bag items with a disenchant table: a plain one, and one better than the bracers worn (a warning).
    const de = Object.keys(g.content.disenchant).find((id) => g.content.items[id]?.kind === 'bracers' && g.content.items[id].quality === 'green' && g.content.items[id].use.includes('Guerrier'));
    put(de!);
    g.player.bag.push({ ...structuredClone(g.content.items[de!]), id: de, name: 'Bracelets de test', stats: [{ stat: 'Endurance', v: 9000 }], level: 300, req: 1 });
    g.touch('inventory', 'shop', 'hud');
  }, RECIPE);

  // T: the Enchantement tab lists « Désenchanter… » then the recipes; the pane says its effect, the piece aimed at, what it bears now, and the reagents.
  const trade = page.locator('#wTrade');
  await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  await expect(trade.locator('.ftabs .ftab')).toHaveText(['Enchantement']);
  await expect(trade.locator('.tdisbtn')).toContainText('Désenchanter…');
  const row = trade.locator(`[data-tsel="${RECIPE}"]`);
  await expect(row).toContainText('Ench. de bracelets (Endurance mineure)');
  await row.click();
  const detail = trade.locator('.tdetail');
  await expect(detail).toContainText('Ench. de bracelets (Endurance mineure)');
  await expect(detail).toContainText('Effet :');
  await expect(detail).toContainText('Enchantement actuel : aucun');
  expect(await dropdownLabels(page, '#ttarget')).toHaveLength(1);
  await expect(detail.locator('#ttarget')).toContainText('Poignets —');
  const reagents = trade.locator('.treagents');
  await expect(reagents).toContainText('Poussière étrange');
  await expect(reagents).toContainText('3/3');
  await expect(reagents).toContainText('Bâtonnet runique en cuivre');
  await expect(reagents).toContainText('Progression : 75 % (jaune)');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/15-enchant-pane.png` });
  await trade.locator('.qpb', { hasText: 'Enchanter' }).click();
  await expect(reagents).toContainText('File : 1 à fabriquer');
  await expect(trade.locator('.tq')).toContainText('Ench. de bracelets (Endurance mineure) → Poignets');
  expect(await page.evaluate(() => (window as any).__ga.game.player.craftQueue)).toEqual([{ recipe: RECIPE, n: 1, slot: 'wrist' }]);

  // The Désenchanter view: a row each with what the skill asks and a real button; the better piece has its red warning; one is queued.
  await trade.locator('.tdisbtn').click();
  const view = trade.locator('.tdisview');
  await expect(view).toContainText('Désenchanter');
  await expect(view).toContainText('Exige 0 en Enchantement');
  await expect(view.locator('.tdis')).toHaveCount(2);
  await expect(view.locator('.twarn')).toContainText('Meilleur que ce que tu portes');
  await expect(view.locator('.tdis.warn .tx')).toHaveText('Désenchanter quand même');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/15-disenchant-view.png` });
  await view.locator('.tdis:not(.warn) .tx').click();
  await expect(trade.locator('.tq').last()).toContainText('Désenchanter');
  expect(await page.evaluate(() => (window as any).__ga.game.player.craftQueue.map((e: any) => e.recipe))).toEqual([RECIPE, 'recipe:13262']);
  await trade.locator('.qpb', { hasText: 'Recettes' }).click();
  await page.keyboard.press('t');
  await expect(trade).toBeHidden();

  // The night: the Town opens, the emissary's mantles are under « Biens »; one is bought while the casts play.
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 1);
  await shop.locator('.ftabs .ftab[data-tab="emissary"]').click();
  const panel = shop.locator('.qscroll.tbody .mpanel');
  await expect(panel).toContainText('te salue');
  const mantles = panel.locator('.rrow', { hasText: 'Mantelet de l’Aube' });
  expect(await mantles.count()).toBe(6);
  const flame = panel.locator('.rrow', { hasText: 'Mantelet de l’Aube de flammes' });
  await expect(flame).toContainText('Dès Révéré');
  await expect(flame).toContainText('Enchante tes épaulières : +5 à la résistance au Feu');
  await expect(flame).toContainText(/10\s*Acheter/);
  await expect(panel.locator('.rrow', { hasText: 'Mantelet de l’Aube chromatique' })).toContainText(/40\s*Acheter/);
  await flame.scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/15-emissary-mantles.png` });
  await flame.locator('[data-act="buyMantle"]').click();
  await expect(page.locator('#chat')).toContainText('Tu achètes [Mantelet de l’Aube de flammes]');
  // The queue is not played to its end here (the cast on the chosen piece, the Disenchant's table and rolls, the skill points: unit-covered by
  // tests/unit/enchanting.test.ts « puts the enchantment on the chosen piece after a real cast… » and « is a real cast of the client’s Disenchant »):
  // the Town is closed by hand and the bracers bear what the cast would have put on them, for the sheet's tooltip below.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.dispatch({ type: 'closeShop' });
    g.player.equipment.wrist.enchant = 'enchant:66';
    g.touch('inventory', 'hud');
  });
  await expect(shop).toBeHidden({ timeout: 30_000 });

  // The mantle: the chat link opens the item's card, its lines and no bag action (#102); a right click in the bag uses it, and the
  // shoulders bear +5 Fire Resistance.
  const MANTLE = 'Mantelet de l’Aube de flammes';
  // No fight meanwhile: an item is not used in one (the sim refuses before any question).
  await setSpeed(page, 0);
  await page.locator('#chat [data-il]', { hasText: MANTLE }).last().click();
  const card = page.locator('#itemCard');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Utiliser : enchante tes épaulières');
  await expect(card.locator('[data-act]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('b');
  const mantleCell = () => page.evaluate((n) => (window as any).__ga.game.player.bag.findIndex((it: { name: string }) => it.name === n) as number, MANTLE);
  await page.locator(`#wBag [data-bi="${await mantleCell()}"]`).click({ button: 'right' });
  await expect(page.locator('#chat')).toContainText('gagne +5 à la résistance au Feu');
  expect(await page.evaluate(() => (window as any).__ga.game.player.equipment.shoulders.enchant)).toBe('enchant:2483');
  // Another mantle over that enchantment: the client's « Remplacer « X » par « Y » ? » first; « Non » keeps it, « Oui » uses it.
  const FROST = 'Mantelet de l’Aube de givre';
  await page.evaluate((n) => {
    const g = (window as any).__ga.game;
    const [id, t] = Object.entries<any>(g.content.items).find(([, x]) => x.name === n)!;
    g.player.bag.push({ ...structuredClone(t), id });
    g.touch('inventory', 'hud');
  }, FROST);
  const frostCell = () => page.evaluate((n) => (window as any).__ga.game.player.bag.findIndex((it: { name: string }) => it.name === n) as number, FROST);
  const pop = page.locator('#confirmPop');
  await page.locator(`#wBag [data-bi="${await frostCell()}"]`).click({ button: 'right' });
  await expect(pop).toContainText('Remplacer « ');
  await page.screenshot({ path: `${SHOTS}/15-enchant-replace.png` });
  await pop.getByRole('button', { name: 'Non' }).click();
  expect(await frostCell()).toBeGreaterThanOrEqual(0);
  await page.locator(`#wBag [data-bi="${await frostCell()}"]`).click({ button: 'right' });
  await pop.getByRole('button', { name: 'Oui' }).click();
  await expect.poll(frostCell).toBe(-1);
  expect(await page.evaluate(() => (window as any).__ga.game.player.equipment.shoulders.enchant)).not.toBe('enchant:2483');
  // The rest of the spec reads the fire resistance: the Flame mantle's enchantment back on.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.equipment.shoulders.enchant = 'enchant:2483';
    g.touch('inventory', 'hud');
  });
  await page.keyboard.press('b');

  // The sheet: hovering the bracers shows the enchantment in green, under the stats.
  await page.keyboard.press('c');
  const sheet = page.locator('#wChar');
  await expect(sheet).toBeVisible();
  await sheet.locator('[data-slot="wrist"] img[data-tip]').hover();
  const line = page.locator('#tip .tenchant');
  await expect(line).toHaveCount(1);
  expect(await line.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(47, 224, 74)');
  await page.screenshot({ path: `${SHOTS}/15-enchant-tooltip.png` });
  await sheet.locator('[data-slot="shoulders"] img[data-tip]').hover();
  await expect(page.locator('#tip .tenchant')).toContainText('+5 à la résistance au Feu');
  await page.mouse.move(5, 5);
  expect(errors).toEqual([]);
});
