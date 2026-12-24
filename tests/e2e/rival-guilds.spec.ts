import { expect, test } from '@playwright/test';

/*
 * The world's other guilds, on screen (sim/rivals.ts): a road partner of another guild wears « <name> » under their floating
 * name and on their Inspect window, and a summary offers no « Inviter » on them; a member wears the hero's guild, in green.
 * Screenshots land in test-results/screens/. Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

const save = { v: 4, name: 'Veilleuse', race: 'humain', gender: 'f', cls: 'Paladin', level: 30, xp: 0, zone: 'zone:12', savedAt: Date.now() };

test('someone of another guild wears it and can’t be invited', async ({ page }) => {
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

  // A stranger of another guild and one of none join the hero on the road; the hero's guild is founded, with a member walking along.
  const names = await page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    Object.assign(g.player.guild, { founded: true, name: 'Les Égarés' });
    const person = (name: string, extra: object) => ({
      name, cls: 'Mage', race: 'humain', gender: 'f', role: 'dps', traits: [], known: [], hp: 100, mana: 100, level: 30, temp: true, questsLeft: 9, ...extra,
    });
    g.group.push(person('Bonnefoi', { rivalGuild: 'Les Veilleurs' }), person('Sansnom', {}));
    g.touch('party');
    return g.group.map((m: { name: string }) => m.name);
  });
  expect(names).toContain('Bonnefoi');

  // They walk in from the right of the scene: the road's look is taken once they stand well inside it, frozen there.
  const plate = page.locator('.plate[data-key="Bonnefoi"]');
  await expect(plate).toContainText('<Les Veilleurs>');
  await expect.poll(async () => {
    const box = await plate.boundingBox();
    return box ? box.x + box.width : Infinity;
  }, { timeout: 30_000, intervals: [50] }).toBeLessThan(1000);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect(page.locator('.plate[data-key="Sansnom"]')).toBeVisible();
  await expect(page.locator('.plate[data-key="Sansnom"] small')).toHaveCount(0);
  // The hero's own guild, in green.
  await expect(page.locator('.plate.me small.gown')).toHaveText('<Les Égarés>');
  await page.screenshot({ path: `${SHOTS}/23-rival-guild-plate.png` });

  // The right click on their party frame: the Inspect window says it too.
  await page.locator('#party .pf').filter({ hasText: 'Bonnefoi' }).click({ button: 'right' });
  await page.locator('#unitMenu .umi', { hasText: 'Inspecter' }).click();
  await expect(page.locator('#wInspect')).toContainText('<Les Veilleurs>');
  await page.screenshot({ path: `${SHOTS}/23-rival-guild-inspect.png` });
  await page.locator('#wInspect [data-inspect-close]').click();

  // A run's summary: no « Inviter » on them, one on the other.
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
    return !!g.run;
  }), { timeout: 120_000, intervals: [100] }).toBe(true);
  const rows = await page.evaluate(() => {
    const r = (window as any).__ga.game.run;
    const strangers = r.mates.filter((m: { me?: boolean }) => !m.me);
    strangers.forEach((m: any, i: number) => {
      m.traits = [];
      m.rivalGuild = i === 0 ? 'Les Veilleurs' : undefined;
    });
    r.mode = 'done';
    r.t = 1e9;
    return strangers.map((m: { name: string }) => m.name) as string[];
  });
  await expect(page.locator('#veil')).toBeVisible({ timeout: 30_000 });
  const row = (name: string) => page.locator('#veil .rec').filter({ hasText: name });
  await expect(row(rows[0])).toContainText('<Les Veilleurs>');
  await expect(row(rows[0])).toContainText('déjà en guilde');
  await expect(row(rows[0]).locator('[data-rec]')).toHaveCount(0);
  await expect(row(rows[1]).locator('[data-rec]')).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/23-rival-guild-summary.png` });
  expect(errors).toEqual([]);
});

test('the guild window’s « Classement » tab ranks the hero’s guild among the others', async ({ page }) => {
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
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));

  // Unfounded: three tabs. Founded: four.
  await page.evaluate(() => (window as any).__ga.toggleWin('wGuild'));
  await expect(page.locator('#wGuild .ftab')).toHaveCount(3);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    Object.assign(g.player.guild, { founded: true, name: 'Les Égarés' });
    g.touch('guild');
  });
  await page.evaluate(() => {
    (window as any).__ga.toggleWin('wGuild');
    (window as any).__ga.toggleWin('wGuild');
  });
  await expect(page.locator('#wGuild .ftab')).toHaveCount(4);

  for (const w of [1152, 1512]) {
    await page.setViewportSize({ width: w, height: 648 });
    await page.locator('#wGuild .ftab', { hasText: 'Classement' }).click();
    const tabs = await page.locator('#wGuild .ftab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
    const frame = await page.locator('#wGuild .ftabs').evaluate((e) => (e.parentElement as HTMLElement).getBoundingClientRect());
    expect(tabs).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      expect(tabs[i].right).toBeLessThanOrEqual(frame.right + 1);
      if (i) expect(tabs[i].left).toBeGreaterThanOrEqual(tabs[i - 1].right - 1);
    }
    const mine = page.locator('#wGuild .krow.hero');
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText('Les Égarés');
    await expect(page.locator('#wGuild .fcol')).toHaveCount(4);
    await expect(page.locator('#wGuild .ginfo')).toContainText('Classic n’en avait pas');
    await expect(page.locator('#wGuild .gpanei')).toContainText('Premier sur');
    await page.screenshot({ path: `${SHOTS}/25-guild-rank-${w}.png` });
  }
  expect(errors).toEqual([]);
});

test('a courted member shows the minutes on the row and « Lui parler » in the pane', async ({ page }) => {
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
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));

  const name = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    Object.assign(g.player.guild, { founded: true, name: 'Les Égarés' });
    g.player.gold = 100_000;
    const m = {
      name: 'Hésitante', cls: 'Mage', race: 'humain', gender: 'f', role: 'dps', traits: [], known: [], level: 30, gs: 200, loyalty: 25, since: Date.now(),
    };
    g.player.guild.members.push(m);
    g.player.guild.courtship = { name: m.name, by: 'Les Veilleurs', left: 52 * 60_000 };
    g.touch('guild');
    return m.name;
  });
  await page.evaluate(() => (window as any).__ga.toggleWin('wGuild'));
  for (const w of [1152, 1512]) {
    await page.setViewportSize({ width: w, height: 648 });
    const row = page.locator('#wGuild .grow.courted');
    await expect(row).toHaveCount(1);
    await expect(row.locator('.gcourt')).toHaveText('52 min');
    if (!(await row.evaluate((e) => e.classList.contains('on')))) await row.click();
    const pane = page.locator('#wGuild .gpanei');
    await expect(pane).toContainText('Offre de « Les Veilleurs »');
    await expect(pane).not.toContainText('Trop tard');
    await expect(page.locator('#wGuild [data-talk]')).toBeEnabled();
    await page.screenshot({ path: `${SHOTS}/25-guild-courted-${w}.png` });
  }
  // « Profil complet » opens the whole profile, the offer among it, as text.
  await page.locator('#wGuild [data-inspect-tab="profile"]').click();
  await expect(page.locator('#wInspect .iprolist')).toContainText('Offre de « Les Veilleurs »');
  await page.locator('#wInspect [data-inspect-close]').last().click();
  await page.locator('#wGuild [data-talk]').click();
  await expect.poll(() => page.evaluate((n) => (window as any).__ga.game.member(n).loyalty, name)).toBe(35);
  await expect(page.locator('#wGuild [data-talk]')).toBeDisabled();
  await expect(page.locator('#wGuild .gpanei')).toContainText('déjà parlé');
  await page.screenshot({ path: `${SHOTS}/25-guild-courted-talked.png` });
  expect(errors).toEqual([]);
});
