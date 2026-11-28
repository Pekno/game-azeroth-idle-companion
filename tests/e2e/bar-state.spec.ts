import { expect, test, type Page } from '@playwright/test';

/*
 * The action bar's dimmed cells (ui/menubar.ts barLooks, sim/bar-state.ts): in a frozen zone fight a rogue with no energy and no
 * combo points sees its builders blue (.oom) and its finisher dim (.dim); with energy and points they are plain again; the
 * same reads in a dungeon's fight, where the sweeps follow the hero's global cooldown too. The same frozen fight also holds the
 * combo points' check (ui/combo.ts): four points put on the monster the target frame shows sit as five sockets on an arc round
 * its portrait, four of them with a gem; on another monster they are gone. Screenshots land in test-results/screens/.
 * Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

const save = { v: 4, name: 'Ombrelame', race: 'humain', gender: 'm', cls: 'Voleur', level: 12, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };

const looks = (page: Page) => page.evaluate(() => {
  const out: Record<string, string> = {};
  document.querySelectorAll<HTMLElement>('#abar .slot.rot[data-spell]').forEach((e) => {
    out[e.dataset.spell!] = ['oom', 'dim', 'far'].filter((c) => e.classList.contains(c)).join(' ');
  });
  return out;
});

test('a spell the hero cannot use for now dims on the bar, in a zone and in a dungeon', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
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
  await page.evaluate(() => (window as any).__ga.setSpeed(4));

  // Wait for a zone fight.
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    return g.mode === 'zone' && g.zone.phase === 'fight' && !!g.zone.fight?.combat.units.get('hero');
  }), { timeout: 120_000, intervals: [50] }).toBe(true);

  // A zone fight, frozen: no energy, no points.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(0);
    const hero = ga.game.zone.fight.combat.units.get('hero');
    hero.pow = 0;
    hero.combo = 0;
    hero.comboOn = null;
  });
  await expect(page.locator('#abar .slot.rot.oom')).not.toHaveCount(0);
  // The bar reads the unit once a frame: a cell may still wear the look of the fight's state before the freeze.
  await expect.poll(async () => (await looks(page))['Eviscerate'], { timeout: 3000, intervals: [50] }).toBe('dim');
  const dry = await looks(page);
  const lines = Object.keys(dry);
  expect(lines).toContain('Eviscerate');
  const builders = lines.filter((l) => dry[l] === 'oom');
  expect(builders.length).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/24-bar-dim.png` });
  const b = (await page.locator('#abar').boundingBox())!;
  await page.screenshot({ path: `${SHOTS}/24-bar-dim-zoom.png`, clip: { x: Math.max(0, b.x - 6), y: Math.max(0, b.y - 6), width: b.width + 12, height: b.height + 12 } });

  // Energy and points on the monster the hero targets: plain again.
  await page.evaluate(() => {
    const hero = (window as any).__ga.game.zone.fight.combat.units.get('hero');
    const f = (window as any).__ga.game.zone.fight;
    hero.pow = 100;
    hero.combo = 4;
    hero.comboOn = hero.target ?? f.foeIds[0];
  });
  await expect(page.locator('#abar .slot.rot.oom')).toHaveCount(0);
  await expect(page.locator('#abar .slot.rot[data-spell="Eviscerate"]')).not.toHaveClass(/dim/);
  await page.screenshot({ path: `${SHOTS}/24-bar-ready.png` });

  // The combo points on the target frame (was combo.spec.ts): four points on the first foe, the frame shows them while they are on the monster shown.
  await page.evaluate(() => {
    const f = (window as any).__ga.game.zone.fight;
    const hero = f.combat.units.get('hero');
    hero.combo = 4;
    hero.comboOn = f.foeIds[0];
  });
  await expect(page.locator('#combo')).not.toHaveAttribute('hidden', '');
  await expect(page.locator('#combo .cps')).toHaveCount(5);
  await expect(page.locator('#combo .cpg')).toHaveCount(4);
  await expect(page.locator('#combo')).toHaveAttribute('data-stip', 'Points de combo : 4');
  await page.screenshot({ path: `${SHOTS}/23-combo.png` });
  const tb = (await page.locator('#target').boundingBox())!;
  await page.screenshot({ path: `${SHOTS}/23-combo-target.png`, clip: { x: Math.max(0, tb.x - 20), y: Math.max(0, tb.y - 20), width: tb.width + 80, height: tb.height + 60 } });
  // The points are the frame's own size and stack over its picture, on the plain, elite (gold dragon) and rare (silver dragon) frames.
  await expect(page.locator('#combo .cps').first()).toHaveCSS('width', '12px');
  // The last point stops above the level badge, never on it (the level reads whole).
  const clearsLevel = async () => {
    const lv = (await page.locator('#target .tlv').boundingBox())!;
    const last = (await page.locator('#combo .cps').last().boundingBox())!;
    const hit = last.x < lv.x + lv.width && last.x + last.width > lv.x && last.y < lv.y + lv.height && last.y + last.height > lv.y;
    expect(hit, `last point ${JSON.stringify(last)} vs level ${JSON.stringify(lv)}`).toBe(false);
  };
  await clearsLevel();
  const comboOver = () => page.evaluate(() => {
    const z = (sel: string) => Number.parseInt(getComputedStyle(document.querySelector(sel)!).zIndex, 10);
    return { combo: z('#combo'), frame: z('#target .ufr') };
  });
  const over = await comboOver();
  expect(over.combo).toBeGreaterThan(over.frame);
  const shot = { x: Math.max(0, tb.x - 20), y: Math.max(0, tb.y - 20), width: tb.width + 80, height: tb.height + 60 };
  const rank0 = await page.evaluate(() => (window as any).__ga.game.zone.fight.rank);
  const frameSrc = () => page.locator('#target .ufr').getAttribute('src');
  for (const [rank, name] of [['elite', 'elite'], ['rare', 'rare']] as const) {
    const before = await frameSrc();
    await page.evaluate((r) => { (window as any).__ga.game.zone.fight.rank = r; }, rank);
    // The frame is rewritten with the rank's own picture (gold, then silver dragon): wait for it before looking.
    await expect.poll(frameSrc).not.toBe(before);
    await expect(page.locator('#combo .cps')).toHaveCount(5);
    const o = await comboOver();
    expect(o.combo).toBeGreaterThan(o.frame);
    await clearsLevel();
    await page.screenshot({ path: `${SHOTS}/23-combo-${name}.png`, clip: shot });
  }
  await page.evaluate((r) => { (window as any).__ga.game.zone.fight.rank = r; }, rank0);
  // Points built on another monster are not shown on this one.
  await page.evaluate(() => {
    (window as any).__ga.game.zone.fight.combat.units.get('hero').comboOn = 'elsewhere';
  });
  await expect(page.locator('#combo')).toHaveAttribute('hidden', '');

  // The fight ends: no cell stays red from a state of the fight.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(8);
  });
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.phase !== 'fight'), { timeout: 120_000, intervals: [100] }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect(page.locator('#abar .slot.rot.far')).toHaveCount(0);

  // A dungeon: the same bar reads the run's fight.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    g.group.length = 1;
    g.touch('party');
    ga.setSpeed(8);
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
  });
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.queue?.phase === 'prop' && !g.queue.meReady) g.dispatch({ type: 'acceptProposal' });
    if (g.queue?.phase === 'go') g.dispatch({ type: 'enterDungeon' });
    return g.mode === 'dungeon' && !!g.run?.fight?.combat?.units.get('hero');
  }), { timeout: 240_000, intervals: [100] }).toBe(true);
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(0);
    const c = ga.game.run.fight.combat;
    const hero = c.units.get('hero');
    hero.pow = 0;
    hero.combo = 0;
    hero.comboOn = null;
    hero.gcdUntil = c.now + 1200;
  });
  await expect(page.locator('#abar .slot.rot.oom')).not.toHaveCount(0);
  await expect.poll(async () => (await looks(page))['Eviscerate'], { timeout: 3000, intervals: [50] }).toBe('dim');
  // The global cooldown sweeps the cells in a dungeon too.
  await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('cd0')!).getPropertyValue('--cd'))), { timeout: 3000, intervals: [50] }).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/24-bar-dungeon.png` });
  expect(errors).toEqual([]);
});
