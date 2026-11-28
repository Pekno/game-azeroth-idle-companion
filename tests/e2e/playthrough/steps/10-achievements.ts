import { expect } from '@playwright/test';
import { SHOTS, closeOpen, type Ctx, need } from '../fixture.ts';

export async function achievements(ctx: Ctx): Promise<void> {
  const { page, advWin } = need(ctx, 'advWin');
  // The achievements window (Y, the micro menu's shield): the summary with the points and the overview's bars, a category's
  // rows (one opens on its criteria), the statistics; the guild's tab is greyed and inert; K opens the spellbook.
  // A few earned achievements, dated on different days, so the rows show their gold outlines, red title strips and dates.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const todo = g.content.achievements.filter((x: any) => !(x.id in g.player.achievements) && x.cat === 'general' && !x.side).slice(0, 3);
    todo.forEach((a: any, i: number) => (g.player.achievements[a.id] = Date.now() - (i + 1) * 86_400_000 * 9));
    g.touch('achievements', 'save');
  });
  const ach = page.locator('#wAch');
  await expect(page.locator('.mbtn[data-w="wAch"]')).toHaveAttribute('title', 'Hauts faits (Y)');
  await page.keyboard.press('y');
  await expect(ach).toBeVisible();
  await expect(ach).toContainText('Points de hauts faits');
  await expect(ach.locator('.achhd .achbox b')).toHaveText(/^\d/);
  await expect(ach.locator('.achh')).toHaveText(['Hauts faits récents', 'Vue d’ensemble de la progression']);
  await expect(ach.locator('.achpb')).toHaveCount(7);
  await expect(ach.locator('[data-achview="sum"]')).toHaveClass(/\bon\b/);
  // Above the main menu bar, tabs included.
  const [wb, bar] = await Promise.all([ach.boundingBox(), page.locator('#xpbar').boundingBox()]);
  expect(wb!.y + wb!.height).toBeLessThanOrEqual(bar!.y + 1);
  const tabsBox = (await ach.locator('.achtabs').boundingBox())!;
  expect(tabsBox.y + tabsBox.height).toBeLessThanOrEqual(bar!.y + 4);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-achievements.png` });
  await ach.locator('[data-achview="general"]').click();
  await expect(ach.locator('[data-achview="general"]')).toHaveClass(/\bon\b/);
  const rows = ach.locator('.achit[data-ach]');
  await expect(rows.first()).toBeVisible();
  const first = rows.first();
  await first.locator('.achrow').click();
  await expect(first).toHaveClass(/\bopen\b/);
  await expect(first.locator('.achdt')).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-achievements-row.png` });
  // Exploration unfolds its continents.
  await ach.locator('[data-achview="ek"]').first().click();
  await expect(ach.locator('.achcat.sub')).toHaveText(['Royaumes de l’Est', 'Kalimdor']);
  await ach.locator('[data-achview="kalimdor"]').click();
  await expect(ach.locator('.achit[data-ach]').first()).toBeVisible();
  await ach.locator('[data-achtab="stats"]').click();
  await expect(ach.locator('.achst').first()).toBeVisible();
  await expect(ach.locator('[data-achstat]')).toHaveCount(9);
  // « Personnage »: the money statistics in the bag's coins.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.stats.goldLooted = 123_456;
    g.player.stats.fortune = 98_765;
    g.touch('achievements');
  });
  await ach.locator('[data-achstat="quests"]').click();
  await ach.locator('[data-achstat="perso"]').click();
  await expect(ach.locator('.achst .money img').first()).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-achievements-stats.png` });
  await ach.locator('[data-achstat="kills"]').click();
  await expect(ach.locator('.achst', { hasText: 'Créatures tuées' })).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-achievements-stats-kills.png` });
  const guildTab = ach.locator('.achtabs .ftab.off');
  await expect(guildTab).toHaveAttribute('aria-disabled', 'true');
  await expect(guildTab).toHaveAttribute('title', 'Hauts faits de guilde (bientôt)');
  await guildTab.click({ force: true });
  await expect(ach.locator('[data-achtab="stats"]')).toHaveClass(/\bon\b/);
  await ach.locator('[data-achtab="ach"]').click();
  await closeOpen(page);
  await expect(ach).toBeHidden();
  await page.keyboard.press('k');
  await expect(page.locator('#wSpell')).toBeVisible();
  await closeOpen(page);
  await expect(page.locator('.win:not([hidden])')).toHaveCount(0);

  // The level-up: the banner over the zone's title card, the gains under it; the pillar of light round the hero in the scene.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.emit({ type: 'levelUp', level: g.player.level, gains: { life: 15, mana: 20, stats: [['sta', 1], ['int', 2], ['spi', 1]] } });
  });
  const ding = page.locator('#ding');
  await expect(ding).toContainText(`Niveau`);
  await expect(ding).toContainText('Vie +15 · Mana +20 · Endurance +1 · Intelligence +2 · Esprit +1');
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/02-level-up.png` });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/02-level-up-late.png` });

  // The toast: an achievement earned shows the client's alert frame above the main menu bar (under the popups), the hero
  // sparkles in the scene; a click opens the window on that achievement, its row opened.
  const earnedId = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const a = g.content.achievements.find((x: any) => !(x.id in g.player.achievements) && x.cat === 'general' && !x.side);
    g.player.achievements[a.id] = Date.now();
    g.emit({ type: 'achievement', id: a.id });
    g.touch('achievements', 'save');
    return a.id as string;
  });
  const toast = page.locator('#achToast .achtoast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('Haut fait accompli');
  await page.mouse.move(5, 5);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/02-achievement-toast.png` });
  const toastBox = (await toast.boundingBox())!;
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(bar!.y + 1);
  await toast.click();
  await expect(ach).toBeVisible();
  await expect(ach.locator(`.achit[data-ach="${earnedId}"]`)).toHaveClass(/\bopen\b/);
  await expect(page.locator('#achToast .achtoast')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/02-window-achievements-opened.png` });
  await closeOpen(page);
  await expect(ach).toBeHidden();

  // The loot history is the Aventure window's « Butin » tab (A, then the tab): the items won, grouped under one header
  // per outing (« Sortie · … ») or run. Only gear is logged (a stack like the canine is not), so one is won here as the
  // sim logs it (addLoot's tags). The « Règles » tab opens back.
  const won = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const it = Object.values<any>(g.content.items).find((x) => x.slot && x.quality === 'green');
    g.lootLog.unshift({ item: { ...JSON.parse(JSON.stringify(it)), id: it.id }, who: 'Toi', how: 'Ramassé', time: g.time, trip: g.player.trips, kind: 'zone', place: g.player.zone });
    g.touch('lootLog', 'save');
    return it.name as string;
  });
  await page.keyboard.press('a');
  await expect(advWin).toBeVisible();
  await expect(advWin.locator('[data-advtab="rules"]')).toHaveClass(/\bon\b/);
  await advWin.locator('[data-advtab="loot"]').click();
  await expect(advWin.locator('[data-advtab="loot"]')).toHaveClass(/\bon\b/);
  await expect(advWin.locator('.advh').first()).toContainText(/^Sortie · \S/);
  await expect(advWin.locator('.eqs', { hasText: won }).first()).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-loot-history.png` });
  await advWin.locator('[data-advtab="rules"]').click();
  await expect(advWin.locator('#advRoll')).toBeVisible();
  await closeOpen(page);
  await expect(advWin).toBeHidden();
}
