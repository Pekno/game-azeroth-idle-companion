import { test, expect } from '@playwright/test';
import { watchErrors, boot, dawnSave, hearthTo, inZone, setSpeed, onStage, SHOTS, thoriumSave } from './playthrough/fixture.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { dollOf } from '../unit/helpers/gear.ts';
import { CONTENT } from '../unit/helpers/content.ts';

test('the Argent Dawn’s emissary: its recipes, the turn-ins, the Naxxramas door and the goods, in that order, and the tab scrolls', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': dawnSave() });
  await inZone(page);
  await setSpeed(page, 8);
  // The page is the quartermaster's (#516): Argent Dawn's stands in Chillwind Camp.
  await hearthTo(page, 'Chillwind Camp');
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

test('Lokhtos Darkbargainer’s page, in Blackrock Depths: the Thorium Brotherhood’s goods, more than twenty rows, from his stop to the end of the run (#516)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...thoriumSave(), level: 60, equipment: dollOf(CONTENT, 'Guerrier', 60, 'blue') } });
  await inZone(page);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.autoAccept = true;
    if (!g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: ['dungeon:230'] })) throw new Error('the queue did not start');
  });
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.mode), { timeout: 150_000, intervals: [200] }).toBe('dungeon');
  await setSpeed(page, 0);
  // Before his stop: no line on the tracker, no window.
  await expect(page.locator('#tracker [data-act="runPage"]')).toHaveCount(0);
  await expect(page.locator('#wTown')).toBeHidden();
  // The group walks to his node (the run's route index of CONFIG.towns.quartermasterStops): the page opens by itself, once, and has a line on the tracker.
  const [x, y, f] = CONFIG.towns.quartermasterStops['dungeon:230']![12944]!;
  await page.evaluate(([px, py, pf]) => {
    const g = (window as any).__ga.game;
    const r = g.run;
    const i = r.map.route.findIndex((n: { x: number; y: number; f: number }) => n.x === px && n.y === py && n.f === pf);
    if (i < 0) throw new Error('no such node');
    r.i = i;
    g.touch('shop', 'tracker');
  }, [x, y, f] as const);
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible();
  await expect(page.locator('#tracker [data-act="runPage"]')).toContainText('Lokhtos Darkbargainer');
  // Only his page is a tab of the run's window.
  await expect(shop.locator('.ftabs .ftab')).toHaveCount(1);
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
  // Closed by its ×, reopened by his line on the tracker.
  await shop.locator('[data-act="closeShop"]').first().click();
  await expect(shop).toBeHidden();
  await page.locator('#tracker [data-act="runPage"]').click();
  await expect(shop).toBeVisible();
  expect(errors).toEqual([]);
});

