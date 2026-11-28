import { expect } from '@playwright/test';
import { setSpeed, closeOpen, SHOTS, type Ctx } from '../fixture.ts';

export async function actionBarAndSpellbook(ctx: Ctx): Promise<void> {
  const { page } = ctx;
  // The action bar shows only what the hero can cast, left to right: no greyed slot, a priority number on each shown one, the
  // empty wells after them (a drop target while a real slot is free). A click picks one up (it glows) and a second one swaps
  // the line with the empty well (a free real slot: the save's bar changes), Escape drops it, a right click empties it. A
  // level-1 hero has one or two lines to cast, the rest of the ten wells are empty.
  // (The sim is frozen while the UI is read: what the playthrough measures later, the gear's wear, is not the bar's.)
  await setSpeed(page, 0);
  const cells = page.locator('#abar .slot.rot:not(.empty)');
  const nShown = await cells.count();
  expect(nShown).toBeGreaterThan(0);
  await expect(page.locator('#abar .slot.locked')).toHaveCount(0);
  await expect(page.locator('#abar .slot .pri')).toHaveCount(nShown);
  await expect(page.locator('#abar .slot .pri').first()).toHaveText('1');
  await expect(page.locator('#abar .slot .pri').last()).toHaveText(String(nShown));
  await expect(page.locator('#abar .slot.rot.empty')).toHaveCount(10 - nShown);
  // The wells are the first ones: the shown cells come before the empty ones.
  expect(await page.locator('#abar .slot.rot').evaluateAll((els) => els.map((e) => e.classList.contains('empty')))).toEqual(
    Array.from({ length: 10 }, (_, i) => i >= nShown),
  );
  // No native title: the spell tooltip draws the numbers (ui/spell-tip.ts).
  expect(await cells.first().getAttribute('title')).toBeNull();
  const slotName = (i: number) => cells.nth(i).getAttribute('data-spell');
  const realSlot = async (i: number) => Number(await cells.nth(i).getAttribute('data-slot'));
  const name0 = await slotName(0);
  const real0 = await realSlot(0);
  expect(name0).toBeTruthy();
  const wells = page.locator('#abar .slot.rot.empty[data-slot]');
  const target = Number(await wells.first().getAttribute('data-slot'));
  expect(target).not.toBe(real0);
  await cells.nth(0).click();
  await expect(page.locator('#abar .slot.picked')).toHaveCount(1);
  await closeOpen(page);
  await expect(page.locator('#abar .slot.picked')).toHaveCount(0);
  await cells.nth(0).click();
  await wells.first().click();
  await expect(page.locator('#abar .slot.picked')).toHaveCount(0);
  // (A free well may hold a line that is hidden now, an unlearned one: the swap moves it to the old slot.)
  await expect.poll(() => page.evaluate((y) => (window as any).__ga.game.player.bar?.[y] ?? null, target)).toBe(name0);
  // The cell stays first on the bar, now on its new real slot.
  expect(await slotName(0)).toBe(name0);
  expect(await realSlot(0)).toBe(target);
  // The spellbook (K, or P): the class's lines, eleven to a page, the foot strip on the twelfth slot, the pager under it; « Retirer » takes a line off the bar (its slot becomes a free
  // well), « Placer » picks it up for the next click on a slot.
  await page.keyboard.press('k');
  const book = page.locator('#wSpell');
  await expect(book).toBeVisible();
  await expect(book).toHaveClass(/\bsframed\b/);
  await expect(book.locator('.ftitle')).toHaveText('Livre de sorts');
  expect(await book.locator('.brow').count()).toBeGreaterThan(3);
  expect(await book.locator('.brow').count()).toBeLessThanOrEqual(12);
  await expect(book.locator('.brot')).toContainText('Rotation');
  // Three tabs in the stone band: the spells, the class's posture (the mage's armor) and the professions.
  await expect(book.locator('.ftab')).toHaveText(['Sorts', 'Armure', 'Métiers']);
  await expect(book.locator('.ftab.on')).toHaveText('Sorts');
  // The posture lines are on their own tab; each row says what it is for.
  await expect(book.locator('.brow[data-spell="Frost Armor"]')).toHaveCount(0);
  await expect(book.locator('.brow .btag').first()).toContainText(/Rotation|Hors combat|Sur la route/);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/spellbook.png` });
  const onBar = book.locator('.brow.onbar').first();
  const slot0 = Number(await onBar.locator('[data-book="remove"]').getAttribute('data-slot'));
  const lineName = await onBar.getAttribute('data-spell');
  await onBar.locator('[data-book="remove"]').click();
  await expect.poll(() => page.evaluate((s) => (window as any).__ga.game.player.bar[s], slot0)).toBeNull();
  await expect(page.locator(`#abar .slot.rot.empty[data-slot="${slot0}"]`)).toHaveCount(1);
  const placed = book.locator(`.brow[data-spell="${lineName}"]`).first();
  await placed.locator('[data-book="place"]').click();
  await expect(page.locator('#abar .slot.armed').first()).toBeVisible();
  await page.locator(`#abar .slot.rot.empty[data-slot="${slot0}"]`).click();
  await expect.poll(() => page.evaluate((s) => (window as any).__ga.game.player.bar[s], slot0)).not.toBeNull();
  // A right click on a slot empties it.
  const lastReal = await realSlot((await cells.count()) - 1);
  await cells.last().click({ button: 'right' });
  await expect.poll(() => page.evaluate((s) => (window as any).__ga.game.player.bar[s], lastReal)).toBeNull();
  await closeOpen(page);
  await expect(book).toBeHidden();
  // Back to the spec's own bar (the rotation the rest of the playthrough fights with): the save's bar is the default again.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.bar = null;
    g.touch('save', 'hud');
  });
  await expect.poll(() => realSlot(0)).toBe(real0);
  ctx.cells = cells;
  ctx.book = book;
}
