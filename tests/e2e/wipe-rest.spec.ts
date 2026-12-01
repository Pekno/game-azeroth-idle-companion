import { expect, test } from '@playwright/test';

/*
 * The rest after a wipe, on screen (sim/run.ts startRest): a raid is wiped through the debug hook; after the ghost run the
 * map is back, the tracker says the raid rests, the hero's food goes, the life bars fill from CONFIG.dungeon.rezAt, and the
 * next try comes only with everyone full. Screenshots land in test-results/screens/. Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

const save = { v: 4, name: 'Raideuse', race: 'humain', gender: 'f', cls: 'Paladin', level: 60, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };

test('after a wipe the raid rests and eats before it tries again', async ({ page }) => {
  test.setTimeout(240_000);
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

  // A raid of a guild of 39, its first pull wiped.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    g.player.supplies.food = 5;
    g.player.supplies.drink = 5;
    for (let i = 0; i < 39; i++) {
      const role = i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps';
      const [cls, race] = role === 'tank' ? ['Guerrier', 'nain'] : role === 'heal' ? ['Prêtre', 'humain'] : ['Mage', 'humain'];
      g.player.guild.members.push({ name: `Membre${i}`, cls, race, gender: i % 2 ? 'f' : 'm', role, level: 60, loyalty: 60, gs: 1166, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 });
    }
    // The raids' quest doors (Molten Core, Blackwing Lair, Onyxia) open on boss kills: every boss of Blackrock Depths and the Spire is down.
    for (const id of ['dungeon:230', 'dungeon:229:1', 'dungeon:229:2']) g.player.bossKills[id] = g.content.dungeons.find((d: any) => d.id === id).bosses.map(() => 1);
    ga.setSpeed(4);
    if (!g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })) throw new Error('the raid did not start');
  });
  const mode = () => page.evaluate(() => (window as any).__ga.game.run?.mode as string);
  await expect.poll(mode, { timeout: 60_000, intervals: [50] }).toBe('fight');
  // The short « dead » beat can pass between two polls at ×4 on a loaded machine: the page records every mode the sim touches.
  await page.evaluate(() => {
    const w = window as any;
    w.__modes = [];
    // The sim calls touch() right after it sets a mode: wrapping it records « dead » even when a frame runs through the whole beat.
    const g = w.__ga.game;
    const touch = g.touch.bind(g);
    g.touch = (...a: unknown[]) => {
      const m = g.run?.mode;
      if (m && w.__modes[w.__modes.length - 1] !== m) w.__modes.push(m);
      return touch(...a);
    };
    w.__ga.game.run.fight.combat.over = 'wipe';
  });
  await expect.poll(() => page.evaluate(() => (window as any).__modes as string[]), { timeout: 15_000, intervals: [50] }).toContain('dead');

  // The ghost run over: slowed down, to look at the rest.
  await expect.poll(async () => {
    const m = await mode();
    if (m === 'rez') await page.evaluate(() => (window as any).__ga.setSpeed(0.5));
    return m;
  }, { timeout: 120_000, intervals: [20] }).toBe('rest');
  // The break is on the scene, not the map.
  await expect(page.locator('#mapf')).toBeHidden();
  await expect(page.locator('#tracker')).toContainText('Le raid se repose');
  await expect(page.locator('#chatbox')).toContainText('Le raid se repose');
  const food = await page.evaluate(() => (window as any).__ga.game.player.supplies.food);
  expect(food).toBeLessThan(5);

  // The hero's bar shows the sim's life, on its way up from where they stood.
  const width = () => page.evaluate(() => parseFloat(document.getElementById('uhp')!.style.width));
  await expect.poll(width, { timeout: 5_000, intervals: [50] }).toBeGreaterThanOrEqual(50);
  const first = await width();
  expect(first).toBeLessThan(100);
  // A heal under way: the healer stands to cast it, the others sit.
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run.mends.length), { timeout: 20_000, intervals: [50] }).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/22-wipe-rest.png` });
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1680, height: 720 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/22-wipe-rest-wide.png` });
  await page.setViewportSize(size);
  await expect.poll(width, { timeout: 10_000, intervals: [50] }).toBeGreaterThan(first);
  // A seat of the raid's frames rests too: no more « Mort » among them.
  await expect(page.locator('#party .rfc', { hasText: 'Mort' })).toHaveCount(0);

  await page.evaluate(() => (window as any).__ga.setSpeed(4));
  await expect.poll(mode, { timeout: 60_000, intervals: [50] }).toBe('fight');
  const low = await page.evaluate(() => {
    const r = (window as any).__ga.game.run;
    return Math.min(...r.mates.map((m: { hp: number }) => m.hp));
  });
  expect(low).toBeGreaterThan(50);
  await expect(page.locator('#tracker')).not.toContainText('Le raid se repose');
  expect(errors).toEqual([]);
});
