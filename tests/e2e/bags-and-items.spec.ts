import { test, expect } from '@playwright/test';
import { watchErrors, boot, bagSave, inZone, setSpeed, onStage, SHOTS, bagWindowFits, screenBoxes, closeOpen } from './playthrough/fixture.ts';

test('the bags: the vendor’s news opens the Town on his tab, a purchase wears the bag, the bag window stacks a frame a bag', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': bagSave() });
  await inZone(page);
  const chat = page.locator('#chat');
  const worn = () => page.evaluate(() => (window as any).__ga.game.player.bags.map((b: any) => (b ? b.name : null)) as Array<string | null>);
  const gold = () => page.evaluate(() => (window as any).__ga.game.player.gold as number);

  // The first night with 5 pa and an empty bag slot: the vendor has news, the Town window opens on his tab with a gold dot,
  // and the tab says what is new (the biggest bag the hero can pay).
  expect(await worn()).toEqual([null, null, null, null]);
  await setSpeed(page, 8);
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 90_000 });
  await setSpeed(page, 1);
  const tab = (t: string) => shop.locator(`.ftabs .ftab[data-tab="${t}"]`);
  await expect(shop.locator('.ftabs .ftab')).toHaveCount(6); // the home town's own pages (#502): no registrar, quartermaster or dummy outside a capital, and no Émissaire where no faction quartermaster stands (#516)
  await expect(tab('emissary')).toHaveCount(0);
  await expect(tab('merchant')).toHaveClass(/\bon\b/);
  await expect(tab('merchant').locator('.tdot.gold')).toHaveCount(1);
  await expect(tab('merchant')).toHaveAttribute('title', 'Aucun sac · Nouveau : Sac lourd marron');
  await expect(tab('inn').locator('.tdot')).toHaveCount(0);

  // His bags, fewest cells first, a row each: the pill says what the bag adds, the biggest is out of reach (its reason in its
  // tooltip and said under it), and the icon's tooltip is the item's.
  const vendor = shop.locator('.qscroll.tbody .mpanel');
  await expect(vendor).toContainText('Des potions et des sacs pour la route ?');
  const bagRows = vendor.locator('.rrow', { has: page.locator('[data-act="buyBag"]') });
  await expect(bagRows).toHaveCount(4);
  await expect(bagRows.locator('.sname')).toHaveText([/Petite sacoche marron/, /Sacoche marron en cuir/, /Sac lourd marron/, /Grand sac brun/]);
  // Above the bags, the potions he sells (one healing and one mana tier: the world's sold ones), under their heading; « Sacs » and the night's bag.
  await expect(vendor.locator('.tsec')).toHaveText(['Potions', 'Sacs', 'Matériaux de métier']);
  await expect(vendor.locator('.rrow', { has: page.locator('[data-act="buy"]') }).locator('.sname')).toHaveText([/Potion de soins inférieure/]);
  await expect(vendor.locator('[data-act="autoBag"] .cbx')).not.toHaveClass(/\bon\b/);
  const buy = (id: string) => vendor.locator(`[data-act="buyBag"][data-item="${id}"]`);
  const row = (id: string) => vendor.locator('.rrow', { has: page.locator(`[data-act="buyBag"][data-item="${id}"]`) });
  const POUCH = 'item:4496';
  const SATCHEL = 'item:4498';
  const HEAVY = 'item:4497';
  const HUGE = 'item:4499';
  await expect(bagRows.first()).toContainText('6 emplacements · +6');
  await expect(bagRows.first()).toContainText('Va dans un emplacement libre.');
  await expect(buy(HEAVY)).toBeEnabled();
  await expect(buy(HUGE)).toBeDisabled();
  await expect(buy(HUGE)).toHaveAttribute('title', 'Il te faut 10 po.');
  await expect(row(HUGE).locator('.rwhy')).toHaveText('Il te faut 10 po.');
  await vendor.locator(`[data-mtip="${POUCH}"]`).hover();
  await expect(page.locator('#tip')).toContainText('Sac de 6 emplacements');
  await expect(page.locator('#tip')).toContainText('Ajoute 6 emplacements');
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-merchant.png` });

  // A purchase wears the bag at once (the chat says it), in the first free slot; the bag window then has two frames: the
  // backpack's and the bag's, whose icon is round in the ring.
  await buy(HEAVY).click();
  await expect(chat).toContainText('Tu achètes [Sac lourd marron]');
  await expect(chat).toContainText('Tu équipes [Sac lourd marron] : +10 emplacements');
  expect(await worn()).toEqual(['Sac lourd marron', null, null, null]);
  expect(await gold()).toBe(30_000);
  await page.keyboard.press('b');
  const bag = page.locator('#wBag');
  await expect(bag).toBeVisible();
  await expect(bag.locator('.bframe .btitle')).toHaveText(['Sac à dos', 'Sac lourd marron']);
  await expect(bag.locator('.bframe .bring img')).toHaveCount(1);
  /** The cells the bags have for the bag's items: the backpack's 16 and the bags', less the stone's and the supplies'. */
  const cells = async () => {
    const [road, extra] = await Promise.all([
      bag.locator('[data-road]').count(),
      page.evaluate(() => (window as any).__ga.game.player.bags.reduce((n: number, b: any) => n + (b?.slots ?? 0), 0) as number),
    ]);
    return 16 + extra - road;
  };
  await expect(bag.locator('[data-bi]')).toHaveCount(await cells());
  // Nothing picked: no box and no text under the bags; the free slots are on the backpack's button, as the client writes them.
  await expect(bag.locator('.bdet')).toHaveCount(0);
  const free = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return document.querySelectorAll('#wBag [data-bi]').length - g.player.bag.length;
  });
  await expect(page.locator('#bagbar .bagpack .bfree')).toHaveText(`(${free})`);
  // The main menu bar's bag strip, under the window: the worn bag's icon (its item tooltip), three empty slots (where to find a bag).
  const strip = page.locator('#bagbar');
  await expect(strip.locator('.bsl[data-bag]')).toHaveCount(1);
  await expect(strip.locator('.bsl.empty')).toHaveCount(3);
  await strip.locator('.bsl[data-bag="0"]').hover();
  await expect(page.locator('#tip')).toContainText('Sac lourd marron');
  await expect(page.locator('#tip')).toContainText('Sac de 10 emplacements');
  await strip.locator('.bsl.empty').first().hover();
  await expect(page.locator('#tip')).toContainText('Emplacement de sac');
  await expect(page.locator('#tip')).toContainText('Fournitures');
  await page.mouse.move(5, 5);
  expect(await bagWindowFits(page, false)).toBe(2);

  // The next bags go in the free slots (the bag window stays open: its frames are right of the Town window, issue #67); with
  // every slot taken a bigger bag replaces the smallest one worn.
  await buy(SATCHEL).click();
  await buy(POUCH).click();
  expect(await worn()).toEqual(['Sac lourd marron', 'Sacoche marron en cuir', 'Petite sacoche marron', null]);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.gold = 130_000;
    g.touch('shop');
  });
  await buy(HUGE).click();
  expect(await worn()).toEqual(['Sac lourd marron', 'Sacoche marron en cuir', 'Petite sacoche marron', 'Grand sac brun']);
  await expect(bag).toBeVisible();
  await expect(strip.locator('.bsl[data-bag]')).toHaveCount(4);
  await expect(strip.locator('.bsl.empty')).toHaveCount(0);
  await expect(bag.locator('.bframe .btitle')).toHaveText(['Sac à dos', 'Sac lourd marron', 'Sacoche marron en cuir', 'Petite sacoche marron', 'Grand sac brun']);
  await expect(bag.locator('[data-bi]')).toHaveCount(await cells());
  // The cells are the room: the empty ones are what the bag leaves of it.
  const room = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return document.querySelectorAll('#wBag [data-bi]').length - g.player.bag.length;
  });
  await expect(bag.locator('[data-bi]:not(:has(.bic))')).toHaveCount(room);
  await expect.poll(() => bagWindowFits(page, false).then((n) => n, () => -1)).toBe(5);
  // The stone's and the potion's cooldowns sweep their cells (read each frame, the markup left alone): the time left in the middle.
  await page.evaluate(() => { const g = (window as any).__ga.game; g.player.hearthCd = 1_800_000; g.player.potionCd = 90_000; g.player.supplies.potion = Math.max(1, g.player.supplies.potion); g.touch('inventory'); });
  await expect(bag.locator('[data-road="hearth"] .cdt')).toHaveText('30 m');
  await expect(bag.locator('[data-road="potion"] .cdt')).toHaveText(/^(1 m|2 m|\d+)$/);
  expect(await bag.locator('[data-road="hearth"] .cd').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--cd'))).toMatch(/^\d+(\.\d)?%$/);
  expect(await bag.locator('[data-road="hearth"] .cd').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--cd'))).not.toBe('0.0%');
  // The stone's box is on the screen, whole.
  await bag.locator('[data-road="hearth"]').click();
  await expect(bag.locator('.bdet .rdet')).toBeVisible();
  expect(await bag.locator('.bdet').evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  expect(await bagWindowFits(page, false)).toBe(5);
  await bag.locator('[data-road="hearth"]').click();
  await page.keyboard.press('b');
  await expect(bag).toBeHidden();

  // The vendor's rows now: the pouch is no better than what is worn (« Le tien »); a bigger bag says which one it replaces and
  // that he buys it back.
  await expect(row(POUCH)).toContainText('Le tien');
  await expect(buy(POUCH)).toBeDisabled();
  await expect(buy(POUCH)).toHaveAttribute('title', 'Tes sacs sont déjà aussi grands.');
  await expect(row(HUGE)).toContainText('12 emplacements · +6');
  await expect(row(HUGE)).toContainText('Remplace ton plus petit sac (Petite sacoche marron, 6) ; le marchand te le reprend 1 pa 25 pc.');
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.gold = 130_000;
    g.touch('shop');
  });
  await buy(HUGE).click();
  await expect(chat).toContainText('Le marchand te reprend [Petite sacoche marron] (1 pa 25 pc)');
  expect(await worn()).toEqual(['Sac lourd marron', 'Sacoche marron en cuir', 'Grand sac brun', 'Grand sac brun']);
  // The potions he sells, in the same tab: a click buys one, a right click five, « garder » steps the night's restock, and the checkbox
  // above the bags is the night's bigger bag.
  const potion = vendor.locator('.rrow', { has: page.locator('[data-act="buy"][data-kind="potion"]') });
  await expect(potion).toContainText('Rend 140 à 180 points de vie');
  await expect(potion.locator('.tpill')).toHaveText('Niveau 3');
  const stock = () => page.evaluate(() => { const p = (window as any).__ga.game.player; return { have: p.supplies.potion as number, keep: p.restock.potion as number, gold: p.gold as number }; });
  const before = await stock();
  await page.evaluate(() => { const g = (window as any).__ga.game; g.player.gold = 130_000; g.touch('shop'); });
  await potion.locator('[data-act="buy"]').click();
  await expect.poll(async () => (await stock()).have).toBe(before.have + 1);
  await potion.locator('[data-act="buy"]').click({ button: 'right' });
  await expect.poll(async () => (await stock()).have).toBe(before.have + 6);
  expect((await stock()).gold).toBe(130_000 - 6 * 100);
  await expect(potion.locator('.pslot .cnt')).toHaveText(String(before.have + 6));
  await potion.locator('[data-act="restock"][data-d="1"]').click();
  await expect.poll(async () => (await stock()).keep).toBe(1);
  const autoBag = vendor.locator('[data-act="autoBag"]');
  await autoBag.click();
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.autoBag)).toBe(true);
  await expect(autoBag.locator('.cbx')).toHaveClass(/\bon\b/);
  await potion.locator('.pslot').hover();
  await expect(page.locator('#tip')).toContainText('Potion de soins inférieure');
  await page.mouse.move(5, 5);
  await page.keyboard.press('b');
  await expect(bag).toBeVisible();
  await expect(bag.locator('.bframe .btitle')).toHaveText(['Sac à dos', 'Sac lourd marron', 'Sacoche marron en cuir', 'Grand sac brun', 'Grand sac brun']);

  // The worst of it with the Town window open (the sim held, so is its countdown): four of the world's biggest bags (18 cells) and
  // the stone's box. The frames shrink (×3 → ×2 → ×1) before a column would cross the window, never over it (issue #67).
  await setSpeed(page, 0);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const big = (Object.values(g.content.items) as any[]).find((i) => i.kind === 'bag' && i.slots === 18);
    for (let k = 0; k < 4; k++) g.player.bags[k] = structuredClone(big);
    g.touch('inventory', 'hud');
  });
  await expect(bag.locator('.bframe')).toHaveCount(5);
  await bag.locator('[data-road="hearth"]').click();
  await expect(bag.locator('.bdet .rdet')).toBeVisible();
  await expect.poll(() => bagWindowFits(page, false).then((n) => n, () => -1)).toBe(5);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/11-bags-town.png` });
  await bag.locator('[data-road="hearth"]').click();
  await setSpeed(page, 1);

  // The Town shut by its countdown, the outing bar is back over the XP bar: the window is laid
  // out again beneath it, nothing off the screen.
  await page.mouse.move(5, 5);
  await expect(shop).toBeHidden({ timeout: 20_000 });
  await expect(page.locator('#trip')).toBeVisible();
  await expect.poll(() => bagWindowFits(page, true).then(() => true, () => false), { timeout: 5_000 }).toBe(true);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/11-bags.png` });

  // The worst of it: four of the world's biggest bags (18 cells) and the stone's box open, the outing bar up: the frames all stay
  // on the screen, never over their own size (the 1152×648 screen has the room for them whole; a screen without it shrinks
  // them: tests/unit/bag-layout.test.ts).
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const items = Object.values(g.content.items as Record<string, any>);
    const big = items.find((i) => i.kind === 'bag' && i.slots === 18);
    for (let k = 0; k < 4; k++) g.player.bags[k] = structuredClone(big);
    g.player.bag.push(structuredClone(items.find((i) => i.slot && i.quality === 'blue' && i.use?.length)));
    g.touch('inventory', 'hud');
  });
  await expect(bag.locator('.bframe')).toHaveCount(5);
  await bag.locator('[data-road="hearth"]').click();
  await expect(bag.locator('.bdet .rdet')).toBeVisible();
  expect(await bagWindowFits(page, true)).toBe(5);
  const widths = (await screenBoxes(page, '#wBag .bframe')).map(([, , , w]) => w);
  expect(Math.max(...widths)).toBeLessThan(192.01);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/11-bags-full.png` });
  await closeOpen(page);
  await expect(bag).toBeHidden();
  expect(errors).toEqual([]);
});

