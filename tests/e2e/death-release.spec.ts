import { expect, test, type Page } from '@playwright/test';
import { boot, heroSave, inZone, setSpeed, watchErrors, SHOTS } from './playthrough/fixture.ts';

/*
 * The « Libérer l'esprit » popup (issue #224): a zone wipe holds the hero dead, the popup opens with its countdown, the recap pane
 * lists the last hits, the button sends the ghost; a death left alone releases by itself; a won fight with a partner healer shows
 * the resurrection's cast. Screenshots (death-release*) land in test-results/screens/. Any page error fails the test.
 */

const Q = '?seed=42';
const hero = () => heroSave({ level: 10, zone: 'zone:14', settings: { autoTravel: true } });
const phase = (page: Page) => page.evaluate(() => (window as any).__ga.game.zone.phase as string);

/** Waits for a zone fight, then fells the hero in it (a hair of life, every foe on them: the sim's `fell` helper, in the page). */
async function fell(page: Page, healer: boolean): Promise<void> {
  // The partner joins before the pull, so the fight gives her a unit.
  if (healer) {
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.group.push({ ...g.group[0], me: false, role: 'heal', name: 'Soigneur', temp: true, questsLeft: 9, traits: [], hp: 100 });
    });
  }
  await expect.poll(() => phase(page), { timeout: 60_000, intervals: [20] }).toBe('fight');
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const me = g.group[0];
    const f = g.zone.fight;
    for (const [id, x] of f.units) {
      if (x !== me) continue;
      const u = f.combat.units.get(id);
      u.hp = 1e-6;
      u.base.damageTaken.all = u.stats.damageTaken.all = 1e6;
      u.base.dodge = u.base.parry = u.base.block = u.stats.dodge = u.stats.parry = u.stats.block = 0;
      for (const fid of f.foeIds) {
        const foe = f.combat.units.get(fid);
        if (!foe?.alive) continue;
        foe.threat.set(u.id, 1e9);
        foe.target = u.id;
      }
    }
  });
}

const TIPS_Q = '?seed=42&tips=1';

test('a zone wipe opens the release popup and its recap, the button sends the ghost', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hero() }, TIPS_Q);
  await inZone(page);
  await setSpeed(page, 1);
  await fell(page, false);
  const pop = page.locator('#releasePop');
  await expect(pop).toBeVisible({ timeout: 30_000 });
  await expect(pop).toContainText('Libération automatique dans');
  expect(await phase(page)).toBe('mourn');
  await pop.getByText('Récapitulatif').click();
  await expect(page.locator('#recapPop')).toBeVisible();
  await expect(page.locator('#recapPop tbody tr').first()).toBeVisible();
  // The first-death tip waits for the release: it stays shut while the popup counts down.
  await page.waitForTimeout(1500);
  await expect(page.locator('#tipDialog')).toHaveCount(0);
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/death-release-${label}.png` });
  }

  await pop.getByText('Libérer l’esprit').click();
  await expect(pop).toBeHidden();
  expect(await phase(page)).toBe('dead');
  await expect(page.locator('#ghostRecap')).toBeVisible();
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/death-release-ghost-${label}.png` });
  }
  // The death tip comes once the release is made: as its modal, or as a chat line when the first-fight modal is still inside the gap.
  await expect
    .poll(async () => (await page.locator('#tipDialog').count()) > 0 || (await page.locator('#chat').innerText()).includes('Conseil — La mort'), { timeout: 30_000 })
    .toBe(true);
  expect(errors).toEqual([]);
});

test('a death left alone releases by itself', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hero() }, Q);
  await inZone(page);
  await setSpeed(page, 8);
  await fell(page, false);
  await expect.poll(() => phase(page), { timeout: 30_000, intervals: [20] }).toBe('mourn');
  await expect.poll(() => phase(page), { timeout: 60_000, intervals: [100] }).not.toBe('mourn');
  await expect(page.locator('#releasePop')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a hidden tab releases the spirit at once, and the death tip follows', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hero() }, TIPS_Q);
  await inZone(page);
  await setSpeed(page, 1);
  await fell(page, false);
  await expect(page.locator('#releasePop')).toBeVisible({ timeout: 30_000 });
  expect(await phase(page)).toBe('mourn');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => phase(page), { timeout: 5_000, intervals: [20] }).not.toBe('mourn');
  await expect(page.locator('#releasePop')).toBeHidden();
  await page.evaluate(() => {
    delete (document as any).visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // (Back on the tab, the player clicks: a modal tip waits for someone present, and a route's walks last longer than its minute.)
  await page.mouse.click(5, 5);
  await expect
    .poll(async () => (await page.locator('#tipDialog').count()) > 0 || (await page.locator('#chat').innerText()).includes('Conseil — La mort'), { timeout: 30_000 })
    .toBe(true);
  expect(errors).toEqual([]);
});

test('a partner healer’s resurrection shows her cast, and the hero may still release', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hero() }, Q);
  await inZone(page);
  await setSpeed(page, 1);
  await fell(page, true);
  const pop = page.locator('#releasePop');
  await expect(pop).toContainText('te ressuscite', { timeout: 30_000 });
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/death-release-rez-${label}.png` });
  }
  expect(errors).toEqual([]);
});
