import { expect, test, type Page } from '@playwright/test';
import { worldPoint } from './playthrough/fixture.ts';

/*
 * Dragging an item (ui/bag-drag.ts). In the bag window, to another cell (the `moveBagItem` command): onto an empty cell, onto
 * another item (they swap), onto a stack of the same item (it tops it up); a release on another window or Escape puts it back,
 * a release on the world asks the client's « Détruire [objet] ? » (#102); a press without a move does nothing (no box).
 * Between the bag and the character window: a worn piece out to a cell (`unequip`), a
 * bag item onto a slot of the doll or anywhere on the character (`equip`), a worn piece onto the bags. The screenshots
 * (32-bag-drag-*) land in test-results/screens/. Any page error fails.
 */

const SHOTS = 'test-results/screens';

async function enter(page: Page): Promise<void> {
  const save = { v: 4, name: 'Testeur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 20, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s));
    sessionStorage.setItem('e2e-seeded', '1');
  }, save);
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  // Nothing moves while the bag is handled.
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

/** The names in the bag's cells for items, in order, '.' for an empty one, over the first `n`. */
const row = (page: Page, n: number) =>
  page.evaluate((k) => {
    const g = (window as any).__ga.game;
    return [...document.querySelectorAll<HTMLElement>('#wBag .bslot[data-cell]')]
      .sort((a, b) => Number(a.dataset.cell) - Number(b.dataset.cell))
      .slice(0, k)
      .map((c) => {
        const it = g.player.bag[Number(c.dataset.bi)];
        return it ? `${it.name}${it.count > 1 ? `×${it.count}` : ''}` : '.';
      });
  }, n);

