import { expect, test } from '@playwright/test';

/*
 * A mage's Polymorph is drawn as the sheep (render/combat.ts, monsters.ts foeDress, ui/hud.ts): in a zone fight against two monsters or
 * more, the monster the mage sheeps is drawn from the sheep's sheet, wanders side to side about its spot, and the target frame wears the
 * sheep's face when it is the one shown. The sim is frozen once the sheep is on screen (`setSpeed(0)`: the wander runs on game time, so
 * the frozen game holds it still), then let run a little, to prove it moves. Screenshots land in test-results/screens/. Any page
 * error fails the test.
 */

const SHOTS = 'test-results/screens';

test.use({ deviceScaleFactor: 2 });

const save = { v: 4, name: 'Moutonneur', race: 'humain', gender: 'm', cls: 'Mage', level: 16, xp: 0, zone: 'zone:12', settings: { autoTravel: false, invitePolicy: 'all' }, savedAt: Date.now() };

test('a Polymorphed monster is drawn as a sheep that wanders side to side while the pack fights on', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify({ ...s, savedAt: Date.now() }));
    sessionStorage.setItem('e2e-seeded', '1');
  }, save);
  // (The two-monster fight is built by hand: a tank and a healer of the group make the next pull two monsters (sim/road.ts zonePull), whatever the seed brings.)
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  // A seeded save has read no notes: they open over the select (ui/notes.ts) and take the first key.
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.invitePolicy = 'none';
    const mate = (name: string, cls: string, race: string, role: string) => ({ name, cls, race, gender: 'm', role, traits: [], known: [], hp: 100, mana: 100, level: 16 });
    g.group.push(mate('Rempart', 'Guerrier', 'nain', 'tank'), mate('Lumiere', 'Prêtre', 'humain', 'heal'));
    g.touch('party');
    (window as any).__ga.setSpeed(8);
  });

  let found0: { i: number; foes: number; auras: string[]; alive: number } | null = null;
  // A fight with two monsters or more where the sheep is on the screen: the sim has laid it (an aura with a morph) and the choreography draws it.
  const seen = () => page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    const f = g.zone.fight;
    if (g.mode !== 'zone' || g.zone.phase !== 'fight' || !f || f.foeIds.length < 2) return null;
    const i = f.foeIds.findIndex((id: string) => ga.view.choreo.morphOf(f.foeIds.indexOf(id)) !== null);
    if (i < 0) return null;
    const units = f.foeIds.map((id: string) => f.combat.units.get(id));
    // The pack fights on: another monster still stands beside the sheep, and the sheep itself is alive.
    if (units.filter((u: any) => u.alive).length < 2 || !units[i].alive || !units[i].auras.some((a: any) => a.spell.name === 'Polymorph')) return null;
    // Freeze in the same step that sees it: a pack fight can drop the sheep between two round trips.
    ga.setSpeed(0);
    return { i, foes: f.foeIds.length, auras: units[i].auras.map((a: any) => a.spell.name), alive: units.filter((u: any) => u.alive).length };
  });
  await expect.poll(async () => { const r = await seen(); if (r) found0 = r; return r; }, { timeout: 180_000, intervals: [60] }).not.toBeNull();
  const found = found0!;
  expect(found.auras).toContain('Polymorph');
  expect(found.alive).toBeGreaterThanOrEqual(2);

  const probe = () => page.evaluate((i) => {
    const ga = (window as any).__ga;
    const c = ga.view.choreo;
    const f = ga.game.zone.fight;
    return { x: c.foeX(i), morph: c.morphOf(i), front: c.front, t: f.t, spot: null };
  }, found.i);
  const a = await probe();
  expect(a.morph).not.toBeNull();
  // The target frame is the monster in front: not the sheep while another stands.
  expect(a.front.i).not.toBe(found.i);
  expect(a.front.morph).toBeNull();

  const box = (await page.locator('#sc').boundingBox())!;
  const k = box.width / (await page.locator('#sc').evaluate((c) => (c as HTMLCanvasElement).width));
  // A strip of the scene round the pack, enlarged by the screen's own scale.
  const clipOf = (x: number) => ({ x: Math.max(0, box.x + (x - 45) * k), y: box.y + 111 * k, width: Math.min(90 * k, box.width), height: 70 * k });
  await page.screenshot({ path: `${SHOTS}/24-polymorph-a.png`, clip: clipOf(a.x) });
  await page.screenshot({ path: `${SHOTS}/24-polymorph-pack.png`, clip: { x: box.x, y: box.y, width: box.width, height: box.height } });

  // Let the game run a few seconds: the sheep walks on (the wander runs on game time) while it lasts.
  const moved = await expect
    .poll(async () => {
      await page.evaluate(() => (window as any).__ga.setSpeed(1));
      await page.waitForTimeout(700);
      await page.evaluate(() => (window as any).__ga.setSpeed(0));
      const b = await probe();
      return b.morph !== null ? Math.abs(b.x - a.x) : -1;
    }, { timeout: 30_000, intervals: [50] })
    .toBeGreaterThan(2)
    .then(() => true, () => false);
  const b = await probe();
  if (b.morph !== null) await page.screenshot({ path: `${SHOTS}/24-polymorph-b.png`, clip: clipOf(b.x) });
  expect(moved, `the sheep stood still: ${a.x} then ${b.x}`).toBe(true);
  expect(Math.abs(b.x - a.x)).toBeLessThanOrEqual(24 + 1e-6);
  expect(errors).toEqual([]);
});

