import { expect, test, type Page } from '@playwright/test';

/*
 * The hero's hands in a fight (issue #483, sim/hand.ts, ui/hud.ts targetCastFrame, ui/menubar.ts barUrgent): in a frozen zone
 * fight a rogue whose target casts sees the cast row under the target frame (#tcast, « Clic : Coup de pied »); a click on it cuts the
 * cast now and the row turns grey (« Prêt dans N s »). With the hero under 50 % life its emergency cell glows (.urgent), and a
 * click casts it (cooldown set, the slot not picked up). Screenshots at 1152 and 1512 wide land in test-results/screens/.
 * Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

const save = { v: 4, name: 'Ombrelame', race: 'humain', gender: 'm', cls: 'Voleur', level: 18, xp: 0, zone: 'zone:40', settings: { autoTravel: true }, savedAt: Date.now() };

async function startFight(page: Page): Promise<void> {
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
  await page.evaluate(() => (window as any).__ga.setSpeed(4));
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    return g.mode === 'zone' && g.zone.phase === 'fight' && !!g.zone.fight?.combat.units.get('hero');
  }), { timeout: 120_000, intervals: [50] }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

test('a click on the foe\'s cast interrupts it, and a click on a glowing cooldown casts it', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startFight(page);

  // The foe in front casts a Frostbolt, started now.
  const cast = await page.evaluate(() => {
    const ga = (window as any).__ga;
    const f = ga.game.zone.fight.combat;
    const hero = f.units.get('hero');
    const foe = f.units.get(ga.game.zone.fight.foeIds[0]);
    hero.hp = hero.stats.hpMax;
    hero.target = foe.id;
    hero.stunnedUntil = 0;
    hero.casting = null;
    for (const c of hero.cds.keys()) hero.cds.delete(c);
    hero.gcdUntil = 0;
    const spell = Object.values(ga.game.content.spells as Record<string, any>).find((s: any) => s.line === 'Frostbolt');
    foe.casting = { spell, target: 'hero', start: f.now, until: f.now + 3000 };
    const kick = hero.rotation.find((r: any) => r.cond === 'interrupt');
    return { kick: kick?.spell.id as number | undefined, foe: foe.id as string };
  });
  expect(cast.kick).toBeTruthy();

  const row = page.locator('#tcast');
  await expect(row).toBeVisible();
  await expect(page.locator('#tcastl')).toContainText('Clic : Coup de pied');
  await page.screenshot({ path: `${SHOTS}/hand-cast-row-1152.png` });
  await page.setViewportSize({ width: 1512, height: 700 });
  await page.screenshot({ path: `${SHOTS}/hand-cast-row-1512.png` });

  // Kick is a melee yellow cast and can miss, dodge or be parried, as in Classic (a seed's first roll may): a click that was answered by a miss is tried again, the hero's
  // cooldowns cleared and the foe casting once more; the click itself, and the cut it makes when it hits, are what is checked.
  const answered = (kick: number) => page.evaluate((k) => {
    const f = (window as any).__ga.game.zone.fight.combat;
    const mine = f.log.filter((r: any) => r.by === 'hero' && (r.kind === 'interrupt' || (r.spell === k && r.kind !== 'cast')));
    return mine.some((r: any) => r.kind === 'interrupt') ? 'interrupt' : mine[0]?.kind ?? null; // (the cut's own record names the spell it cut)
  }, kick);
  for (let tries = 0; tries < 8; tries++) {
    await row.click();
    await expect.poll(() => answered(cast.kick!)).not.toBeNull();
    if ((await answered(cast.kick!)) === 'interrupt') break;
    await page.evaluate((id) => {
      const f = (window as any).__ga.game.zone.fight.combat;
      const hero = f.units.get('hero');
      f.log.length = 0;
      for (const c of hero.cds.keys()) hero.cds.delete(c);
      hero.catCds?.clear();
      hero.gcdUntil = 0;
      const foe = f.units.get(id);
      foe.casting = { spell: Object.values((window as any).__ga.game.content.spells as Record<string, any>).find((s: any) => s.line === 'Frostbolt'), target: 'hero', start: f.now, until: f.now + 3000 };
    }, cast.foe);
  }
  await expect.poll(() => page.evaluate((id) => (window as any).__ga.game.zone.fight.combat.units.get(id).casting === null, cast.foe)).toBe(true);
  const kicked = await page.evaluate(({ id, kick }) => {
    const f = (window as any).__ga.game.zone.fight.combat;
    return { cut: f.units.get(id).casting === null, cd: [...f.units.get('hero').cds.values(), ...f.units.get('hero').catCds.values()].some((t: number) => t > f.now), kick };
  }, { id: cast.foe, kick: cast.kick });
  expect(kicked.cut).toBe(true);
  expect(kicked.cd).toBe(true);

  // Another cast while the kick is cooling down: the row is there and grey.
  await page.evaluate((id) => {
    const ga = (window as any).__ga;
    const f = ga.game.zone.fight.combat;
    const foe = f.units.get(id);
    foe.casting = { spell: Object.values(ga.game.content.spells as Record<string, any>).find((s: any) => s.line === 'Frostbolt'), target: 'hero', start: f.now, until: f.now + 3000 };
  }, cast.foe);
  await expect(page.locator('#tcastl')).toContainText('Prêt dans');
  await expect(row).toHaveClass(/wait/);
  await page.screenshot({ path: `${SHOTS}/hand-cast-row-wait-1512.png` });

  // The hero under 50 % life: its emergency cell glows.
  await page.evaluate(() => {
    const hero = (window as any).__ga.game.zone.fight.combat.units.get('hero');
    hero.hp = hero.stats.hpMax * 0.4;
  });
  const urgent = page.locator('#abar .slot.rot.urgent');
  await expect(urgent.first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/hand-urgent-1512.png` });
  await page.setViewportSize({ width: 1152, height: 700 });
  await page.screenshot({ path: `${SHOTS}/hand-urgent-1152.png` });

  const line = await urgent.first().getAttribute('data-spell');
  expect(line).toBeTruthy();
  await urgent.first().click();
  await expect.poll(() => page.evaluate((l) => {
    const ga = (window as any).__ga;
    const f = ga.game.zone.fight.combat;
    const hero = f.units.get('hero');
    const r = hero.rotation.find((x: any) => x.line === l);
    return (hero.cds.get(r.spell.id) ?? 0) > f.now || (r.spell.category && (hero.catCds.get(r.spell.category) ?? 0) > f.now) || hero.casting !== null;
  }, line!)).toBe(true);
  // A click casts, it does not pick the slot up.
  expect(await page.evaluate(() => (window as any).__ga.UI?.pick ?? null)).toBeNull();
  await page.screenshot({ path: `${SHOTS}/hand-urgent-cast-1152.png` });

  expect(errors).toEqual([]);
});
