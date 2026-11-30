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
  // The spellbook (K, or P): a grid of learned spells, twelve to a page, two columns; the foot strip under it, the pager at the
  // very bottom. A spell is dragged onto the bar (a click on it, then on a slot, still works), a slot dragged off the bar empties it.
  await page.keyboard.press('k');
  const book = page.locator('#wSpell');
  await expect(book).toBeVisible();
  await expect(book).toHaveClass(/\bsframed\b/);
  await expect(book.locator('.ftitle')).toHaveText('Livre de sorts');
  const bcells = book.locator('.bcell');
  expect(await bcells.count()).toBeGreaterThan(1);
  expect(await bcells.count()).toBeLessThanOrEqual(12);
  // Learned spells only: no greyed cell, no « Placer » / « Retirer » button, no rotation strip.
  await expect(book.locator('.bcell.locked')).toHaveCount(0);
  await expect(book.locator('[data-book="place"], [data-book="remove"], .brot')).toHaveCount(0);
  // The tabs in the stone band: « Général » first, « Métiers » last; the tree tabs (icons) only for lines the world files under a tree.
  const tabNames = await book.locator('.ftab').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()));
  expect(tabNames[0]).toBe('Général');
  expect(tabNames[tabNames.length - 1]).toBe('Métiers');
  await expect(book.locator('.ftab.on')).toHaveText('Général');
  const treeLines = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return (g.content.classSpells[g.player.cls].lines as { tree?: number }[]).filter((l) => l.tree !== undefined).length;
  });
  if (treeLines === 0) await expect(book.locator('.ftab.tree')).toHaveCount(0);
  // The band fits the frame's tabs area (at 1152, the narrowest screen).
  const band = await book.locator('.ftabs').boundingBox();
  const area = await book.locator('.bhead').boundingBox();
  expect(band && area && band.x + band.width <= area.x + area.width + 1).toBe(true);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/spellbook.png` });

  // The foot's left text and its right buttons (a mage's armor) never overlap.
  const footL = await book.locator('.bfoot').boundingBox();
  const footR = await book.locator('.bfoot-b').boundingBox();
  if (footL && footR) expect(footL.x + footL.width).toBeLessThanOrEqual(footR.x + 1);

  const barOf = () => page.evaluate(() => [...((window as any).__ga.game.player.bar ?? [])] as (string | null)[]);
  const dragTo = async (from: { x: number; y: number }, to: { x: number; y: number }, shot?: string) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 12, from.y + 12, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 8 });
    if (shot) await page.screenshot({ path: `${SHOTS}/${shot}` });
    await page.mouse.up();
  };
  const centre = async (loc: ReturnType<typeof page.locator>) => {
    const b = (await loc.boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const rotationCells = book.locator('.bcell[data-pick]');
  // A cell dragged from the book to an empty well: the slot holds the line. A free real slot is the well's own index.
  // Take a rotation cell off the bar when there is one.
  let off = book.locator('.bcell[data-pick]:not(.onbar)').first();
  if (!(await off.count())) {
    // Every rotation spell is on the bar already: drag the last slot off, then it is the cell to drop back.
    const last = cells.last();
    const lastSlot = Number(await last.getAttribute('data-slot'));
    await dragTo(await centre(last), { x: 20, y: 300 });
    await expect.poll(async () => (await barOf())[lastSlot]).toBeNull();
    off = book.locator('.bcell[data-pick]:not(.onbar)').first();
  }
  const offLine = (await off.getAttribute('data-pick'))!;
  const well = page.locator('#abar .slot.rot.empty[data-slot]').first();
  const wellSlot = Number(await well.getAttribute('data-slot'));
  await dragTo(await centre(off), await centre(well), 'spellbook-drag.png');
  await expect.poll(async () => (await barOf())[wellSlot]).toBe(offLine);
  // The click that ended the drag is swallowed once: nothing is picked up; a click right after still picks.
  await expect(page.locator('#abar .slot.picked')).toHaveCount(0);
  await expect(book.locator('.bcell.picked')).toHaveCount(0);
  await rotationCells.first().click();
  await expect(book.locator('.bcell.picked')).toHaveCount(1);
  await rotationCells.first().click({ button: 'right' });
  await expect(book.locator('.bcell.picked')).toHaveCount(0);

  // A slot dragged onto another swaps them (a level-1 hero has one line: its neighbour is then a free well).
  const shown = page.locator('#abar .slot.rot:not(.empty)');
  const sa = Number(await shown.nth(0).getAttribute('data-slot'));
  const other = (await shown.count()) > 1 ? shown.nth(1) : page.locator('#abar .slot.rot.empty[data-slot]').first();
  const sb = Number(await other.getAttribute('data-slot'));
  const [la, lb] = [(await barOf())[sa], (await barOf())[sb]];
  await dragTo(await centre(shown.nth(0)), await centre(page.locator(`#abar .slot[data-slot="${sb}"]`)));
  await expect.poll(async () => (await barOf())[sa]).toBe(lb);
  expect((await barOf())[sb]).toBe(la);

  // Escape mid-drag changes nothing.
  const before = await barOf();
  const s0 = await centre(shown.nth(0));
  await page.mouse.move(s0.x, s0.y);
  await page.mouse.down();
  await page.mouse.move(s0.x + 14, s0.y + 40, { steps: 4 });
  await expect(page.locator('img.sdrag')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('img.sdrag')).toHaveCount(0);
  await page.mouse.up();
  expect(await barOf()).toEqual(before);
  await expect(book).toBeVisible();

  // Every slot dragged off the bar (to the scene) empties it: the foot says so; refilling by cell click then slot click is the undo.
  // (The bar's array may hold lines the hero does not show yet: only the shown slots are emptied and refilled.)
  const filled = await shown.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-slot'))));
  const saved = await barOf();
  for (const i of filled) {
    const slot = page.locator(`#abar .slot.rot:not(.empty)[data-slot="${i}"]`);
    await dragTo(await centre(slot), { x: 20, y: 300 });
    await expect.poll(async () => (await barOf())[i]).toBeNull();
  }
  await expect(book.locator('.bfoot')).toContainText('Barre vide');
  for (const i of filled) {
    await book.locator(`.bcell[data-pick="${saved[i]}"]`).click();
    await expect(book.locator('.bfoot')).toContainText('Clique un emplacement');
    await page.locator('#abar .slot.rot.empty[data-slot]').first().click();
    await expect.poll(async () => (await barOf()).includes(saved[i])).toBe(true);
  }
  const after = await barOf();
  for (const i of filled) expect(after).toContain(saved[i]);
  await expect(book.locator('.bfoot')).not.toContainText('Barre vide');
  // A right click on a bar slot empties it.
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
