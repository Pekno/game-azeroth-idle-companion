import { test, expect } from '@playwright/test';
import { watchErrors, boot, brewSave, inZone, setSpeed, onStage, SHOTS, modelStacks, closeOpen } from './playthrough/fixture.ts';

test('Alchemy and the timed buffs: the trade tab, the emissary’s food, the sheet’s option, and a dungeon entered under an elixir and a Sunfruit', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': brewSave() });
  await inZone(page);
  await setSpeed(page, 8);
  const GIANTS = 'item:9206';
  const SUNFRUIT = 'item:13810';
  const count = (id: string) => page.evaluate((i) => (window as any).__ga.game.player.bag.filter((x: any) => x.id === i).reduce((n: number, x: any) => n + (x.count ?? 1), 0), id);

  // The night: the Town opens, the emissary's food is under « Biens », bought by the lot of five.
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 1);
  await shop.locator('.ftabs .ftab[data-tab="emissary"]').click();
  const panel = shop.locator('.qscroll.tbody .mpanel');
  await expect(panel).toContainText('te salue');
  expect(await panel.locator('.tsec').allTextContents()).toContain('Biens');
  const food = panel.locator('.rrow', { hasText: 'Blessed Sunfruit' }).first();
  await expect(food).toContainText('Dès Révéré');
  await expect(food).toContainText('5 par lot');
  await expect(food).toContainText('+10 Force pendant 10 min');
  await expect(food).toContainText('1 933 points de vie');
  await expect(panel.locator('.rrow', { hasText: 'Enriched Manna Biscuit' })).toContainText('Dès Amical');
  await food.scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/14-emissary-food.png` });
  await food.locator('[data-act="buyFood"]').click();
  await expect(page.locator('#chat')).toContainText('Tu achètes [Blessed Sunfruit] ×5');
  expect(await count(SUNFRUIT)).toBe(5);
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'closeShop' }));
  await expect(shop).toBeHidden({ timeout: 30_000 });

  // An elixir in the bag too (the hero would find or brew one); the card of the Sunfruit has a real « Utiliser » button.
  await page.evaluate((id) => {
    const g = (window as any).__ga.game;
    g.player.bag.push({ ...structuredClone(g.content.items[id]), id, count: 2 });
    g.touch('inventory');
  }, GIANTS);

  // The trade window (T): Alchemy's tab, a list of potions under « Potions », the cost in vials and herbs.
  await setSpeed(page, 0);
  const trade = page.locator('#wTrade');
  await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  await expect(trade.locator('.ftabs .ftab')).toHaveText(['Alchimie']);
  await expect(trade.locator('.ftitle')).toHaveText('Alchimie');
  await expect(trade.locator('.thead')).toContainText('150/225');
  await expect(trade.locator('.tlist .tsec').first()).toHaveText('Potions');
  const lion = trade.locator('[data-tsel="recipe:2329"]');
  await expect(lion).toContainText("Elixir of Lion's Strength");
  await lion.click();
  await expect(trade.locator('.treagents')).toContainText('Réactifs');
  await expect(trade.locator('.treagents')).toContainText('Empty Vial');
  await expect(trade.locator('.tdetail')).toContainText('Utiliser : +4 Force pendant 1 h');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/14-trade-alchemy.png` });
  await page.keyboard.press('t');
  await expect(trade).toBeHidden();

  // The character sheet: « Boire les élixirs en donjon », on; a click turns it off and on again.
  await page.keyboard.press('c');
  const sheet = page.locator('#wChar');
  const opt = sheet.locator('[data-act="autoBuffs"]');
  await expect(opt).toContainText('Boire les élixirs en donjon');
  expect(await page.evaluate(() => (window as any).__ga.game.player.autoBuffs)).toBe(true);
  for (const [what, bottom, top] of await modelStacks(page, '#wChar')) expect(bottom, what).toBeLessThanOrEqual(top + 0.5);
  await page.screenshot({ path: `${SHOTS}/14-sheet-buffs.png` });
  await opt.click();
  expect(await page.evaluate(() => (window as any).__ga.game.player.autoBuffs)).toBe(false);
  await opt.click();
  expect(await page.evaluate(() => (window as any).__ga.game.player.autoBuffs)).toBe(true);
  await closeOpen(page);

  // The random dungeon, accepted as it pops: the hero drinks their Giants and Sunfruit as it starts, and the buff frame shows them with their timers.
  await setSpeed(page, 8);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.dispatch({ type: 'startQueue', roles: [g.hero.role], random: true, dungeons: [] });
  });
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.queue?.phase === 'prop' && !g.queue.meReady) g.dispatch({ type: 'acceptProposal' });
    return g.mode;
  }), { timeout: 90_000, intervals: [20] }).toBe('dungeon');
  await setSpeed(page, 1);
  await expect(page.locator('#chat')).toContainText('Tu bois');
  await expect(page.locator('#chat')).toContainText('avant le donjon');
  expect(await count(GIANTS)).toBe(1);
  expect(await count(SUNFRUIT)).toBe(4);
  const icons = page.locator('#buffs .bf');
  await expect(icons.locator('..').locator(`[data-aura="11405"]`)).toBeVisible();
  await expect(page.locator('#buffs [data-aura="18125"]')).toBeVisible();
  expect(await icons.count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#buffs [data-aura="11405"] .bt')).toHaveText(/^(1 h|60 m|59 m)$/);
  await expect(page.locator('#buffs [data-aura="18125"] .bt')).toHaveText(/^(10|9) m$/);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/14-buffs-dungeon.png` });
  expect(errors).toEqual([]);
});
