import { test, expect, type Page } from '@playwright/test';
import { dropdownLabels, pickDropdown } from './dropdown.ts';
import { watchErrors, boot, heroSave, inZone, setSpeed, SHOTS, closeOpen } from './playthrough/fixture.ts';
import { CONTENT } from '../unit/helpers/content.ts';
import { personCrafts } from '../../src/sim/artisans.ts';
import { trainTerms } from '../../src/sim/crafting.ts';
import { levelSkill, mateProfessions } from '../../src/sim/professions.ts';
import { playerName } from '../../src/sim/names.ts';

/*
 * Guild crafters (issue #2) on screen: the « Métiers » block and the pace word on a member and a trial, the filter narrowing the roster, a contact's block on
 * « Recrutement »; Fabrication (T) on « Guilde » (a hero with no craft lands on it): « Suivre », an order « En cours » then « Prête » then « Livrée » at the
 * night, a second order cancelled with its reagents back, and a recipe item handed over in « Plans à confier ». Screenshots at 1152 and 1512 wide.
 * The members' names come from `personCrafts` (the name's hash), never from patching a member.
 */

const LEVEL = 20;
const SKILL = levelSkill(LEVEL);
const names = (want: (n: string) => boolean, count: number): string[] => {
  const out: string[] = [];
  for (let i = 0; out.length < count && i < 5000; i++) {
    const n = playerName(CONTENT, i, 'alliance');
    if (want(n) && !out.includes(n)) out.push(n);
  }
  expect(out.length).toBe(count);
  return out;
};
/** Two alchemists with no gathering (the trade's crafter select lists both), a smith for the filter, and a herbalist alchemist for a contact. */
const [ALCH, TRIAL] = names((n) => personCrafts(n).join() === 'alchemy' && mateProfessions(n).length === 0, 2);
const [SMITH] = names((n) => personCrafts(n).join() === 'blacksmithing' && mateProfessions(n).length === 0, 1);
const [CONTACT] = names((n) => personCrafts(n).includes('alchemy') && mateProfessions(n).length === 1, 1);

/** A trainer potion the level's skill can make with no cooldown, and a recipe item (a loot one) the alchemist at 100 can learn, none of them known to start with. */
const RECIPE = CONTENT.crafting.recipes.find((r) => r.craft === 'alchemy' && r.source.kind === 'trainer' && r.product && !r.cooldownMs && r.skill >= 40 && (trainTerms(r)?.skill ?? 999) <= SKILL)!;
const PLAN = CONTENT.crafting.recipes.find((r) => r.craft === 'alchemy' && r.source.kind === 'item' && r.product && !r.spec && r.skill <= SKILL && (CONTENT.items[r.source.item]?.req ?? 0) <= LEVEL)!;
const PLAN_ITEM = (PLAN.source as { item: string }).item;

const member = (name: string, over: Record<string, unknown> = {}) => ({
  name, cls: 'Guerrier', role: 'tank', race: 'humain', gender: 'm', level: LEVEL, loyalty: 60, gs: 150, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12, ...over,
});

const save = () =>
  heroSave({
    name: 'Commandeur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 30, zone: 'zone:12', spells: null, gold: 50_000, hearthCd: 3_000_000, settings: { innShop: true, autoTravel: false },
    guild: {
      founded: true, name: 'Les Artisans', tier: 1, places: 1, renown: 100,
      members: [
        member(ALCH, { pace: 1.3, crafts: { alchemy: SKILL } }),
        member(TRIAL, { pace: 0.7, trial: true, since: Date.now() - 3_600_000, crafts: { alchemy: SKILL } }),
        member(SMITH, { cls: 'Paladin', pace: 1, crafts: { blacksmithing: SKILL } }),
      ],
      contacts: [{ name: CONTACT, cls: 'Mage', role: 'dps', level: LEVEL, traits: [], known: [] }],
      applicants: [],
    },
  });

