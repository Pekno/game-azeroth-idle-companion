import { expect, test, type Page } from '@playwright/test';

/*
 * The rogue's Poisons tab in the spellbook (ui/spellbook.ts): a section per hand, « Par défaut », the line with its rank and its
 * chance, « Aucun », and a button per row. « Choisir » on a changed pick really casts: the hero stops on the cast bar, then the
 * row reads « Choisi ». The screenshot lands in test-results/screens/. Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

async function enter(page: Page, level: number): Promise<void> {
  const save = { v: 4, name: 'Testeur', race: 'humain', gender: 'm', cls: 'Voleur', level, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s));
    sessionStorage.setItem('e2e-seeded', '1');
  }, save);
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  // A seeded save has read no notes: they open over the select (ui/notes.ts) and take the first key.
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
}

test('a rogue picks a poison for a hand in the spellbook, the hero casts it, the row reads « Choisi »', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 24);
  // A pair of weapons in both hands, whatever the starter gear is (the tab has a section per hand that holds one).
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const w = g.player.equipment.weapon;
    if (w && !g.player.equipment.offhand) g.player.equipment.offhand = { ...w, slot: 'offhand', hand: 'off', name: 'Dague de test' };
    g.touch('save', 'hud', 'party');
  });
  await page.evaluate(() => (window as any).__ga.toggleWin('wSpell'));
  const win = page.locator('#wSpell');
  await expect(win).toBeVisible();
  await win.getByRole('tab', { name: 'Poisons' }).click();
  await expect(win.getByRole('tab', { name: 'Poisons', selected: true })).toBeVisible();
  // A hand per page (Par défaut, five lines, Aucun and its heading: eight rows each, sixteen do not fit one page of eleven).
  await expect(win.locator('.phead')).toHaveCount(1);
  await expect(win.locator('.phead')).toContainText('Main droite');
  await expect(win.locator('.bpage')).toContainText('Page 1 / 2');
  // At level 24 Instant, Crippling (20) and Mind-numbing (24) are learned; Deadly (30) and Wound (32) are locked rows.
  for (const line of ['Instant Poison', 'Deadly Poison', 'Crippling Poison', 'Mind-numbing Poison', 'Wound Poison']) await expect(win.locator(`[data-spell="${line}"]`)).toHaveCount(1);
  await expect(win.locator('.brow.pz')).toHaveCount(7);
  await expect(win.locator('.brow.pz.locked')).toHaveCount(2);
  await expect(win.locator('[data-spell="Wound Poison"]')).toHaveClass(/locked/);
  await expect(win.locator('[data-spell="Wound Poison"] [data-book="poison"]')).toHaveCount(0);
  await expect(win.locator('[data-spell="Mind-numbing Poison"]')).not.toHaveClass(/locked/);
  await expect(win.locator('[data-spell="Instant Poison"]')).toContainText('20 % de chances');
  await expect(win.locator('.brot')).toContainText('Poisons :');
  const fits = async (): Promise<void> => {
    const box = (await win.boundingBox())!;
    const overflow = await win.evaluate((el) => ({ x: el.scrollWidth - el.clientWidth, y: el.scrollHeight - el.clientHeight }));
    expect(overflow.x).toBeLessThanOrEqual(1);
    expect(overflow.y).toBeLessThanOrEqual(1);
    for (const row of await win.locator('.brow').all()) {
      const b = (await row.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(box.x);
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 1);
    }
  };
  await fits();
  await page.screenshot({ path: `${SHOTS}/26-poisons-tab.png` });
  // The off hand's page.
  await win.locator('[data-book="next"]').click();
  await expect(win.locator('.phead')).toContainText('Main gauche');
  await expect(win.locator('.brow.pz')).toHaveCount(7);
  await fits();
  await page.screenshot({ path: `${SHOTS}/26-poisons-offhand.png` });
  await win.locator('[data-book="prev"]').click();
  await expect(win.locator('.phead')).toContainText('Main droite');
  // Mind-numbing on the main hand: a real cast, then the row reads « Choisi ».
  await win.locator('[data-book="poison"][data-hand="main"][data-val="Mind-numbing Poison"]').click();
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await expect.poll(() => page.evaluate(() => { const g = (window as any).__ga.game; return g.zone.cast === null && g.zone.poisons.main !== null; }), { timeout: 120_000, intervals: [20] }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect(win.locator('[data-spell="Mind-numbing Poison"]')).toContainText('Choisi');
  await win.locator('[data-spell="Mind-numbing Poison"]').hover();
  await expect(page.locator('.tip, #tip').first()).toContainText('incantation');
  await page.screenshot({ path: `${SHOTS}/26-poisons-mindnumbing.png` });
  // Take the main hand's poison off, then pick Instant again: a real cast.
  await win.locator('[data-book="poison"][data-hand="main"][data-val="none"]').click();
  await expect(win.locator('[data-book="poison"][data-hand="main"][data-val=""]')).toBeVisible();
  await win.locator('[data-book="poison"][data-hand="main"][data-val="Instant Poison"]').click();
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  // (The off hand's weapon was put on after the boot, so its poison may be cast first: wait for the main hand's cast.)
  // (A 3 s cast lasts 375 ms at ×8: the poll looks often enough not to step over it.)
  await expect.poll(() => page.evaluate(() => { const z = (window as any).__ga.game.zone; return z.phase === 'cast' ? z.cast?.hand : null; }), { timeout: 120_000, intervals: [20] }).toBe('main');
  await page.screenshot({ path: `${SHOTS}/26-poisons-cast.png` });
  await expect.poll(() => page.evaluate(() => { const z = (window as any).__ga.game; return z.zone.cast === null && z.zone.poisons.main !== null; }), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect(win.locator('[data-book="poison"]').first()).toBeAttached();
  const chosen = win.locator('.brow.onbar', { hasText: 'Poison instantané' }).first();
  await expect(chosen).toContainText('Choisi');
  await page.screenshot({ path: `${SHOTS}/26-poisons-chosen.png` });
  // The tooltip of the line says what the proc does.
  await win.locator('[data-spell="Instant Poison"]').first().hover();
  await expect(page.locator('.tip, #tip').first()).toContainText('chances');
  expect(errors).toEqual([]);
});