/** Presses on a cell, moves in steps to another point and releases there. */
async function dragTo(page: Page, from: number, to: { x: number; y: number }, release = true): Promise<void> {
  const a = (await page.locator(`#wBag .bslot[data-cell="${from}"]`).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 3, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  if (release) await page.mouse.up();
}

const centre = async (page: Page, cell: number) => {
  const b = (await page.locator(`#wBag .bslot[data-cell="${cell}"]`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('an item of the bag is dragged to an empty cell, onto another item, onto its own stack; Escape and a release outside put it back', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);

  // Three things in the bag: two stacks of one gray item (the second in a cell of its own) and another item.
  const names = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const gray = Object.values(g.content.items as Record<string, any>).filter((t) => t.quality === 'gray' && (t.stack ?? 1) >= 10 && t.kind !== 'bag');
    const [a, b] = gray;
    g.player.autoEquip = false;
    g.player.bag.length = 0;
    g.player.bag.push({ ...structuredClone(a), count: 3, cell: 0 }, { ...structuredClone(b), cell: 1 }, { ...structuredClone(a), count: 2, cell: 2 });
    g.touch('inventory');
    return { a: a.name as string, b: b.name as string };
  });
  await page.keyboard.press('b');
  const bag = page.locator('#wBag');
  await expect(bag).toBeVisible();
  expect(await row(page, 6)).toEqual([`${names.a}×3`, names.b, `${names.a}×2`, '.', '.', '.']);

  // While it is carried: its icon follows the pointer, its cell is dimmed, the cell under the pointer lit, no tooltip.
  await dragTo(page, 1, await centre(page, 5), false);
  await expect(page.locator('#screen > img.bdrag')).toHaveCount(1);
  await expect(bag.locator('.bslot[data-cell="1"]')).toHaveClass(/\bdragging\b/);
  await expect(bag.locator('.bslot[data-cell="5"]')).toHaveClass(/\bdrop\b/);
  await expect(page.locator('#tip')).toBeHidden();
  const ghost = (await page.locator('#screen > img.bdrag').boundingBox())!;
  const at = await centre(page, 5);
  expect(Math.abs(ghost.x + ghost.width / 2 - at.x)).toBeLessThan(3);
  expect(Math.abs(ghost.y + ghost.height / 2 - at.y)).toBeLessThan(3);
  await page.screenshot({ path: `${SHOTS}/32-bag-drag-carried.png` });

  // Released on the empty cell: it sits there, the others have not moved, and no item was picked by the release.
  await page.mouse.up();
  await expect(page.locator('#screen > img.bdrag')).toHaveCount(0);
  expect(await row(page, 6)).toEqual([`${names.a}×3`, '.', `${names.a}×2`, '.', '.', names.b]);
  await expect(bag.locator('.bslot.picked')).toHaveCount(0);
  await expect(bag.locator('.bslot.dragging, .bslot.drop')).toHaveCount(0);

  // Onto another item: the two swap.
  await dragTo(page, 5, await centre(page, 0));
  expect(await row(page, 6)).toEqual([names.b, '.', `${names.a}×2`, '.', '.', `${names.a}×3`]);

  // Onto a stack of the same item: one stack of five, the cell it came from empty.
  await dragTo(page, 5, await centre(page, 2));
  expect(await row(page, 6)).toEqual([names.b, '.', `${names.a}×5`, '.', '.', '.']);
  expect(await page.evaluate(() => (window as any).__ga.game.player.bag.length)).toBe(2);

  // Escape while carrying puts it back (and doesn't open the Game Menu); so does a release outside the bag.
  await dragTo(page, 0, await centre(page, 4), false);
  await page.keyboard.press('Escape');
  await expect(page.locator('#screen > img.bdrag')).toHaveCount(0);
  await expect(page.locator('#gamemenu')).toBeHidden();
  await page.mouse.up();
  expect(await row(page, 6)).toEqual([names.b, '.', `${names.a}×5`, '.', '.', '.']);
  const tracker = (await page.locator('#tracker').boundingBox())!;
  await dragTo(page, 0, { x: tracker.x + 10, y: tracker.y + 10 });
  expect(await row(page, 6)).toEqual([names.b, '.', `${names.a}×5`, '.', '.', '.']);
  await expect(page.locator('#confirmPop')).toBeHidden();

  // A press without a move does nothing (#102: no box, as the client): the right click acts, the tooltip says the rest.
  await bag.locator('.bslot[data-cell="0"]').click();
  await expect(bag.locator('.bdet')).toHaveCount(0);
  await expect(bag.locator('.bslot.picked')).toHaveCount(0);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/32-bag-drag-moved.png` });

  // Released on the world (the scene), the client's « Détruire [objet] ? »: « Non » keeps it, Escape too, « Oui » destroys it.
  const world = await worldPoint(page);
  const pop = page.locator('#confirmPop');
  await dragTo(page, 2, world);
  await expect(pop).toBeVisible();
  await expect(pop).toContainText(`Détruire [${names.a}] ×5 ?`);
  await page.screenshot({ path: `${SHOTS}/32-bag-drag-destroy.png` });
  await pop.getByRole('button', { name: 'Non' }).click();
  await expect(pop).toBeHidden();
  expect(await row(page, 6)).toEqual([names.b, '.', `${names.a}×5`, '.', '.', '.']);
  await dragTo(page, 2, world);
  await expect(pop).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(page.locator('#gamemenu')).toBeHidden();
  await dragTo(page, 2, world);
  await pop.getByRole('button', { name: 'Oui' }).click();
  await expect(pop).toBeHidden();
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await expect.poll(() => row(page, 6)).toEqual([names.b, '.', '.', '.', '.', '.']);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect(page.locator('#chat')).toContainText(`Tu détruis [${names.a}] ×5.`);
  expect(errors).toEqual([]);
});

test('gear is dragged out of the character window into the bag and back: onto a cell, onto its slot, onto the character, onto the bags', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.autoEquip = false;
    g.player.bag.length = 0;
    g.touch('inventory');
  });
  const worn = (slot: string) => page.evaluate((k) => ((window as any).__ga.game.player.equipment[k]?.name ?? null) as string | null, slot);
  const weapon = (await worn('weapon'))!;
  expect(weapon).toBeTruthy();
  await page.keyboard.press('c');
  await page.keyboard.press('b');
  const doll = page.locator('#wChar');
  const bag = page.locator('#wBag');
  await expect(doll).toBeVisible();
  await expect(bag).toBeVisible();
  const slot = (k: string) => doll.locator(`.dslot[data-slot="${k}"]`);
  const middle = async (sel: ReturnType<typeof slot>) => {
    const b = (await sel.boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  /** Presses on an element, moves in steps to a point and releases there. */
  const drag = async (from: ReturnType<typeof slot>, to: { x: number; y: number }, release = true) => {
    const a = await middle(from);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 8, a.y + 3, { steps: 2 });
    await page.mouse.move(to.x, to.y, { steps: 8 });
    if (release) await page.mouse.up();
  };

  // The weapon, carried out of the doll: its slot dimmed, the cell under the pointer lit.
  await drag(slot('weapon'), await centre(page, 5), false);
  await expect(page.locator('#screen > img.bdrag')).toHaveCount(1);
  await expect(slot('weapon')).toHaveClass(/\bdragging\b/);
  await expect(bag.locator('.bslot[data-cell="5"]')).toHaveClass(/\bdrop\b/);
  await page.screenshot({ path: `${SHOTS}/32-bag-drag-gear.png` });
  // Released on the cell: taken off, and sitting there.
  await page.mouse.up();
  expect(await worn('weapon')).toBeNull();
  await expect(slot('weapon')).toHaveClass(/\bempty\b/);
  expect((await row(page, 6))[5]).toBe(weapon);
  await expect(page.locator('#chat')).toContainText(`Tu retires [${weapon}]`);

  // Back onto its slot: worn again, the cell empty.
  await drag(bag.locator('.bslot[data-cell="5"]'), await middle(slot('weapon')));
  expect(await worn('weapon')).toBe(weapon);
  expect(await row(page, 6)).toEqual(['.', '.', '.', '.', '.', '.']);

  // Onto a slot it doesn't go in: it stays in the bag, and the chat says why.
  await drag(slot('weapon'), await centre(page, 2));
  await drag(bag.locator('.bslot[data-cell="2"]'), await middle(slot('head')));
  expect(await worn('weapon')).toBeNull();
  expect((await row(page, 3))[2]).toBe(weapon);
  await expect(page.locator('#chat')).toContainText('Cet objet ne va pas dans cet emplacement.');

  // Dropped anywhere on the character: put on where it goes.
  const frame = (await doll.boundingBox())!;
  await drag(bag.locator('.bslot[data-cell="2"]'), { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 });
  expect(await worn('weapon')).toBe(weapon);

  // A worn piece dropped on the bags, not on a cell (the backpack's title): into the first free cell.
  const title = (await bag.locator('.bframe .btitle').first().boundingBox())!;
  await drag(slot('weapon'), { x: title.x + title.width / 2, y: title.y + title.height / 2 });
  expect(await worn('weapon')).toBeNull();
  expect((await row(page, 1))[0]).toBe(weapon);

  // Released outside both windows: the piece stays on.
  const shirt = await worn('shirt');
  expect(shirt).toBeTruthy();
  const scr = (await page.locator('#screen').boundingBox())!;
  await drag(slot('shirt'), { x: scr.x + scr.width / 2, y: scr.y + 30 });
  expect(await worn('shirt')).toBe(shirt);
  await expect(page.locator('#screen > img.bdrag')).toHaveCount(0);
  await expect(page.locator('.dslot.dragging, .dslot.drop, .bslot.dragging, .bslot.drop')).toHaveCount(0);
  expect(errors).toEqual([]);
});
