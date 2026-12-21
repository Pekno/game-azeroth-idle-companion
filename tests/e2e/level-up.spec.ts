import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, SHOTS } from './playthrough/fixture.ts';

test('the level-up banner lists the spells the trainer now teaches, hoverable', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Montante', cls: 'Mage', level: 8, xp: 0.2 } });
  await inZone(page);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  // A level at which the mage's trainer has new ranks (the first rank above the hero's level): the sim's own event.
  const level = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const known = new Set<number>(g.player.spells);
    const ranks = g.content.classSpells.Mage.lines.filter((l: any) => l.talent === undefined).flatMap((l: any) => l.ranks).filter((r: any) => r.level > 1 && !known.has(r.id));
    const at = Math.min(...ranks.map((r: any) => r.level));
    g.emit({ type: 'levelUp', level: at, gains: { life: 15, mana: 20, stats: [['int', 1]] } });
    g.touch('hud');
    return at;
  });
  const ding = page.locator('#ding');
  await expect(ding).toContainText(`Niveau ${level}`);
  const rows = ding.locator('.dsp');
  await expect(rows.first()).toBeVisible();
  await expect(rows.first()).toContainText('nouveau');
  await expect(ding).toContainText('Nouveaux sorts chez le maître des mages');
  // The pointer over a spell holds the banner (its animations pause) and shows the spell's tooltip.
  await rows.first().hover();
  await expect(page.locator('#tip')).toBeVisible();
  await expect(page.locator('#tip')).toContainText('maître des mages');
  // The tooltip is of that very rank: the level it is taught at is its own, not the line's first rank's.
  const own = await rows.first().evaluate((el) => {
    const g = (window as any).__ga.game;
    const id = Number((el as HTMLElement).dataset.rank);
    const r = g.content.classSpells.Mage.lines.filter((l: any) => l.talent === undefined).flatMap((l: any) => l.ranks).find((x: any) => x.id === id);
    return r.level as number;
  });
  expect(own).toBe(level);
  await expect(page.locator('#tip')).toContainText(`Niveau ${own} requis`);
  await page.screenshot({ path: `${SHOTS}/level-up-spells.png` });
  expect(await page.evaluate(() => document.getElementById('ding')!.getAnimations().every((a) => a.playState === 'paused'))).toBe(true);
  // Once faded the banner is empty: its rows, unseen, took the clicks meant for the window under them and played it again on a hover.
  await page.mouse.move(5, 5);
  await expect(rows).toHaveCount(0, { timeout: 15_000 });
  expect(errors).toEqual([]);
});
