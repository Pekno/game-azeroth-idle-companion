import { expect } from '@playwright/test';
import { SHOTS, closeOpen, nightAt, BREAD, onStage, type Ctx, need } from '../fixture.ts';

export async function bagAndTown(ctx: Ctx): Promise<void> {
  const { page, trip, chat } = need(ctx, 'trip', 'chat');
  // The bag, on the client's backpack: its first slots hold the hearthstone, then the food and the drink carried (every
  // class with a mana pool drinks, a mage too: the fights spend their mana), the items after them. A click on the stone opens its box, at the frame's width
  // (an item has no box since #102): its use, « Utiliser », and where the outing's rules are set (the Aventure window), not the rules.
  await page.keyboard.press('b');
  const bag = page.locator('#wBag');
  await expect(bag.locator('.btitle')).toHaveText('Sac à dos');
  const stone = bag.locator('[data-road="hearth"]');
  await expect(stone).toBeVisible();
  await expect(bag.locator('[data-road="food"] .cnt')).toHaveText(/^\d+$/);
  await expect(bag.locator('[data-road="drink"]')).toHaveCount(1);
  await expect(bag.locator('[data-road="potion"] .cnt')).toHaveText(/^\d+$/);
  // A hero with mana carries the mana potion too (issue #27): its cell, so 16 less the stone's, the food's, the drink's and the two potions'.
  await expect(bag.locator('[data-road="mana"]')).toHaveCount(1);
  await expect(bag.locator('[data-bi]')).toHaveCount(11);
  await stone.hover();
  await expect(page.locator('#tip')).toContainText('Clic droit : l’utiliser');
  await stone.click();
  await expect(bag).not.toHaveClass(/\bside\b/);
  const stoneBox = bag.locator('.rdet');
  await expect(stoneBox.locator('[data-act="hearth"]')).toHaveText('Utiliser');
  await expect(stoneBox.locator('[data-act="steps"]')).toHaveCount(0);
  await expect(stoneBox.locator('[data-act="innShop"]')).toHaveCount(0);
  // Above the backpack, it holds on the screen without scrolling.
  const boxEl = bag.locator('.bdet');
  expect(await boxEl.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  expect((await boxEl.boundingBox())!.y).toBeGreaterThanOrEqual((await page.locator('#screen').boundingBox())!.y);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/10-bag-travel.png` });
  // Its « Aventure » opens the window of the outing's rules: a longer outing (it starts with the next outing), and the
  // innkeeper's window every night (else it only opens when the night's restock falls short).
  await stoneBox.locator('[data-act="openAdv"]').click();
  const advWin = page.locator('#wAdv');
  await expect(advWin).toBeVisible();
  const innShop = advWin.locator('[data-act="innShop"]');
  await expect(innShop.locator('.cbx')).not.toHaveClass(/\bon\b/);
  await innShop.click();
  await expect(innShop.locator('.cbx')).toHaveClass(/\bon\b/);
  await closeOpen(page);
  await expect(advWin).toBeHidden();

  // The last step of an outing sends the group to the inn for the night. In, the innkeeper restocks the food, the
  // blacksmith repairs the worn gear, and the Town window opens on the client's merchant frame (asked for every night):
  // a purchase restarts its countdown; left alone, it closes and the night goes on.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    // (The road set by hand, off the outing's route: the fight under way is its last step.)
    z.track.splice(z.outing, z.track.length - z.outing, { kind: 'fight' });
    Object.assign(z, { routeTrack: null, task: null, leg: null });
    g.player.supplies.food = 1;
    // The Hearthstone is ready: with it on its cooldown the way home is the walk on foot from where the group stands to the inn (#285), minutes of real distance,
    // and this step looks at the night, not at the road (the walk home has its own tests: unit/real-walks.test.ts, unit/road-home.test.ts).
    g.player.hearthCd = 0;
    // A new hero starts with nothing, as in the genre: a silver for the innkeeper, whatever the first kills paid (never the 5 pa that
    // would bring the goods vendor's news: the window opens on the innkeeper's tab; the bags test below has his night).
    g.player.gold = Math.min(Math.max(g.player.gold, 100), 400);
    // Some wear on the staff and the robe, not enough to send the group home by itself.
    const eq = g.player.equipment;
    eq.weapon.dur = Math.round(eq.weapon.maxDur * 0.45);
    eq.chest.dur = Math.round(eq.chest.maxDur * 0.6);
  });
  // Orgrimmar has every page (issue #502: a town offers only what Classic has there; the troll's home inn has no registrar, quartermaster or dummy).
  await nightAt(page, 'Orgrimmar');
  // (At ×8 the bar's « Une nuit » text lasts about 150 ms before the Town window opens and the text says so: either one is the night begun.)
  await expect(trip).toHaveAttribute('aria-valuetext', /^(Une nuit à Orgrimmar|En ville, à Orgrimmar|Chez l’aubergiste)/, { timeout: 30_000 });
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 10_000 });
  await expect(shop).toHaveClass(/\btframed\b/);
  await expect(chat).toContainText(`Tu achètes à l’aubergiste : 4 × [${BREAD}]`);
  await expect(chat).toContainText('Le forgeron répare ton équipement : ');
  // The window is the town's (its name in the title); the innkeeper's tab first.
  await expect(shop.locator('.ftitle')).toHaveText('Orgrimmar');
  const tab = (t: string) => shop.locator(`.ftabs .ftab[data-tab="${t}"]`);
  await expect(shop.locator('.ftabs .ftab')).toHaveCount(10);
  await expect(tab('inn')).toHaveClass(/\bon\b/);
  // Before any click: where the night's money went (the band under the title), what each door has tonight (its tab's
  // tooltip, previewed in the band while hovered), and when the window closes.
  const band = shop.locator('.mband .mgreet');
  // (The pointer left where an earlier click put it: off the tabs, or the band previews the one it rests on.)
  await page.mouse.move(2, 2);
  await expect(band).toContainText('Cette nuit :');
  await expect(band).toContainText(`réassort 4 × ${BREAD}`);
  await expect(tab('inn')).toHaveAttribute('title', /^Nourriture 5\/5/);
  await expect(tab('forge')).toHaveAttribute('title', /^Réparé : /);
  await expect(tab('merchant')).toHaveAttribute('title', 'Aucun sac');
  await expect(tab('guild')).toHaveAttribute('title', 'Charte : 0/5 signatures');
  await expect(tab('emissary')).toHaveAttribute('title', 'Orgrimmar · Trolls sombrelances · 2 factions'); // the quartermasters who stand in Orgrimmar (#516), not the zone's faction
  await expect(tab('stables')).toHaveAttribute('title', 'À pied · dès le niveau 40');
  await expect(tab('trainer')).toHaveAttribute('title', /Oublier : 1 po$/);
  await tab('forge').hover();
  await expect(band).toContainText('Forgeron · Réparé : ');
  await page.mouse.move(5, 5);
  await expect(band).toContainText('Cette nuit :');
  await expect(shop.locator('.mbarp .scount')).toHaveText(/Tu repars dans \d+ s/);
  // The pointer moving over the window holds the game, its countdown with it (« lecture »); away, it runs down again.
  const shopT = () => page.evaluate(() => (window as any).__ga.game.zone.shop.t as number);
  await shop.hover();
  await expect(page.locator('#reading')).toBeVisible();
  const shopHeld = await shopT();
  await page.waitForTimeout(300);
  expect(await shopT()).toBe(shopHeld);
  await page.mouse.move(5, 5);
  await expect(page.locator('#reading')).toBeHidden();
  await expect.poll(shopT).toBeGreaterThan(shopHeld);
  await expect(shop.locator('.mmoney .money')).toBeVisible();
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/01-inn.png` });
  await tab('forge').click();
  /** A tab's page, but the innkeeper's (her goods are the merchant's items), on the frame's body. */
  const tabPage = shop.locator('.qscroll.tbody .mpanel');
  await expect(tabPage).toContainText('Cette nuit, j’ai réparé pour');
  await expect(tabPage).toContainText('Ton équipement est en bon état');
  await expect(tabPage.locator('[data-act="repair"]')).toBeDisabled();
  // « Réparer tout » is the Forge's alone: no anvil on the frame's foot.
  await expect(shop.locator('.mrep')).toHaveCount(0);
  // « Réparer automatiquement chaque nuit »: on by default; off, the next night's repairs are the player's.
  const autoRepair = tabPage.locator('[data-act="autoRepair"]');
  await expect(autoRepair.locator('.cbx')).toHaveClass(/\bon\b/);
  await autoRepair.click();
  await expect(tabPage.locator('[data-act="autoRepair"] .cbx')).not.toHaveClass(/\bon\b/);
  // The guild registrar's tab: no guild yet, and the charter wants five recruits to sign it.
  await tab('guild').click();
  await expect(tabPage).toContainText('Charte de guilde');
  await expect(tabPage.locator('[data-act="charter"]')).toBeDisabled();
  await expect(tabPage.locator('[data-act="charter"]')).toHaveAttribute('title', /0\/5 recrues/);
  // The zone's faction's emissary (Orgrimmar, Durotar's): the hero's rank with it and its goods by rank, the tabard
  // first (Amical); the stables: the first mount at level 40, the epic one at 60. A tab click counts as an action: the
  // countdown starts over.
  await tab('emissary').click();
  expect(await page.evaluate(() => (window as any).__ga.game.zone.shop.t)).toBeLessThan(1500);
  await expect(tab('emissary')).toHaveClass(/\bon\b/);
  await expect(tabPage).toContainText('Orgrimmar');
  await expect(tabPage).toContainText(/Neutre \d+ \/ 3\u00a0000/);
  // (Two quartermasters stand in Orgrimmar, Orgrimmar's and the Darkspear Trolls': a tabard each, the town's first.)
  await expect(tabPage.locator('[data-act="buyTabard"]')).toHaveCount(2);
  await expect(tabPage.locator('[data-act="buyTabard"]').first()).toBeDisabled();
  await expect(tabPage.locator('[data-act="buyTabard"]').first()).toHaveAttribute('title', 'Il faut être Amical auprès d’Orgrimmar.');
  await expect(tabPage).toContainText('Tabard d’Orgrimmar');
  await expect(tabPage).not.toContainText('Potion d’Orgrimmar');
  // The repeatable quests of the faction, with their items, what they pay and what the bags hold (held or not), then the goods under their heading.
  await expect(tabPage).toContainText('Remises de matériaux');
  await expect(tabPage).toContainText('Biens');
  await expect(tabPage.locator('[data-act="turnIn"]').first()).toBeDisabled();
  await expect(tabPage.locator('.rrow', { has: page.locator('[data-act="turnIn"]') }).first()).toContainText(/\+\d+ rép\. \(.*en sac/);
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-emissary.png` });
  await tab('stables').click();
  await expect(tabPage.locator('[data-act="buyMount"][data-tier="1"]')).toHaveAttribute('title', 'Il faut être niveau 40.');
  await expect(tabPage.locator('[data-act="buyMount"][data-tier="2"]')).toHaveAttribute('title', 'Il faut être niveau 60.');
  await expect(tabPage).toContainText('Raptor émeraude');
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-stables.png` });
  ctx.tab = tab;
  ctx.tabPage = tabPage;
  ctx.shop = shop;
  ctx.bag = bag;
  ctx.stone = stone;
  ctx.advWin = advWin;
}
