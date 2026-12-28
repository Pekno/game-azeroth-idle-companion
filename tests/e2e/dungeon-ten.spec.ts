import { expect, test } from '@playwright/test';

/*
 * A dungeon made for ten (Upper Blackrock Spire, CONFIG.dungeon.seats), on screen: the finder fills ten seats (the queue's pips, the
 * proposal's ten ready marks), the run's party column is the raid frames' two groups of five, the tracker says « Donjon (10) ». Played at
 * the two ends of the window's ratio (1152 and 1512 wide screen). Screenshots land in test-results/screens/. Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

const save = { v: 4, name: 'Dix', race: 'humain', gender: 'f', cls: 'Mage', level: 58, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };

test('Upper Blackrock Spire is queued and played with ten', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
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

  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(1);
    if (!ga.game.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: ['dungeon:229:2'] })) throw new Error('the queue did not start');
  });
  // The finder looks for ten.
  const seats = () => page.evaluate(() => (window as any).__ga.game.queue?.slots.length ?? 0);
  expect(await seats()).toBe(10);
  await page.locator('#qbtn').hover();
  await expect(page.locator('#tip')).toContainText('Rochenoire');
  await page.screenshot({ path: `${SHOTS}/23-ten-queue.png` });

  // The proposal: ten ready marks.
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  // It lasts 12 s of game, 1.5 s at x8, less than a loaded runner takes to see it and click: the game is frozen in the page on the frame it comes.
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    if (ga.game.queue?.phase !== 'prop') return false;
    ga.setSpeed(0);
    return true;
  }, undefined, { timeout: 120_000, polling: 'raf' });
  await page.locator('#pin').click();
  await expect(page.locator('.lfgdmate')).toHaveCount(10);
  await page.screenshot({ path: `${SHOTS}/23-ten-proposal.png` });
  // (A stranger may refuse once: the next proposal is accepted by itself.)
  await page.evaluate(() => {
    (window as any).__ga.game.settings.autoAccept = true;
    (window as any).__ga.setSpeed(8);
  });

  // The run: two groups of five in the frames.
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run?.others.length ?? 0), { timeout: 60_000, intervals: [100] }).toBe(5);
  await expect(page.locator('#party .rfg')).toHaveCount(2);
  await expect(page.locator('#party .rfc')).toHaveCount(10);
  await expect(page.locator('#tracker')).toContainText('Donjon (10)');
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run?.mode as string), { timeout: 120_000, intervals: [100] }).toBe('fight');
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  for (const [w, h] of [[1152, 648], [1512, 648]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/23-ten-run-${w}.png` });
  }
  expect(errors).toEqual([]);
});

const shaman = { v: 4, name: 'Totem', race: 'orc', gender: 'm', cls: 'Chaman', level: 58, xp: 0, zone: 'zone:17', settings: { autoTravel: true }, savedAt: Date.now() };

test('A shaman\'s totems stand by him on the dungeon floor', async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s));
    sessionStorage.setItem('e2e-seeded', '1');
  }, shaman);
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });

  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(1);
    if (!ga.game.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: ['dungeon:229:2'] })) throw new Error('the queue did not start');
    ga.game.settings.autoAccept = true;
    ga.setSpeed(8);
  });
  // The first fight with a totem planted.
  await expect
    .poll(
      () => page.evaluate(() => {
        const run = (window as any).__ga.game.run;
        return run?.mode === 'fight' ? (run.fight?.combat?.totems?.length ?? 0) : 0;
      }),
      { timeout: 200_000, intervals: [100] },
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  // (Speed 0 leaves the scene canvas blank in this build: play on at ×1 for the shot.)
  await page.addStyleTag({ content: '#chatbox,#tracker{visibility:hidden!important}' });
  for (const [w, h] of [[1152, 648], [1512, 648]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/24-dungeon-totems-${w}.png` });
  }
  expect(await page.evaluate(() => (window as any).__ga.game.run.fight.combat.totems.length)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
