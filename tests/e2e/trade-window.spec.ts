import { test, expect } from '@playwright/test';
import { watchErrors, boot, craftSave, inZone, setSpeed, SHOTS, closeOpen } from './playthrough/fixture.ts';

test('the trade window: a real craft list, a queue, and a cast played at the Town', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': craftSave() });
  await inZone(page);
  await setSpeed(page, 4);
  const BARS = 'item:2840';
  const HAMMER = 'item:5956';
  const BRACERS = 'recipe:2663';
  await page.evaluate(([bars, hammer]) => {
    const g = (window as any).__ga.game;
    const put = (id: string, n: number) => g.player.bag.push({ ...structuredClone(g.content.items[id]), id, ...(n > 1 ? { count: n } : {}) });
    put(bars, 6);
    put(hammer, 1);
    g.touch('inventory');
  }, [BARS, HAMMER]);

  // T opens the window anywhere: a tab per craft (Forge, then Fonderie, which rides the Mining), the recipes under their kind in Classic's colors with
  // how many the bags can make, and a note that the queue plays at the Town.
  const trade = page.locator('#wTrade');
  await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  await expect(trade.locator('.ftabs .ftab')).toHaveText(['Forge', 'Fonderie']);
  await expect(trade.locator('.ftitle')).toHaveText('Forge');
  await expect(trade.locator('.thead')).toContainText('20/75');
  const rows = trade.locator('.trow');
  expect(await rows.count()).toBeGreaterThanOrEqual(8);
  await expect(trade.locator('.tlist .tsec').first()).toBeVisible();
  const bracers = trade.locator(`[data-tsel="${BRACERS}"]`);
  await expect(bracers).toContainText('Brassards en cuivre');
  await expect(bracers.locator('.tc')).toHaveText('(3)');
  await bracers.click();
  const pane = trade.locator('.treagents');
  await expect(pane).toContainText('Réactifs');
  await expect(pane).toContainText('Barre de cuivre');
  await expect(pane).toContainText('6/2');
  await expect(pane).toContainText('Marteau de forgeron');
  await expect(pane).toContainText('Progression : 75 % (jaune)');
  await expect(pane).toContainText('Hors de la ville : la file joue à ta prochaine nuit à l’auberge.');
  await expect(trade.locator('.tdetail')).toContainText('Brassards en cuivre');
  // « Fabricable seulement » narrows the list.
  const all = await rows.count();
  await trade.locator('.tmk').click();
  expect(await trade.locator('.trow').count()).toBeLessThan(all);
  await trade.locator('.tmk').click();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/12-trade-window.png` });

  // The Fonderie tab: the Mining's skill, its recipes.
  await trade.locator('.ftabs .ftab', { hasText: 'Fonderie' }).click();
  await expect(trade.locator('.thead')).toContainText('1/75');
  await expect(trade.locator('.trow').first()).toContainText('Fonte du cuivre');
  await trade.locator('.ftabs .ftab', { hasText: 'Forge' }).click();

  // Two copies queued from here (quantity 2): the queue shows in the window with its cancel buttons.
  await trade.locator(`[data-tsel="${BRACERS}"]`).click();
  await trade.locator('.tqty [data-act="tradeQty"][data-d="1"]').click();
  await expect(trade.locator('.qpb', { hasText: 'Créer (2)' })).toBeVisible();
  await trade.locator('.qpb', { hasText: 'Créer (2)' }).click();
  await expect(trade.locator('.treagents')).toContainText('File : 2 à fabriquer');
  await expect(trade.locator('.tq')).toContainText('Brassards en cuivre × 2');
  expect(await page.evaluate(() => (window as any).__ga.game.player.craftQueue)).toEqual([{ recipe: BRACERS, n: 2 }]);

  // At the next night the Town window opens by itself on the professions' tab and stays open while the casts run; the product reaches the bags.
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 90_000 });
  // (The night's other news may have the first tab: the professions' tab shows the queue.)
  await shop.locator('.ftab[data-tab="professions"]').click();
  await expect(shop.locator('.mpanel')).toContainText('Fabrication');
  await expect(shop.locator('.mpanel')).toContainText('2 à fabriquer');
  await expect.poll(() => page.evaluate(() => !!(window as any).__ga.game.craftCast), { timeout: 20_000, intervals: [50] }).toBe(true);
  await setSpeed(page, 1);
  await page.waitForTimeout(400);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/12-trade-cast.png` });
  // The Town's professions tab: the crafts, the trainer's recipes (within reach), the queue; the goods vendor's tab sells the crafter's materials.
  // (The trade window sits over the Town's: it is put away for these.)
  await page.keyboard.press('t');
  await expect(trade).toBeHidden();
  await expect(shop.locator('.mpanel')).toContainText('Métiers de fabrication');
  await expect(shop.locator('.mpanel')).toContainText('Forge : recettes du maître');
  await page.screenshot({ path: `${SHOTS}/12-town-professions.png` });
  await shop.locator('.ftab[data-tab="merchant"]').click();
  await expect(shop.locator('.mpanel')).toContainText('Matériaux de métier');
  await expect(shop.locator('.mpanel')).toContainText('Catalyseur léger');
  await expect(shop.locator('.mpanel')).toContainText('Sert en : Forge');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/12-town-materials.png` });
  await shop.locator('.ftab[data-tab="professions"]').click();
  await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  // The queue is not played to its end here (its casts, products and rolls are unit-covered: tests/unit/crafting.test.ts « spends the reagents across partial
  // stacks… », « is added from anywhere, waits away from the Town, and plays when the window is open, which stays open while a cast runs »): the Town is closed by hand.
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'closeShop' }));
  await expect(shop).toBeHidden({ timeout: 30_000 });
  await expect(trade.locator('.treagents')).toContainText('Brassards en cuivre');
  // The spellbook's professions tab lists the crafts too (Smelting with the Mining's bar).
  await page.keyboard.press('k');
  const book = page.locator('#wSpell');
  await expect(book).toBeVisible();
  await book.locator('.ftab', { hasText: 'Métiers' }).click();
  await expect(book).toContainText('Forge');
  await expect(book).toContainText('Fonderie');
  await expect(book).toContainText('Minage');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/12-spellbook-crafts.png` });
  await closeOpen(page);
  expect(errors).toEqual([]);
});