/** Both of the owner's widths: the window 1280 × 720 (a 1152 × 648 screen) and 1680 × 720 (1512 × 648). */
async function shoot(page: Page, name: string): Promise<void> {
  await page.mouse.move(5, 5);
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

const bagCount = (page: Page, id: string) =>
  page.evaluate((i) => (window as any).__ga.game.player.bag.filter((x: any) => x.id === i).reduce((n: number, x: any) => n + (x.count ?? 1), 0), id);

test('guild crafters: professions on the roster, then orders from the trade window, delivered at the night, and a plan handed over', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': save() });
  await inZone(page);
  await setSpeed(page, 1);
  expect(RECIPE, 'a trainer potion').toBeTruthy();
  expect(PLAN, 'a recipe item').toBeTruthy();

  // Two sets of the potion's reagents and the plan, in the bags.
  await page.evaluate(([reagents, plan]) => {
    const g = (window as any).__ga.game;
    const put = (id: string, n: number) => g.player.bag.push({ ...structuredClone(g.content.items[id]), id, ...(n > 1 ? { count: n } : {}) });
    for (const x of reagents as Array<{ item: string; count: number }>) put(x.item, x.count * 2);
    put(plan as string, 1);
    g.touch('inventory');
  }, [RECIPE.reagents, PLAN_ITEM] as const);
  const before = await page.evaluate((r) => r.map((x: { item: string }) => (window as any).__ga.game.player.bag.filter((b: any) => b.id === x.item).reduce((n: number, b: any) => n + (b.count ?? 1), 0)), RECIPE.reagents);

  // The guild window: the « Métiers » block and the pace word of a member and of a trial, the filter narrowing the roster.
  await page.keyboard.press('o');
  const guild = page.locator('#wGuild');
  await expect(guild).toBeVisible();
  const rows = guild.locator('.grow');
  await expect(rows).toHaveCount(3);
  await guild.locator(`.grow[data-gsel="${ALCH}"]`).click();
  const pane = guild.locator('.gpane');
  // The « Métiers » block is on the « Profil » tab, behind « Profil complet ».
  const profile = page.locator('#wInspect .iprolist');
  const full = pane.locator('[data-inspect-tab="profile"]');
  const closeProfile = () => page.locator('#wInspect [data-inspect-close]').last().click();
  await full.click();
  await expect(profile).toContainText('Métiers');
  await expect(profile).toContainText(`Alchimie ${SKILL}`);
  await expect(profile).toContainText('Progresse vite');
  await closeProfile();
  await expect(pane.locator('[data-act="orderOpen"]')).toHaveText('Commander…');
  await shoot(page, 'guild-orders-guild-pane');
  await guild.locator(`.grow[data-gsel="${TRIAL}"]`).click();
  await expect(pane).toContainText('À l’essai');
  await full.click();
  await expect(profile).toContainText(`Alchimie ${SKILL}`);
  await expect(profile).toContainText('Progresse lentement');
  await closeProfile();
  await pickDropdown(guild, '#gprof', 'alchemy');
  await expect(rows).toHaveCount(2);
  await expect(guild).toContainText('(1 masqués par le filtre)');
  await expect(guild.locator(`.grow[data-gsel="${SMITH}"]`)).toHaveCount(0);
  await pickDropdown(guild, '#gprof', '');
  await expect(rows).toHaveCount(3);
  // « Recrutement »: a contact's block lists their professions and has no pace line.
  await guild.locator('[data-gtab="recruit"]').click();
  await guild.locator(`[data-rsel="${CONTACT}"]`).click();
  await full.click();
  await expect(profile).toContainText('Métiers');
  await expect(profile).toContainText('Alchimie');
  await expect(profile).not.toContainText('Progresse');
  await closeProfile();
  await shoot(page, 'guild-orders-contact');
  await closeOpen(page);

  // Fabrication: a hero with no craft of his own lands on « Guilde ».
  const trade = page.locator('#wTrade');
  await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  await expect(trade.locator('.ftabs .ftab')).toHaveText(['Guilde']);
  await expect(trade.locator('.ftitle')).toHaveText('Fabrication : guilde');
  // The roster's crafts are in the head's select (the smith's first): Alchemy is picked.
  expect(await dropdownLabels(page, '#tgcraft')).toEqual(['Forge', 'Alchimie']);
  await pickDropdown(trade, '#tgcraft', 'alchemy');
  const recipe = trade.locator(`[data-tsel="${RECIPE.id}"]`);
  await expect(recipe).toContainText(RECIPE.name);
  await expect(recipe.locator('.tc')).toHaveText('(2)');
  await recipe.click();
  const reagents = trade.locator('.treagents');
  await expect(reagents).toContainText('Artisan :');
  await expect(reagents).toContainText('Livraison à ta prochaine nuit en ville.');
  await expect(reagents).toContainText('Aucune commande.');
  // « Suivre »: its reagents are kept from the innkeeper's sale.
  await trade.locator('[data-act="orderWant"]').click();
  await expect(trade.locator('[data-act="orderWant"]')).toHaveText('Ne plus suivre');
  await expect(reagents).toContainText('Réactifs gardés de la vente de l’aubergiste.');
  expect(await page.evaluate(() => (window as any).__ga.game.player.orderWants)).toEqual([RECIPE.id]);

  // An order to the first alchemist: « En cours » while the cast runs, then « Prête ».
  await pickDropdown(trade, '#tcrafter', ALCH);
  await trade.locator('[data-act="order"]').first().click();
  await expect(reagents).toContainText('En cours');
  expect(await page.evaluate((r) => r.map((x: { item: string }) => (window as any).__ga.game.player.bag.filter((b: any) => b.id === x.item).reduce((n: number, b: any) => n + (b.count ?? 1), 0)), RECIPE.reagents)).toEqual(
    before.map((n: number, i: number) => n - RECIPE.reagents[i].count),
  );
  // The same member has an order running: the button says why, in the pane.
  await expect(reagents).toContainText(`${ALCH} a déjà une commande en cours.`);
  // The second order, to the trial, is placed and then cancelled: its reagents come back at once.
  await pickDropdown(trade, '#tcrafter', TRIAL);
  await trade.locator('[data-act="order"]').first().click();
  await expect(reagents.locator('.tgo')).toHaveCount(2);
  await expect(reagents.locator('.tgo').nth(1)).toContainText(TRIAL);
  await trade.locator('[data-act="orderCancel"]').nth(1).click();
  await expect(reagents).not.toContainText(`${TRIAL} · En cours`);
  expect(await page.evaluate((r) => r.map((x: { item: string }) => (window as any).__ga.game.player.bag.filter((b: any) => b.id === x.item).reduce((n: number, b: any) => n + (b.count ?? 1), 0)), RECIPE.reagents)).toEqual(
    before.map((n: number, i: number) => n - RECIPE.reagents[i].count),
  );
  await page.mouse.move(5, 5);

  // The cast plays through the game's own clock (the sim only runs while the page does): « Prête » once it ends.
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.craftOrders.map((o: any) => o.state)), { timeout: 60_000, intervals: [100] }).toContain('ready');
  await setSpeed(page, 0);
  await expect(reagents).toContainText('Prête');
  await expect(page.locator('#chat')).toContainText('ta commande est prête');
  const product = RECIPE.product!.item;
  const had = await bagCount(page, product);
  await shoot(page, 'guild-orders-trade');

  // The next night: the order is delivered at the Town, the item in the bag, « Livrée ».
  await setSpeed(page, 4);
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 120_000 });
  await expect.poll(() => bagCount(page, product), { timeout: 30_000 }).toBeGreaterThan(had);
  await expect(page.locator('#chat')).toContainText(`${ALCH} te remet`);
  await setSpeed(page, 0);
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'closeShop' }));
  await setSpeed(page, 1);
  await expect(shop).toBeHidden({ timeout: 30_000 });
  if (!(await trade.isVisible())) await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  await expect(trade.locator('.treagents')).toContainText('Livrée');
  expect(await page.evaluate(() => (window as any).__ga.game.player.craftOrders.map((o: any) => o.state))).toEqual(['done']);
  await shoot(page, 'guild-orders-delivered');

  // « Plans à confier »: the recipe item's learner, « Confier », and the member knows it for good.
  await trade.locator('[data-act="tradeView"][data-v="give"]').click();
  const give = trade.locator('.tdisview');
  await expect(give).toContainText(CONTENT.items[PLAN_ITEM].name);
  await expect(give).toContainText('Peut l’apprendre :');
  await pickDropdown(give, '.tgive', ALCH);
  await shoot(page, 'guild-orders-give');
  await give.locator('[data-act="giveRecipe"]').click();
  await expect(page.locator('#chat')).toContainText(`${ALCH} apprend ${PLAN.name}`);
  expect(await bagCount(page, PLAN_ITEM)).toBe(0);
  expect(await page.evaluate(([n]) => (window as any).__ga.game.member(n).recipes, [ALCH, PLAN.id])).toEqual([PLAN.id]);
  await trade.locator('[data-act="tradeView"][data-v="recipes"]').click();
  await expect(trade.locator(`[data-tsel="${PLAN.id}"]`)).toContainText(PLAN.name);
  await closeOpen(page);
  expect(errors).toEqual([]);
});
