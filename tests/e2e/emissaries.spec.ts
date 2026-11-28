import { test, expect } from '@playwright/test';
import { watchErrors, boot, dawnSave, inZone, setSpeed, onStage, SHOTS, thoriumSave } from './playthrough/fixture.ts';

test('the Argent Dawn’s emissary: its recipes, the turn-ins, the Naxxramas door and the goods, in that order, and the tab scrolls', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': dawnSave() });
  await inZone(page);
  await setSpeed(page, 8);
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 1);
  // A new rank opened a recipe the hero can use and pay: the emissary's tab carries the gold dot of its news.
  const tab = shop.locator('.ftabs .ftab[data-tab="emissary"]');
  await expect(tab.locator('.tdot.gold')).toHaveCount(1);
  await tab.click();
  await expect(tab).toHaveClass(/\bon\b/);
  const panel = shop.locator('.qscroll.tbody .mpanel');
  await expect(panel).toContainText('te salue');
  // The sections, in their order.
  expect(await panel.locator('.tsec').allTextContents()).toEqual(['Recettes', 'Remises de matériaux', 'Armures', 'Portes des raids', 'Biens']);
  const buys = panel.locator('[data-act="buyRecipe"]');
  const total = await buys.count();
  expect(total).toBeGreaterThanOrEqual(8);
  // A recipe of a craft the hero holds is buyable at their rank; one past their rank, or of a craft they don't have, is greyed with the reason.
  let enabled = 0;
  let reasons = 0;
  for (let i = 0; i < total; i++) {
    if (await buys.nth(i).isEnabled()) enabled++;
    else if (/Il faut être|Il te faut/.test((await buys.nth(i).getAttribute('title')) ?? '')) reasons++;
  }
  expect(enabled).toBeGreaterThan(0);
  expect(reasons).toBeGreaterThan(0);
  await expect(panel).toContainText('Il te faut Forge.');
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/13-emissary-recipes.png` });

  // The tier 3 pieces of the hero's class (sim/exchange.ts): a row a piece, its token and materials, « Échanger ».
  const armour = panel.locator('.rrow', { has: page.locator('[data-act="exchange"]') });
  expect(await armour.count()).toBeGreaterThanOrEqual(1);
  await armour.first().scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/13-emissary-armour.png` });

  // The door: its row below the turn-ins, with its price at Revered; scrolled into view and photographed.
  const door = panel.locator('.rrow', { hasText: 'Harmonisation : Naxxramas' });
  await expect(door).toContainText('30 po');
  await expect(door.locator('[data-act="buyAttunement"]')).toBeVisible();
  await door.scrollIntoViewIfNeeded();
  expect(await shop.locator('.qscroll.tbody').evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/13-emissary-naxx.png` });

  // Setting the materials aside is the player's choice, off by default: the button says so and turns it on, for this faction.
  const keep = panel.locator('.rrow', { hasText: 'Mettre de côté' });
  await expect(keep).toContainText('Mettre de côté : non');
  await keep.locator('[data-act="keepFor"]').click();
  await expect(panel.locator('.rrow', { hasText: 'Mettre de côté' })).toContainText('Mettre de côté : oui');
  await expect(panel.locator('[data-act="keepFor"]')).toHaveText('Ne plus garder');
  expect(await page.evaluate(() => (window as any).__ga.game.player.keepFor)).toEqual(['faction:529']);
  await panel.locator('.rrow', { hasText: 'Mettre de côté' }).scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/13-emissary-keep.png` });

  // A purchase: the recipe item goes to the bag, once each; « Apprendre » is a real button on it.
  await shop.locator('.qscroll.tbody').evaluate((e) => (e.scrollTop = 0));
  const buyable = panel.locator('[data-act="buyRecipe"]:not([disabled])').first();
  const item = (await buyable.getAttribute('data-item'))!;
  await buyable.click();
  await expect(page.locator('#chat')).toContainText('à l’émissaire');
  expect(await page.evaluate((id) => (window as any).__ga.game.player.bag.some((i: any) => i.id === id), item)).toBe(true);
  await expect(panel.locator(`[data-act="buyRecipe"][data-item="${item}"]`)).toBeDisabled();
  await expect(panel.locator(`[data-act="buyRecipe"][data-item="${item}"]`)).toHaveAttribute('title', /déjà/);
  expect(errors).toEqual([]);
});

test('the Thorium Brotherhood’s emissary: more than twenty rows, and the page scrolls cleanly to its last', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': thoriumSave() });
  await inZone(page);
  await setSpeed(page, 8);
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 1);
  await shop.locator('.ftabs .ftab[data-tab="emissary"]').click();
  await expect(shop.locator('.ftabs .ftab[data-tab="emissary"]')).toHaveClass(/\bon\b/);
  const body = shop.locator('.qscroll.tbody');
  expect(await body.locator('.rrow').count()).toBeGreaterThan(20);
  const m = await body.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
  expect(m.sh).toBeGreaterThan(m.ch * 2);
  // Scrolled to the end, the last row is whole inside the box.
  await body.evaluate((e) => (e.scrollTop = e.scrollHeight));
  const fit = await body.evaluate((e) => {
    const last = e.querySelector('.mpanel')!.lastElementChild as HTMLElement;
    const r = last.getBoundingClientRect();
    const b = e.getBoundingClientRect();
    return { top: r.top >= b.top - 1, bottom: r.bottom <= b.bottom + 1 };
  });
  expect(fit).toEqual({ top: true, bottom: true });
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/13-emissary-thorium-end.png` });
  await body.evaluate((e) => (e.scrollTop = 0));
  await page.screenshot({ path: `${SHOTS}/13-emissary-thorium.png` });
  expect(errors).toEqual([]);
});
