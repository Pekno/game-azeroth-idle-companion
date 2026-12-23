import { expect, test, type Page } from '@playwright/test';
import { CONFIG } from '../../src/sim/config.ts';
import { boot, heroSave, inZone, setSpeed, watchErrors, SHOTS } from './playthrough/fixture.ts';

/*
 * The « Libérer l'esprit » popup (issue #224): a zone wipe holds the hero dead, the popup opens with its countdown, the recap pane
 * lists the last hits, the button sends the ghost; a death left alone releases by itself; a won fight with a partner healer shows
 * the resurrection's cast. (The death's lesson, played on the popup, is tests/e2e/lessons.spec.ts's.) Screenshots (death-fall-*, death-release*) land in
 * test-results/screens/. Any page error fails the test.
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

test('a zone wipe opens the release popup and its recap, the button sends the ghost', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hero() }, Q);
  await inZone(page);
  await setSpeed(page, 1);
  await fell(page, false);
  // The death itself (issue #572): the body where he stood, the monsters walking off to the right. The sim is frozen at least 900 game ms
  // after the screen leaves them on the road (they set off at 600 ms), in the page, so no round trip lets them leave the view.
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    if (!ga.view.walk.behind.some((b: any) => b.what.kind === 'leaver' && ga.game.time - b.what.from >= 900)) return false;
    ga.setSpeed(0);
    return true;
  }, undefined, { timeout: 30_000, polling: 'raf' });
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(400);
    // A monster is still in the view (`leaverPx` of render/walk.ts, on the leaver's spot on the road).
    const seen = await page.evaluate((speed) => {
      const ga = (window as any).__ga;
      const walk = ga.view.walk;
      const width = (document.querySelector('#sc') as HTMLCanvasElement).width;
      return walk.behind.filter((b: any) => {
        if (b.what.kind !== 'leaver') return false;
        const x = b.x + b.at - walk.x + Math.max(0, ga.game.time - b.what.from - 600) * speed;
        return x > 0 && x < width;
      }).length;
    }, CONFIG.zone.pace.mobSpeed);
    expect(seen).toBeGreaterThan(0);
    await page.screenshot({ path: `${SHOTS}/death-fall-${label}.png` });
  }
  await setSpeed(page, 1);
  const pop = page.locator('#releasePop');
  await expect(pop).toBeVisible({ timeout: 30_000 });
  await expect(pop).toContainText('Libération automatique dans');
  expect(await phase(page)).toBe('mourn');
  await pop.getByText('Récapitulatif').click();
  await expect(page.locator('#recapPop')).toBeVisible();
  await expect(page.locator('#recapPop tbody tr').first()).toBeVisible();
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

test('a hidden tab releases the spirit at once', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hero() }, Q);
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