test('an item’s name opens its card (its lines and the star, no bag action); a bag item has no box, a right click acts', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': bagSave() });
  await inZone(page);
  await setSpeed(page, 0);
  const card = page.locator('#itemCard');
  const say = (id: string) =>
    page.evaluate((i) => {
      const g = (window as any).__ga.game;
      g.say(['Tu reçois ', { item: g.content.items[i] }, '.'], 'dim', 'loot');
    }, id);
  const lastLink = () => page.locator('#chat [data-il]').last();
  // A plain weapon of the world the hero can wear at once: it shows its damage, and Équiper.
  const [SWORD, name] = await page.evaluate(() => {
    const it = Object.values<any>((window as any).__ga.game.content.items).find((x) => x.slot === 'weapon' && x.kind === 'sword' && x.dmg && !x.req && !x.suffixPool);
    return [it.id, it.name] as [string, string];
  });

  // A line about an item the hero hasn't: its tooltip's lines, and neither Équiper nor Vendre.
  await say(SWORD);
  await page.waitForFunction(() => document.querySelectorAll('#chat [data-il]').length > 0);
  await expect(lastLink()).toHaveText(`[${name}]`);
  await lastLink().click();
  await expect(card).toBeVisible();
  await expect(card).toContainText(name);
  await expect(card).toContainText('Dégâts');
  await expect(card.locator('[data-act="equip"], [data-act="sell"]')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/item-card-chat.png` });
  // The ×, Escape (which leaves the Game Menu shut), a click elsewhere, the same name again: each closes it.
  await card.locator('[data-cardx]').click();
  await expect(card).toBeHidden();
  await lastLink().click();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(page.locator('#gamemenu')).toBeHidden();
  await lastLink().click();
  await page.locator('#tracker').click({ position: { x: 2, y: 2 } });
  await expect(card).toBeHidden();
  await lastLink().click();
  await expect(card).toBeVisible();
  await lastLink().click();
  await expect(card).toBeHidden();

  // The same name once the hero has one: still no bag action (#102); an item of a dungeon's loot gets the wishlist's star.
  await page.evaluate((i) => {
    const g = (window as any).__ga.game;
    g.player.bag.push(structuredClone(g.content.items[i]));
    g.touch('inventory', 'hud');
  }, SWORD);
  await lastLink().click();
  await expect(card).toContainText(name);
  await expect(card.locator('[data-act]')).toHaveCount(0);
  const [WISH, wishName] = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    // A Dungeon Set's piece: it drops in a dungeon, so it can be wished.
    const id = Object.values<any>(g.content.sets).flatMap((s) => s.pieces).find((pc) => pc.from.length)!.item;
    g.say(['Tu vois ', { item: { ...g.content.items[id], id } }, '.'], 'dim', 'loot');
    return [id, g.content.items[id].name] as [string, string];
  });
  await expect(lastLink()).toHaveText(`[${wishName}]`);
  await lastLink().click();
  await expect(card.locator(`[data-wish="${WISH}"]`)).toHaveText('★ Souhaiter');
  await page.screenshot({ path: `${SHOTS}/item-card-bag.png` });
  await card.locator(`[data-wish="${WISH}"]`).click();
  await expect(card.locator(`[data-wish="${WISH}"]`)).toHaveText('Retirer de la liste');
  await card.locator(`[data-wish="${WISH}"]`).click();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();

  // A left click on a bag item opens nothing (no box, as the client); its name stays a link in its tooltip.
  await page.keyboard.press('b');
  const bag = page.locator('#wBag');
  await expect(bag).toBeVisible();
  await bag.locator('[data-bi="0"]').click();
  await expect(bag.locator('.bdet')).toHaveCount(0);
  await expect(bag.locator('.bslot.picked')).toHaveCount(0);

  // A right click on the potion drinks it (journaled: the sim says the rest); on a bag item it equips, uses, learns or sells.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.supplies.potion = 2;
    g.player.potionCd = 0;
    g.group[0].hp = 40;
    g.touch('inventory');
  });
  await bag.locator('[data-road="potion"]').click({ button: 'right' });
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.supplies.potion)).toBe(1);
  await expect(page.locator('#chat')).toContainText('Tu bois une');
  await expect(bag.locator('[data-road="potion"] .cdt')).not.toHaveText('');
  // A second one is refused while the cooldown runs, and says why.
  await bag.locator('[data-road="potion"]').click({ button: 'right' });
  await expect(page.locator('#chat')).toContainText('Ta potion n’est pas prête');
  expect(await page.evaluate(() => (window as any).__ga.game.player.supplies.potion)).toBe(1);
  // A right click on the food, on the walk between two pulls, makes the hero sit and eat one now (#105, zone.ts eatByHand).
  const phase = () => page.evaluate(() => (window as any).__ga.game.zone.phase as string);
  for (let i = 0; i < 10; i++) {
    await setSpeed(page, 1);
    await expect.poll(phase, { timeout: 60_000 }).toBe('wait');
    await setSpeed(page, 0);
    if ((await phase()) === 'wait') break;
  }
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.supplies.food = 3;
    g.group[0].hp = 50;
    g.touch('inventory');
  });
  await bag.locator('[data-road="food"]').click({ button: 'right' });
  await expect.poll(phase).toBe('rest');
  expect(await page.evaluate(() => (window as any).__ga.game.player.supplies.food)).toBe(2);
  await expect(page.locator('#chat')).toContainText('Tu t’assois pour manger');
  await page.screenshot({ path: `${SHOTS}/bag-eat.png` });
  // A right click on a weapon of the bag wears it (the old one goes back to the bag): the box's button's job, without the box.
  const before = await page.evaluate(() => (window as any).__ga.game.player.bag.length);
  await page.evaluate((i) => {
    const g = (window as any).__ga.game;
    const w = structuredClone(g.content.items[i]);
    w.name = `${w.name} (test)`;
    g.player.bag.unshift(w);
    g.touch('inventory', 'hud');
  }, SWORD);
  await expect(bag.locator('[data-bi]').first().locator('.bic')).toBeVisible();
  await bag.locator('[data-bi="0"]').click({ button: 'right' });
  await setSpeed(page, 1);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.equipment.weapon?.name?.endsWith('(test)'))).toBe(true);
  expect(await page.evaluate(() => (window as any).__ga.game.player.bag.length)).toBe(before + 1);
  await expect(bag.locator('.bdet')).toHaveCount(0);
  expect(errors).toEqual([]);
});
