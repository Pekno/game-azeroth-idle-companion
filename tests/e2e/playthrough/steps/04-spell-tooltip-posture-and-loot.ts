import { expect } from '@playwright/test';
import { SHOTS, closeOpen, setSpeed, type Ctx, need } from '../fixture.ts';

export async function spellTooltipPostureAndLoot(ctx: Ctx): Promise<void> {
  const { page, cells, book, road, chat } = need(ctx, 'cells', 'book', 'road', 'chat');
  // The spell tooltip (hover or focus on a bar slot or a book row): the name and rank, what it costs and does at the hero's
  // own stats, its crit chance, when the fight plays it and its place on the bar; the browser's own title is gone.
  await cells.nth(0).hover();
  const tip = page.locator('#tip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Rotation : priorité 1');
  await expect(tip).toContainText('En combat :');
  await expect(tip).toContainText(/Inflige|Rend|points/);
  await page.mouse.move(5, 5);
  await expect(tip).toBeHidden();
  // A line the fight plays and the rest plays too: both conditions are said (Evocation, a mage's: « En combat » by the mana
  // and « Hors combat » to restore it before the next fight). It is found through the pages.
  // (The book lists learned spells only and the hero is level 1: Evocation is learned for the look, and forgotten after.)
  const evoId = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const id = g.content.classSpells[g.player.cls].lines.find((l: any) => l.line === 'Evocation').ranks[0].id as string;
    g.player.spells.push(id);
    g.touch('hud', 'party');
    return id;
  });
  await page.keyboard.press('k');
  const evo = book.locator('.bcell[data-spell="Evocation"]');
  for (let i = 0; i < 3 && !(await evo.isVisible()); i++) await book.locator('[data-book="next"]').click();
  await expect(evo).toBeVisible();
  await evo.hover();
  await expect(tip).toContainText('En combat : quand ta mana passe sous');
  await expect(tip).toContainText('Hors combat : quand la mana manque');
  await page.screenshot({ path: `${SHOTS}/spell-tip.png` });
  await page.mouse.move(5, 5);
  await expect(tip).toBeHidden();
  await page.evaluate((id) => {
    const g = (window as any).__ga.game;
    g.player.spells = g.player.spells.filter((x: string) => x !== id);
    g.touch('hud', 'party');
  }, evoId);

  // The posture is a cell of « Général » (the mage's armor): the one in effect is « Active »; a line not learned yet has no cell.
  // The foot says which one, with « Par défaut » (the current choice) and « Aucune » on its right.
  await book.locator('.ftab', { hasText: 'Général' }).click();
  const armor = book.locator('.bcell.posture[data-spell="Frost Armor"]');
  for (let i = 0; i < 3 && !(await armor.isVisible()); i++) await book.locator('[data-book="next"]').click();
  await expect(armor.locator('.bsub')).toHaveText('Active');
  await expect(book.locator('.bcell[data-spell="Mage Armor"]')).toHaveCount(0);
  await expect(book.locator('.bfoot-b button').first()).toHaveText('Choisi');
  await expect(book.locator('.bfoot-b button').last()).toHaveText('Aucune');
  await expect(book.locator('.bfoot')).toContainText('Armure :');
  expect(await page.evaluate(() => (window as any).__ga.game.zone.posture)).toBe('Frost Armor');
  // The posture is a standing aura of the buff frame (Frost Armor's icon, no debuff border).
  await expect(page.locator('#buffs .bf:not(.bd)').first()).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/posture-tab.png` });
  await closeOpen(page);
  await expect(book).toBeHidden();
  await setSpeed(page, 1);

  // The loot window, on the client's loot frame: the group stands at the bodies while the coins and the drops wait to
  // be clicked, the body sparkling and the pointer a purse over it. Its time stretched (as the Town window's below), and two of a
  // world's vendor trash first on the pile (a stack: the frame shows four rows at a time).
  await setSpeed(page, 4);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.phase), { timeout: 60_000, intervals: [20] }).toBe('loot');
  await setSpeed(page, 1);
  const pileRows = await page.evaluate(() => {
    const ga = (window as any).__ga;
    const pile = ga.game.loot;
    pile.dur = 600_000;
    const it = { ...JSON.parse(JSON.stringify(ga.game.content.items['item:3299'])), id: 'item:3299' };
    pile.rows.unshift({ kind: 'item', it, count: 2 });
    ga.game.touch('loot');
    return pile.rows.length as number;
  });
  const lootw = page.locator('#lootw');
  await expect(lootw).toBeVisible();
  await expect(lootw).toHaveClass(/\bltframed\b/);
  await expect(lootw.locator('.ftitle')).toHaveText('Butin');
  await expect(lootw.locator('.lrow')).toHaveCount(Math.min(pileRows, 4));
  await expect(lootw.locator('.lrow[data-lr="0"]')).toContainText('Fractured Canine');
  await expect(lootw.locator('[data-lootall]')).toHaveText('Tout ramasser');
  await expect(page.locator('#purse')).toHaveCount(0);
  const still = await road();
  await page.waitForTimeout(300);
  expect(await road()).toBe(still);
  await page.screenshot({ path: `${SHOTS}/01-zone-loot.png` });
  // The pointer moving over it holds the game, as over the quest giver's frame (« lecture »); away, the game runs on.
  const gameTime = () => page.evaluate(() => (window as any).__ga.game.time as number);
  await lootw.hover();
  await expect(page.locator('#reading')).toBeVisible();
  const lootHeld = await gameTime();
  await page.waitForTimeout(300);
  expect(await gameTime()).toBe(lootHeld);
  await page.mouse.move(5, 5);
  await expect(page.locator('#reading')).toBeHidden();
  await expect.poll(gameTime).toBeGreaterThan(lootHeld);
  // Its × hides it for this pile. Over the body that sparkles the pointer is the client's loot purse, and a right click
  // there brings the window back; off the body the pointer is the gauntlet again.
  await lootw.locator('[data-lootx]').click();
  await expect(lootw).toBeHidden();
  const body = await page.evaluate(() => {
    const sc = document.getElementById('sc') as HTMLCanvasElement;
    const r = sc.getBoundingClientRect();
    const b = (window as any).__ga.lootSpots()[0] as { x: number; y: number; w: number; h: number };
    return { x: r.left + ((b.x + b.w / 2) * r.width) / sc.width, y: r.top + ((b.y + b.h / 2) * r.height) / sc.height };
  });
  const sc = page.locator('#sc');
  const pointer = () => sc.evaluate((el) => getComputedStyle(el).cursor);
  const gauntlet = await pointer();
  await page.mouse.move(body.x, body.y);
  await expect(sc).toHaveClass(/\bloot\b/);
  expect(await pointer()).not.toBe(gauntlet);
  await page.screenshot({ path: `${SHOTS}/01-zone-loot-pointer.png` });
  await page.mouse.click(body.x, body.y, { button: 'right' });
  await expect(lootw).toBeVisible();
  await page.mouse.move(body.x, 8);
  await expect(sc).not.toHaveClass(/\bloot\b/);
  expect(await pointer()).toBe(gauntlet);
  // A click takes a row: the bag grows by one; « Tout ramasser » takes the rest, and the group moves on.
  const bagSize = () => page.evaluate(() => (window as any).__ga.game.player.bag.length as number);
  const bag0 = await bagSize();
  await lootw.locator('[data-lr="0"]').click();
  await expect.poll(bagSize).toBe(bag0 + 1);
  await expect(chat).toContainText('Tu ramasses [Fractured Canine] ×2.');
  await lootw.locator('[data-lootall]').click();
  await expect(lootw).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.loot)).toBeNull();
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.phase), { timeout: 5_000 }).not.toBe('loot');
}
