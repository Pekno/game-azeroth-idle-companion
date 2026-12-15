import { expect, test, type Page } from '@playwright/test';
import { boot, craftSave, inZone, setSpeed, SHOTS, watchErrors } from './playthrough/fixture.ts';
import { dropdownValue, pickDropdown } from './dropdown.ts';

/*
 * The game's dropdowns (issue #418) at ×8: each list opens, stays open while its window re-renders under it (a second of real time),
 * and a pick reaches the sim's state, not only the box's label. Escape closes the list first and leaves the window; Down/Enter on a
 * focused box picks the next row; a click outside closes without picking. Screenshots of the finder's and the calendar's open list,
 * at 1152 and 1512 wide, land in test-results/screens/.
 */

const raiderSave = () => ({ v: 4, name: 'Raideuse', race: 'humain', gender: 'f', cls: 'Guerrier', level: 60, xp: 0, zone: 'zone:12', role: 'tank', settings: { autoTravel: false }, savedAt: Date.now() });
const state = (page: Page, expr: string) => page.evaluate((e) => new Function('ga', `return ${e}`)((window as any).__ga), expr);
const list = (page: Page) => page.locator('#ddList');

/** Opens a box's list, waits a second of real time and asserts it is still there. */
async function openAndHold(page: Page, sel: string): Promise<void> {
  await page.locator(sel).click();
  await expect(list(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(list(page)).toBeVisible();
  await expect(page.locator(sel)).toHaveAttribute('aria-expanded', 'true');
}

test('the dropdowns hold at ×8, pick into the sim, and answer the keys', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': raiderSave() });
  await inZone(page);
  await setSpeed(page, 8);

  // The finder's Type: a pick is UI state (app.ui.type).
  await page.evaluate(() => (window as any).__ga.toggleWin('wLfg'));
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await openAndHold(page, '#ftype');
  const types = await page.locator('#ddList .ddi').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.v!));
  expect(types.length).toBeGreaterThanOrEqual(2);
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    if (!(await list(page).isVisible())) await page.locator('#ftype').click(); // a resize closes the list
    await expect(list(page)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/dropdown-finder-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
  // A click outside closes without picking.
  const before = await dropdownValue(page.locator('#ftype'));
  if (!(await list(page).isVisible())) await page.locator('#ftype').click();
  await page.mouse.click(5, 5);
  await expect(list(page)).toBeHidden();
  expect(await dropdownValue(page.locator('#ftype'))).toBe(before);
  // Escape with a list open closes the list and the window stays; a second Escape closes the window.
  await page.locator('#ftype').click();
  await expect(list(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(lfg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lfg).toBeHidden();

  // Aventure: the roll policy and the inn's food pick reach the sim.
  await page.evaluate(() => (window as any).__ga.toggleWin('wAdv'));
  const adv = page.locator('#wAdv');
  await expect(adv).toBeVisible();
  await openAndHold(page, '#advRoll');
  await page.keyboard.press('Escape');
  await pickDropdown(adv, '#advRoll', 'aggressive');
  expect(await state(page, 'ga.game.player.settings.rollPolicy')).toBe('aggressive');
  await expect(adv.locator('#advRoll')).toHaveAttribute('data-value', 'aggressive');
  await openAndHold(page, '#advPick-food');
  const food = await page.locator('#ddList .ddi').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.v!));
  await page.keyboard.press('Escape');
  const pickFood = food[food.length - 1];
  await pickDropdown(adv, '#advPick-food', pickFood);
  expect(String(await state(page, 'ga.game.player.supplyPick.food'))).toBe(pickFood);
  // Down/Enter on a focused box picks the next row.
  await adv.locator('#advRoll').focus();
  const rolls = await adv.locator('#advRoll').getAttribute('data-opts');
  const vals = (JSON.parse(rolls!) as Array<{ value: string }>).map((o) => o.value);
  const cur = vals.indexOf(await dropdownValue(adv.locator('#advRoll')) as string);
  await page.keyboard.press('ArrowDown');
  await expect(list(page)).toBeVisible();
  if (cur + 1 < vals.length) {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    expect(await state(page, 'ga.game.player.settings.rollPolicy')).toBe(vals[cur + 1]);
  } else await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).__ga.toggleWin('wAdv'));

  // The guild: the calendar's hour and the loot rule.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    for (let i = 0; i < 39; i++) {
      const role = i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps';
      const [cls, race] = role === 'tank' ? ['Guerrier', 'nain'] : role === 'heal' ? ['Prêtre', 'humain'] : ['Mage', 'humain'];
      g.player.guild.members.push({ name: `Membre${i}`, cls, race, gender: i % 2 ? 'f' : 'm', role, level: 60, loyalty: 60, gs: 1166, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12 });
    }
    for (const id of ['dungeon:230', 'dungeon:229:1', 'dungeon:229:2']) g.player.bossKills[id] = g.content.dungeons.find((d: any) => d.id === id).bosses.map(() => 1);
  });
  await page.locator('#clock').click();
  const guild = page.locator('#wGuild');
  await expect(guild).toBeVisible();
  await expect(guild.locator('.ftitle')).toHaveText('Calendrier');
  const day = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 2); const p = (x: number) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
  const cell = guild.locator(`[data-calday="${day}"]`);
  if (!(await cell.count())) await guild.locator('[data-calmonth="1"]').click();
  await cell.click();
  await guild.locator('[data-calplan]').click();
  await openAndHold(page, '#calhour');
  expect(await page.locator('#ddList .ddi').count()).toBeGreaterThan(10);
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    if (!(await list(page).isVisible())) await page.locator('#calhour').click();
    await expect(list(page)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/dropdown-calendar-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
  if (await list(page).isVisible()) await page.keyboard.press('Escape');
  await page.locator('#glootrule').scrollIntoViewIfNeeded();
  await openAndHold(page, '#glootrule');
  await page.keyboard.press('Escape');
  await pickDropdown(guild, '#glootrule', 'master');
  expect(await state(page, 'ga.game.player.guild.lootRule')).toBe('master');
  await expect(guild.locator('#glootrule')).toHaveAttribute('data-value', 'master');
  await page.evaluate(() => (window as any).__ga.toggleWin('wGuild'));
  await page.evaluate(() => (window as any).__ga.toggleWin('wGuild'));
  await expect(guild).toBeVisible();
  if (await guild.locator('[data-gtab="roster"]').count()) await guild.locator('[data-gtab="roster"]').click();
  if (await guild.locator('#gprof').count()) await openAndHold(page, '#gprof');
  if (await list(page).isVisible()) await page.keyboard.press('Escape');

  expect(errors).toEqual([]);
});

test('the trade window’s filter holds at ×8 and picks', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': craftSave() });
  await inZone(page);
  await setSpeed(page, 8);
  await page.keyboard.press('t');
  const trade = page.locator('#wTrade');
  await expect(trade).toBeVisible();
  await openAndHold(page, '#tfilter');
  const vals = await page.locator('#ddList .ddi').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.v!));
  await page.keyboard.press('Escape');
  expect(vals.length).toBeGreaterThanOrEqual(2);
  await pickDropdown(trade, '#tfilter', vals[1]);
  await expect(trade.locator('#tfilter')).toHaveAttribute('data-value', vals[1]);
  expect(errors).toEqual([]);
});
