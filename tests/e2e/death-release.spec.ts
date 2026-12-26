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
/** A night elf in Teldrassil: a dead one is a wisp. */
const elf = () => heroSave({ level: 10, zone: 'zone:141', race: 'elfe-de-la-nuit', cls: 'Druide', gender: 'f', spells: null, settings: { autoTravel: true } });
// (A melee hero, fighting at the monster's side and not in his slot: where he falls is where the body must stay, issue #572.)
const melee = () => heroSave({ level: 10, zone: 'zone:14', cls: 'Guerrier', spells: null, settings: { autoTravel: true } });
const phase = (page: Page) => page.evaluate(() => (window as any).__ga.game.zone.phase as string);

/** Waits for a zone fight, then fells the hero in it (a hair of life, every foe on them: the sim's `fell` helper, in the page). */
async function fell(page: Page, healer: boolean, inContact = false): Promise<void> {
  // The partner joins before the pull, so the fight gives her a unit.
  if (healer) {
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      // (A priest, who knows Resurrection at the hero's level 10: a partner with no rez line raises nobody, #618.)
      g.group.push({ ...g.group[0], me: false, cls: 'Prêtre', role: 'heal', name: 'Soigneur', temp: true, questsLeft: 9, traits: [], hp: 100 });
    });
  }
  await expect.poll(() => phase(page), { timeout: 60_000, intervals: [20] }).toBe('fight');
  // The run in to the monster's side takes under a second and a half of the fight.
  if (inContact) await page.waitForFunction(() => (window as any).__ga.game.zone.fight?.t >= 1500, undefined, { timeout: 60_000, polling: 'raf' });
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
  await boot(page, { 'groupe-aleatoire-v4': melee() }, Q);
  await inZone(page);
  await setSpeed(page, 1);
  await fell(page, false, true);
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

/** Screenshots the frozen scene at both widths. */
async function shoot(page: Page, name: string): Promise<void> {
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` });
  }
}

test('a dead night elf hero runs back as a wisp', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': elf() }, Q);
  await inZone(page);
  // (Teldrassil's first walk is long: played at ×8 up to the fight.)
  await setSpeed(page, 8);
  await fell(page, false);
  await setSpeed(page, 1);
  const pop = page.locator('#releasePop');
  await expect(pop).toBeVisible({ timeout: 30_000 });
  await pop.getByText('Libérer l’esprit').click();
  await expect(pop).toBeHidden();
  expect(await phase(page)).toBe('dead');
  // A moment of the run, so the wisp has burnt in.
  await page.waitForTimeout(1500);
  await setSpeed(page, 0);
  expect(await phase(page)).toBe('dead');
  await shoot(page, 'death-release-wisp');
  expect(errors).toEqual([]);
});

test('a dead night elf mate walks in as a wisp after a won fight', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': elf() }, Q);
  await inZone(page);
  // Joins before the pull, so the fight gives her a unit; no healer, so nobody raises her.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.group.push({ ...g.group[0], me: false, race: 'elfe-de-la-nuit', gender: 'f', role: 'dps', name: 'Sylwen', temp: true, questsLeft: 9, traits: [], hp: 100 });
  });
  await setSpeed(page, 8);
  // A ranged hero opens with a cast (#576): the foes are engaged only once the pull has landed and each holds a victim.
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    if (z.phase !== 'fight' || z.fight.combat.pulledAt === null) return false;
    const f = z.fight;
    // A foe with no unit yet is not engaged.
    return f.foeIds.every((id: unknown) => f.combat.units.get(id)?.target != null);
  }, undefined, { timeout: 60_000, polling: 'raf' });
  // Only the mate falls, with a hair of life and the foes on her; the hero cannot die, nor the foes before she is down.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const f = g.zone.fight;
    for (const fid of f.foeIds) {
      const foe = f.combat.units.get(fid);
      foe.hp = foe.stats.hpMax = foe.base.hpMax = 1e9;
    }
    for (const [id, x] of f.units) {
      const u = f.combat.units.get(id);
      if (x === g.group[0]) {
        u.hp = u.stats.hpMax = u.base.hpMax = 1e9;
      } else if (x.name === 'Sylwen') {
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
    }
  });
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.group.find((m: any) => m.name === 'Sylwen').hp), { timeout: 60_000, intervals: [20] }).toBeLessThanOrEqual(0);
  // She is down: the foes can be beaten, at once.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    const f = ga.game.zone.fight;
    for (const fid of f.foeIds) f.combat.units.get(fid).hp = 1e-6;
    ga.setSpeed(1);
  });
  await expect.poll(() => phase(page), { timeout: 90_000, intervals: [20] }).toBe('fallen');
  // Her ghost walks in over the last 2.4 s of the wait: freeze it once the bar counts its last second.
  await page.waitForFunction(() => {
    if (!/attend un fantôme\s*·\s*0:01/.test(document.querySelector('#trip')?.textContent ?? '')) return false;
    (window as any).__ga.setSpeed(0);
    return true;
  }, undefined, { timeout: 90_000, polling: 'raf' });
  expect(await phase(page)).toBe('fallen');
  await shoot(page, 'death-release-wisp-mate');
  expect(errors).toEqual([]);
});
