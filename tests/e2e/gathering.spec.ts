import { test, expect } from '@playwright/test';
import { watchErrors, boot, gatherSave, inZone, setSpeed, SHOTS, closeOpen } from './playthrough/fixture.ts';

test('gathers on the road: a Copper Vein mined, the Métiers tab', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': gatherSave() });
  await inZone(page);
  await setSpeed(page, 4);
  const chat = page.locator('#chat');
  // A Copper Vein (no skill asked) forced onto a plain fight ahead on the track; the group walks up to it and mines it, a
  // cast per use on the bar.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    const def = g.zoneDef().nodes.find((n: any) => n.prof === 'mining' && n.skill === 0);
    // The vein put in just ahead, but never between a giver and its objective.
    const k = z.outing + (z.track[z.outing].kind === 'quest' ? 2 : 1);
    z.track.splice(k, 0, { kind: 'node', node: def });
    g.touch('tracker');
  });
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'cast' && !!z.cast?.gather?.node;
  }), { timeout: 90_000, intervals: [20] }).toBe(true);
  await setSpeed(page, 1);
  await expect(page.locator('#castbar')).toBeVisible();
  await expect(page.locator('#castbar .ct')).toHaveText('Minage');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/01-zone-node.png` });
  await setSpeed(page, 4);
  // The pile opens named after the node; its time stretched for the checks.
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.zone.phase !== 'loot' || g.loot?.src !== 'node') return false;
    g.loot.dur = 600_000;
    return true;
  }), { timeout: 60_000, intervals: [20] }).toBe(true);
  const lootw = page.locator('#lootw');
  await expect(lootw).toBeVisible();
  await expect(lootw.locator('.lsub')).toContainText('Filon de cuivre');
  await expect(chat).toContainText('Ta compétence en Minage augmente');
  await setSpeed(page, 1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/01-zone-node-loot.png` });
  await lootw.locator('[data-lootall]').click();
  await expect(lootw).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.player.professions.mining.skill)).toBeGreaterThan(1);
  // The grimoire's « Métiers » tab: the trade, its rank, the skills bar and the next rank.
  await page.keyboard.press('k');
  const book = page.locator('#wSpell');
  await expect(book).toBeVisible();
  await book.locator('[data-book="tab"][data-tab="professions"]').click();
  await expect(book).toContainText('Minage');
  await expect(book).toContainText('Apprenti');
  await expect(book).toContainText('Dépeçage');
  await expect(book).toContainText(/\d+ \/ 75/);
  await expect(book).toContainText('Compagnon : à 50');
  // (Minage, Dépeçage and Fonderie, which rides the Mining's skill.)
  await expect(book).toContainText('Fonderie');
  await expect(book.locator('.pbar')).toHaveCount(3);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-spellbook-professions.png` });
  await closeOpen(page);
  await expect(book).toBeHidden();
  // (The skinning half is not played here: a cast per corpse, the second pile, the skill and the count are unit-covered by tests/unit/professions.test.ts « skinning »:
  // « after the kill’s window: a cast per corpse, a second pile of skin, the count, the step on ». The loot window it opens is the mining half's.)
  expect(errors).toEqual([]);
});

for (const w of [1152, 1512]) {
  test(`hovering a mark of the minimap names it, a click still opens the map, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': gatherSave() });
    await inZone(page);
    await setSpeed(page, 0);
    // A miner sees the veins round him: a first sweep of the round map finds the pixel that names one, then the real pointer goes there (#539).
    const spot = await page.evaluate(() => {
      const el = document.getElementById('mm')!;
      const r = el.getBoundingClientRect();
      const tip = document.getElementById('tip')!;
      for (let y = 0; y < r.height; y += 2) for (let x = 0; x < r.width; x += 2) {
        el.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
        if (!tip.hidden && /Filon/.test(tip.textContent!)) return [r.left + x, r.top + y];
      }
      return null;
    });
    expect(spot).not.toBeNull();
    await page.mouse.move(5, 5);
    await page.mouse.move(spot![0], spot![1]);
    const tip = page.locator('#tip');
    const named = (await tip.isVisible()) ? await tip.innerText() : '';
    expect(named).toContain('Filon de cuivre');
    expect(named).toContain('de toi');
    await page.screenshot({ path: `${SHOTS}/01-minimap-tip-${w}.png` });
    // Off the map the tip goes, and a click still opens the world map (no mark takes an order there).
    await page.mouse.move(5, 5);
    await expect(tip).toBeHidden();
    await page.locator('#mm').click();
    await expect(page.locator('#wMap')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
