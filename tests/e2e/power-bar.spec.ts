import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, inZone, setSpeed, SHOTS } from './playthrough/fixture.ts';

for (const [cls, race, kind, color, shot] of [
  ['Guerrier', 'orc', 'rage', 'rgb(216, 48, 44)', '13-power-rage'],
  ['Voleur', 'humain', 'energy', 'rgb(227, 198, 46)', '13-power-energy'],
] as const) {
  test(`shows the ${cls}’s ${kind} on the hero’s frame`, async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(0), name: 'Barre', race, gender: 'm', cls, level: 8 } });
    await inZone(page);
    await setSpeed(page, 4);
    const bar = page.locator('#ump');
    await expect(bar).toHaveAttribute('data-k', kind);
    await expect(bar).toHaveCSS('background-color', color);
    // Out of a fight: rage at 0, energy whole.
    await expect(page.locator('#umpt')).toHaveText(kind === 'rage' ? '0 / 100' : '100 / 100');
    // In a fight the bar is the engine's own power (Mate.power, written every tick): wait for the fight's first frame, freeze, then set it through the hook.
    await expect.poll(() => page.evaluate(() => {
      const g = (window as any).__ga.game;
      return g.mode === 'zone' && g.zone.phase === 'fight' && !!g.group[0].power;
    }), { timeout: 60_000, intervals: [30] }).toBe(true);
    await setSpeed(page, 0);
    const v = kind === 'rage' ? 37 : 64;
    await page.evaluate((n) => { (window as any).__ga.game.group[0].power.v = n; }, v);
    await expect(page.locator('#umpt')).toHaveText(`${v} / 100`);
    await page.locator('#unit').hover();
    await expect(page.locator('#tip')).toContainText(kind === 'rage' ? 'La rage part de 0' : 'L’énergie remonte');
    await page.screenshot({ path: `${SHOTS}/${shot}.png` });
    expect(errors).toEqual([]);
  });
}