test('a quartermaster in no town: Timbermaw Hold’s Gorn One Eye, a mark on the Felwood map, a click sends the hero, the page opens while he stands there (#516)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { v: 4, name: 'Veilleur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 60, xp: 0.2, zone: 'zone:361', settings: { autoTravel: false }, savedAt: Date.now(), gold: 5_000_000, equipment: dollOf(CONTENT, 'Guerrier', 60, 'blue'), reputations: { 'faction:576': 21_500 }, crafts: { tailoring: { skill: 150, max: 225, spec: null } } } });
  await inZone(page);
  // Never automatic: no page, no window, no order, before the click.
  expect(await page.evaluate(() => ((g) => [g.zone.shop, g.player.mapOrder])((window as any).__ga.game))).toEqual([null, null]);
  await setSpeed(page, 0);
  await page.evaluate(() => (window as any).__ga.game.touch('tracker'));
  await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
  const map = page.locator('#wMap');
  await expect(map).toBeVisible();
  // (The picked zone's picture is the zoomed map: Felwood's own, with its marks.)
  if (!(await page.locator('#wmmk').isVisible())) await map.locator('[data-zone="zone:361"]').click();
  await expect(page.locator('#wmmk')).toBeVisible();
  // Three quartermasters stand in no town of Felwood (Grazle, Gorn One Eye, Nafien): the one that sells is Gorn One Eye's (his title is the tooltip's first line).
  const marks = page.locator('#wmmk .wmk.emissary');
  await expect(marks).toHaveCount(3);
  let mark = marks.first();
  for (let i = 0; i < 3; i++) {
    mark = marks.nth(i);
    await mark.hover();
    await page.waitForTimeout(200);
    if (/Émissaire de Timbermaw Hold : vend/.test((await page.locator('#tip').textContent()) ?? '')) break;
  }
  await expect(page.locator('#tip')).toContainText('Émissaire de Timbermaw Hold : vend ses biens');
  await expect(page.locator('#tip')).toContainText('Clic : y aller, sa page s’ouvre tant que tu y es');
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    await mark.hover();
    await page.screenshot({ path: `${SHOTS}/13-emissary-felwood-mark-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
  await mark.click();
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.mapOrder?.town ?? null)).toMatch(/^town:qm:/);
  await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
  // He walks there; the Town window opens on arrival with his page alone, titled with his name.
  await setSpeed(page, 8);
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 180_000 });
  await setSpeed(page, 1);
  await expect(shop.locator('.ftabs .ftab')).toHaveCount(1);
  await expect(shop.locator('.ftabs .ftab[data-tab="emissary"]')).toHaveClass(/\bon\b/);
  await expect(shop).toContainText('Gorn One Eye');
  await expect(shop).toContainText('ni auberge, ni forge');
  await expect(shop).not.toContainText('Cette nuit');
  const panel = shop.locator('.qscroll.tbody .mpanel');
  await expect(panel).toContainText('Recettes');
  await page.mouse.move(5, 5);
  await onStage(page);
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/13-emissary-felwood-page-${label}.png` });
  }
  // He leaves (the window closes): the page goes with it.
  await shop.locator('[data-act="closeShop"]').first().click();
  await expect(shop).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.zone.shop)).toBeNull();
  expect(errors).toEqual([]);
});

test('the Arathi Highlands’ emissary ends on « Champs de bataille »: the League of Arathor’s goods by standing, one bought (#243)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  // A level-60 human warrior in the Arathi Highlands, Honored with the League of Arathor (the zone has no faction of its own for the Alliance).
  await boot(page, { 'groupe-aleatoire-v4': { v: 4, name: 'Highlander', race: 'humain', gender: 'm', cls: 'Guerrier', level: 60, xp: 0.2, zone: 'zone:45', settings: { autoTravel: false }, savedAt: Date.now(), gold: 5_000_000, reputations: { 'faction:509': CONFIG.reputation.ranks[3]!.min + 100 } } });
  await inZone(page);
  await setSpeed(page, 8);
  await page.evaluate(() => ((g) => { g.player.hearthCd = 0; return g.dispatch({ type: 'hearth' }); })((window as any).__ga.game));
  const shop = page.locator('#wTown');
  await expect(shop).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 1);
  await shop.locator('.ftabs .ftab[data-tab="emissary"]').click();
  const panel = shop.locator('.qscroll.tbody .mpanel');
  const sections = await panel.locator('.tsec').allTextContents();
  expect(sections[sections.length - 1]).toBe('Champs de bataille');
  expect(await panel.locator('[data-act="buyBgGood"]').count()).toBeGreaterThan(3);
  // A good above the standing is greyed and says so on its row.
  await expect(panel.locator('.rrow .rwhy', { hasText: /^Il faut être/ }).first()).toBeAttached();
  await panel.locator('.tsec', { hasText: 'Champs de bataille' }).scrollIntoViewIfNeeded();
  await onStage(page);
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/13-emissary-battlegrounds-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
  const open = panel.locator('[data-act="buyBgGood"]:not([disabled])').first();
  const item = (await open.getAttribute('data-item'))!;
  await open.click();
  await expect(page.locator('#chat')).toContainText('à l’émissaire');
  expect(await page.evaluate((id) => ((g) => [...g.player.bag, ...Object.values(g.player.equipment)].some((i: any) => i?.id === id))((window as any).__ga.game), item)).toBe(true);
  expect(errors).toEqual([]);
});
