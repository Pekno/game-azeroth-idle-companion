import { expect, test } from '@playwright/test';

/*
 * The queue's eye by the minimap works like the client's (issue #419): hover shows the queue's tooltip, right click opens the unit
 * menu's box with one « Quitter la file » line per queue and « Annuler », left click opens the finder. Played with a dungeon and a
 * battleground queued at once, at the two ends of the window's ratio (1152 and 1512 wide). Screenshots land in test-results/screens/.
 * Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

const save = { v: 4, name: 'Oeil', race: 'humain', gender: 'f', cls: 'Mage', level: 58, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };

test('The queue eye: tooltip, right-click menu to leave, left click to the finder', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1152, height: 648 });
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
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });

  const queueBoth = () => page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(0); // frozen: the queues stay as they are while the test plays the UI
    if (!ga.game.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: ['dungeon:229:2'] })) throw new Error('the dungeon queue did not start');
    if (!ga.game.dispatch({ type: 'bgQueue', bg: 'bg:3' })) throw new Error('the battleground queue did not start');
  });
  await queueBoth();
  const eye = page.locator('#qbtn');
  const pill = page.locator('#qpill');
  const menu = page.locator('#unitMenu');
  const lines = menu.locator('.umi');
  await expect(eye).toBeVisible();

  // Hover: both queues' blocks.
  await eye.hover();
  await expect(page.locator('#tip')).toContainText('Rochenoire');
  await expect(page.locator('#tip')).toContainText('Clic droit : quitter la file');
  const bgTitle = await page.evaluate(() => (window as any).__ga.game.content.pvp.battlegrounds.find((b: any) => b.id === 'bg:3').name as string);
  await expect(page.locator('#tip')).toContainText(bgTitle);

  // Right click: one box, the two named lines and « Annuler », wider than 150 px and inside the screen, at both ends.
  for (const [w, h] of [[1152, 648], [1512, 648]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await eye.click({ button: 'right' });
    await expect(menu.locator('.umh')).toHaveText("File d'attente");
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toContainText('Quitter la file : ');
    await expect(lines.nth(1)).toContainText(`Quitter la file : ${bgTitle}`);
    await expect(lines.nth(2)).toHaveText('Annuler');
    const box = (await menu.boundingBox())!;
    expect(box.width).toBeGreaterThan(150);
    const vp = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    await page.screenshot({ path: `${SHOTS}/queue-eye-menu-${w}.png` });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }

  // A left click while the menu is open closes it and does not open the finder.
  const eb = (await eye.boundingBox())!;
  await eye.click({ button: 'right', position: { x: eb.width - 8, y: eb.height - 8 } }); // inside the round eye; the menu opens at the pointer, so the eye's top left stays free
  await expect(menu).toBeVisible();
  await eye.click({ position: { x: 22, y: 8 } });
  await expect(menu).toBeHidden();
  await expect(page.locator('#wLfg')).toBeHidden();

  // Leave the battleground's queue: the eye stays (the dungeon is still queued), the menu now has the plain line.
  await eye.click({ button: 'right' });
  await lines.filter({ hasText: `Quitter la file : ${bgTitle}` }).click();
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.bgQueue)).toBeNull();
  await expect(eye).toBeVisible();
  await eye.click({ button: 'right' });
  await expect(lines).toHaveText(['Quitter la file', 'Annuler']);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // Right click on the pill, leave the last queue: nothing is left on screen.
  await pill.click({ button: 'right' });
  await lines.filter({ hasText: /^Quitter la file$/ }).click();
  await expect(eye).toBeHidden();
  await expect(pill).toBeHidden();
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.queue?.phase ?? null)).not.toBe('queue');

  // A battleground alone: a left click opens the finder on its tab.
  await page.evaluate(() => {
    if (!(window as any).__ga.game.dispatch({ type: 'bgQueue', bg: 'bg:3' })) throw new Error('the battleground queue did not start');
  });
  await expect(eye).toBeVisible();
  await eye.click();
  await expect(page.locator('#wLfg')).toBeVisible();
  await expect(page.locator('#wLfg .cat[data-c="bg"]')).toHaveClass(/\bon\b/);
  expect(errors).toEqual([]);
});