test('the target frame wears the sheep’s face when the sheep is the target, and the monster’s name', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify({ ...s, savedAt: Date.now() }));
    sessionStorage.setItem('e2e-seeded', '1');
  }, save);
  await page.goto('/?seed=11');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  // A seeded save has read no notes: they open over the select (ui/notes.ts) and take the first key.
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(4));
  // A lone monster in a fight, frozen: sheeped by hand with the engine's own Polymorph, it is the only one, so the frame shows the sheep.
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    return g.mode === 'zone' && g.zone.phase === 'fight' && g.zone.fight?.foeIds.length === 1 && !!g.zone.fight.combat.units.get('hero');
  }), { timeout: 120_000, intervals: [50] }).toBe(true);
  const name = await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(0);
    const f = ga.game.zone.fight;
    const foe = f.combat.units.get(f.foeIds[0]);
    // The party holds its blows (a blow would break the spell at once).
    for (const u of f.combat.party) { u.stunnedUntil = f.combat.now + 30_000; u.casting = null; }
    const spell = Object.values(ga.game.content.spells).find((s: any) => s.name === 'Polymorph' && s.morph) as any;
    foe.auras.push({ id: spell.id, kind: 'stun', key: 'poly', by: 'hero', target: foe.id, until: f.combat.now + 20_000, amount: 0, school: 'arcane', stacks: 1, spell, effect: 0 });
    foe.stunnedUntil = f.combat.now + 20_000;
    f.combat.rec('gain', 'hero', foe.id, spell.id, 'arcane', 0);
    return foe.name as string;
  });
  const before = await page.locator('#target .por').getAttribute('src');
  // Let the record play out on screen (a lag of 250 ms of game time), then freeze again.
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await expect.poll(() => page.evaluate(() => (window as any).__ga.view.choreo.morphOf(0)), { timeout: 20_000, intervals: [50] }).not.toBeNull();
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect.poll(() => page.locator('#target .por').getAttribute('src'), { timeout: 5000 }).not.toBe(before);
  await expect(page.locator('#target .urow')).toContainText(name.slice(0, 6));
  // A mage has no stance bar (the four classes with a posture have it: stancebar.spec.ts).
  await expect(page.locator('#stancebar')).toBeHidden();
  const b = (await page.locator('#target').boundingBox())!;
  await page.screenshot({ path: `${SHOTS}/24-polymorph-target.png`, clip: { x: Math.max(0, b.x - 20), y: Math.max(0, b.y - 20), width: b.width + 80, height: b.height + 60 } });
  expect(errors).toEqual([]);
});
