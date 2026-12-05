import { expect, test } from '@playwright/test';
const save = { v: 4, name: 'Raideuse', race: 'humain', gender: 'f', cls: 'Guerrier', level: 25, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };
for (const w of [1152, 1512]) {
  test(`finder ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 648 });
    await page.addInitScript((s) => { if (sessionStorage.getItem('e2e-seeded')) return; localStorage.clear(); localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s)); sessionStorage.setItem('e2e-seeded', '1'); }, save);
    await page.goto('/?seed=42');
    await expect(async () => {
      if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
      await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
    }).toPass({ timeout: 90_000, intervals: [100] });
    if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
    await page.evaluate(() => { (window as any).__ga.setSpeed(0); (window as any).__ga.toggleWin('wLfg'); });
    if (process.env.BG) await page.locator('.ftab[data-c="bg"]').click();
    await page.waitForTimeout(500);
    const box = (await page.locator('#wLfg').boundingBox())!;
    await page.screenshot({ path: `.pipeline/spike/shots/${process.env.BG ? 'after' : 'before'}-${w}.png`, clip: { x: box.x - 4, y: box.y - 4, width: box.width + 8, height: box.height + 40 } });
  });
}
