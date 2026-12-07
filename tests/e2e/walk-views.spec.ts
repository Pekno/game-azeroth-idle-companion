import { test, expect } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The views of the real walks (issue #285): while the group walks, the outing bar and the tracker say what the walk is and how far, the minimap's picture
 * scrolls under the arrow with the zone's marks, and the world map shows the hero, its destination and the quests where they happen, with a legend and
 * a tooltip on each mark. A level-12 human warrior in Westfall at ×8, seeded; at 1152 and 1512 wide.
 */

for (const w of [1152, 1512]) {
  test(`the walk in the outing bar, the tracker, the minimap and the world map at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Marcheur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    // A long walk, a third of the way.
    await page.waitForFunction(() => {
      const g = (window as any).__ga.game;
      const l = g.zone.leg;
      return g.zone.phase === 'wait' && l && !l.done && !l.flat && l.yd > 120 && g.zone.t / ((l.yd / 7) * 1000) > 0.3;
    }, null, { timeout: 180_000, polling: 50 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(400);
    // The bar's caption, in words, metres and seconds.
    await expect(page.locator('#trip .tcm')).toHaveText(/En route .* · \d[\d\s]*\sm · \d+ s/);
    // The tracker's line.
    await expect(page.locator('#tracker .tkwalk')).toHaveText(/En route .* · \d[\d\s]*\sm/);
    // The minimap scrolls as the hero walks: its picture is not the same a few steps on.
    const snap = () => page.evaluate(() => (document.getElementById('mm') as HTMLCanvasElement).toDataURL());
    const before = await snap();
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForTimeout(1500);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await page.waitForTimeout(300);
    expect(await snap()).not.toBe(before);
    await page.screenshot({ path: `${SHOTS}/walk-views-${w}.png` });
    // The world map on the hero's zone: marks, arrow, legend, tooltip.
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.locator('[data-zone="zone:40"]').first().click();
    await expect(page.locator('#wmmk .wmk[data-mk]').first()).toBeVisible();
    await expect(page.locator('#wmmk .wmhero')).toBeVisible();
    await expect(page.locator('#wmleg')).toContainText(/Auberge \d/);
    await expect(page.locator('#wmleg')).toContainText('En route');
    await page.locator('#wmmk .wmk[data-mk]').first().hover({ force: true });
    await expect(page.locator('#tip')).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/walk-views-map-${w}.png` });
    expect(errors).toEqual([]);
  });
}
