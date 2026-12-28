import { expect, test, type Page } from '@playwright/test';

/*
 * A raid on screen: the raid's frames in the party column's place, every seat in its group, above the chat, and the real
 * trash, pull after pull of a pack node in the same scene. The guild is put in through the debug hook.
 * Screenshots land in test-results/screens/. Any page error fails the test.
 */

const SHOTS = 'test-results/screens';

// A warrior is a tank here: a new hero starts on its damage role, so the tank is pinned in the save.
const raiderSave = (cls = 'Guerrier', race = 'humain') => ({ v: 4, name: 'Raideuse', race, gender: 'f', cls, level: 60, xp: 0, zone: 'zone:12', ...(cls === 'Guerrier' ? { role: 'tank' } : {}), settings: { autoTravel: true }, savedAt: Date.now() });

async function enter(page: Page, cls?: string, race?: string): Promise<void> {
  await page.addInitScript((save) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(save));
    sessionStorage.setItem('e2e-seeded', '1');
  }, raiderSave(cls, race));
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  // A seeded save has read no notes: they open over the select (ui/notes.ts) and take the first key.
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
}

/** A full guild for a raid of that size, then « Lancer le raid » as the finder sends it. */
async function startRaid(page: Page, raidId: string, size: number, heal: string[][] = [['Prêtre', 'humain'], ['Paladin', 'nain']], dps: string[][] = [['Mage', 'humain'], ['Voleur', 'nain'], ['Démoniste', 'gnome'], ['Chasseur', 'nain'], ['Guerrier', 'humain']]): Promise<void> {
  await page.evaluate(({ raidId, size, heal, dps }) => {
    const ga = (window as any).__ga;
    const g = ga.game;
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    const seats = size === 40 ? { tank: 6, heal: 10 } : { tank: 3, heal: 5 };
    for (let i = 0; i < size - 1; i++) {
      const role = i < seats.tank ? 'tank' : i < seats.tank + seats.heal ? 'heal' : 'dps';
      const [cls, race] = role === 'tank' ? ['Guerrier', 'nain'] : role === 'heal' ? heal[i % heal.length] : dps[i % dps.length];
      g.player.guild.members.push({ name: `Membre${i}`, cls, race, gender: i % 2 ? 'f' : 'm', role, level: 60, loyalty: 60, gs: 1166, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 });
    }
    // The raids' quest doors (Molten Core, Blackwing Lair, Onyxia) open on boss kills: every boss of Blackrock Depths and the Spire is down.
    for (const id of ['dungeon:230', 'dungeon:229:1', 'dungeon:229:2']) g.player.bossKills[id] = g.content.dungeons.find((d: any) => d.id === id).bosses.map(() => 1);
    ga.setSpeed(4);
    if (!g.dispatch({ type: 'startRaid', raidId, weekId: 'w1' })) throw new Error('the raid did not start');
  }, { raidId, size, heal, dps });
}

const runMode = (page: Page) => page.evaluate(() => (window as any).__ga.game.run?.mode as string);

/**
 * The run's first trash pack grown to 8 of its first kind: the authored routes' Molten Core opens on a lone Lava Annihilator
 * (issue #231), and the spec plays a pull of several monsters, then the next pull of the same node.
 */
const growFirstPack = (page: Page) => page.evaluate(() => {
  const node = (window as any).__ga.game.run.map.route.find((n: any) => n.t === 'pack');
  node.def = { ...node.def, mobs: [{ ...node.def.mobs[0], n: 8 }] };
});

/**
 * Waits for the raid's first pull and holds the sim on it (speed 0), from inside the page: a spec that reads who holds what at the
 * pull, or fells someone itself, must not race a fight played at ×4 between two polls (a hero in their starting outfit can fall to
 * the pack's first two blows, and a Soulstone or a Rebirth would then have been spent before the spec looks).
 */
const heldAtPull = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  const ga = (window as any).__ga;
  const id = setInterval(() => {
    if (ga.game.run?.mode !== 'fight') return;
    ga.setSpeed(0);
    clearInterval(id);
    done();
  }, 4);
}));

/** The frames fit: their block ends above the chat, whatever the raid's size. */
async function framesAboveChat(page: Page): Promise<void> {
  const party = (await page.locator('#party').boundingBox())!;
  const chat = (await page.locator('#chatbox').boundingBox())!;
  expect(party.y + party.height).toBeLessThanOrEqual(chat.y);
}

test('a raid has the raid frames and fights the real trash, and the warlock’s Soulstone stands a fallen tank up', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await startRaid(page, 'raid:409', 40);
  await growFirstPack(page);

  // Every seat of the raid, in its group: no party frame.
  const seats = page.locator('#party .rfc');
  await expect(seats).toHaveCount(40);
  await expect(page.locator('#party .rfg')).toHaveCount(8);
  await expect(page.locator('#party .rft').last()).toHaveText('Groupe 8');
  await expect(page.locator('#party .pf')).toHaveCount(0);
  await expect(page.locator('#party .rfc.me')).toContainText('Raideuse');
  await framesAboveChat(page);

  // The first pack's real pull: several monsters at once, the tanks each on their own.
  // (Held there, frozen: the Soulstone below must be read before the pack's first blows spend it.)
  await heldAtPull(page);
  const pull = await page.evaluate(() => {
    const f = (window as any).__ga.game.run.fight;
    return { foes: f.foeIds.length, holders: f.combat.party.filter((u: any) => u.holds).length };
  });
  expect(pull.foes).toBeGreaterThan(1);
  expect(pull.holders).toBeGreaterThan(1);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/20-raid-frames.png` });

  // A seat's tooltip says who they are.
  await seats.nth(12).hover();
  await expect(page.locator('#tip')).toContainText('Vie :');
  await page.mouse.move(5, 5);
  // The hero's own seat has one too: name, role and life, with no right click.
  await page.locator('#party .rfc.me').hover();
  const heroName = await page.evaluate(() => (window as any).__ga.game.player.name as string);
  await expect(page.locator('#tip')).toContainText(heroName);
  await expect(page.locator('#tip')).toContainText('Tank');
  await expect(page.locator('#tip')).toContainText('Vie :');
  await expect(page.locator('#tip')).not.toContainText('Clic droit');
  await page.mouse.move(5, 5);

  // The tracker's lines explain themselves, in the game's tooltip, which outlives the block's redraws (every 250 ms).
  const prep = await page.evaluate(() => {
    const line = [...document.querySelectorAll('#tracker .ti')].find((el) => el.textContent!.includes('Préparation'))!;
    const r = line.getBoundingClientRect();
    return { x: r.x + 20, y: r.y + r.height / 2 };
  });
  await page.mouse.move(prep.x, prep.y);
  await expect(page.locator('#tip')).toContainText('places tenues par ta guilde');
  await page.waitForTimeout(600);
  await expect(page.locator('#tip')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/20-raid-tracker-tip.png` });
  await page.mouse.move(5, 5);
  await expect(page.locator('#tip')).toBeHidden();

  // The warlock's Soulstone (was its own test): on a tank at the pull, the holder falls, the light on the body, stands by themselves.
  const holder = await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(1);
    const c = ga.game.run.fight.combat;
    const u = c.party.find((x: any) => x.auras.some((a: any) => a.kind === 'soulstone'));
    return u && { id: u.id, name: u.id === 'hero' ? 'Tu' : ga.game.run.fight.units.get(u.id).name, role: u.role };
  });
  expect(holder).toMatchObject({ role: 'tank' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/22-soulstone-held.png` });
  await page.evaluate((id) => {
    const c = (window as any).__ga.game.run.fight.combat;
    c.fall(c.units.get(id), null);
  }, holder.id);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/22-soulstone-rising.png` });
  await expect.poll(() => page.evaluate((id) => (window as any).__ga.game.run.fight.combat.units.get(id).alive, holder.id), { timeout: 20_000, intervals: [50] }).toBe(true);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/22-soulstone-stands.png` });
  await expect(page.locator('#chatbox')).toContainText(`${holder.id === 'hero' ? 'Tu te relèves' : `${holder.name} se relève`} en plein combat (Création de Pierre d’âme)`);
  expect(await page.evaluate(() => (window as any).__ga.game.run.rezzes)).toBe(1);
  await page.evaluate(() => (window as any).__ga.setSpeed(4));

  // The next pull of the same node, in the same scene: the map doesn't come back between the two, and the tracker counts what still stands.
  await expect.poll(() => page.evaluate(() => {
    const r = (window as any).__ga.game.run;
    return r.mode === 'wait' && !r.fight.node.cleared;
  }), { timeout: 120_000, intervals: [50] }).toBe(true);
  await expect(page.locator('#mapf')).toBeHidden();
  await expect(page.locator('#tracker')).toContainText('encore debout');
  await page.screenshot({ path: `${SHOTS}/20-raid-between-pulls.png` });
  await expect.poll(() => runMode(page), { timeout: 30_000, intervals: [50] }).toBe('fight');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/20-raid-second-pull.png` });
  expect(errors).toEqual([]);
});

test('the battle rez: the druid’s cast on the body, the fallen hero stands, the druid on cooldown', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  // (No warlock here: a stone on the hero, the raid's first tank, would stand them up first.)
  await startRaid(page, 'raid:409', 40, [['Druide', 'elfe-de-la-nuit']], [['Mage', 'humain'], ['Voleur', 'nain'], ['Chasseur', 'nain'], ['Guerrier', 'humain']]);
  await heldAtPull(page);
  // The hero falls: the scene and the frames have them down, and a druid of the raid turns to them.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(1);
    const c = ga.game.run.fight.combat;
    c.fall(c.units.get('hero'), null);
  });
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run.fight.combat.party.some((u: any) => u.casting?.spell.line === 'Rebirth')), { timeout: 20_000, intervals: [50] }).toBe(true);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/21-battle-rez-cast.png` });
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.run.fight.combat.units.get('hero').alive), { timeout: 20_000, intervals: [50] }).toBe(true);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/21-battle-rez-stands.png` });
  await expect(page.locator('#chatbox')).toContainText('te ressuscite en plein combat (Renaissance)');
  const after = await page.evaluate(() => {
    const r = (window as any).__ga.game.run;
    const ga = (window as any).__ga.game;
    return { rezzes: r.rezzes, ready: r.mates.filter((m: any) => m.cls === 'Druide' && ga.battleRez.ready.get(`m:${m.name}`) > ga.time).length, hp: r.mates.find((m: any) => m.me).hp };
  });
  expect(after.rezzes).toBeGreaterThanOrEqual(1);
  // Each druid who brought someone back is on cooldown: the others still have theirs.
  expect(after.ready).toBe(after.rezzes);
  expect(after.hp).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('a hunter’s pet frame pushes the raid’s frames down, still above the chat', async ({ page }) => {
  test.setTimeout(240_000);
  await enter(page, 'Chasseur', 'nain');
  await startRaid(page, 'raid:409', 40);
  await expect(page.locator('#petf')).toBeVisible();
  await expect(page.locator('#party .rfc')).toHaveCount(40);
  await framesAboveChat(page);
});

test('a raid of twenty has four groups', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await startRaid(page, 'raid:309', 20);
  await expect(page.locator('#party .rfc')).toHaveCount(20);
  await expect(page.locator('#party .rfg')).toHaveCount(4);
  await framesAboveChat(page);
  await expect.poll(() => runMode(page), { timeout: 120_000 }).toBe('fight');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/20-raid-twenty.png` });
  expect(errors).toEqual([]);
});

test('a DKP frame shows the points as they are: another frame’s win lowers the bid, and no points means no bid', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await startRaid(page, 'raid:409', 40);
  // The sim frozen, two frames open for a member holding all the points: only the hero's calls move anything.
  const who = await page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    ga.setSpeed(0);
    g.settings.rollPolicy = 'manual';
    g.player.dkp = 0;
    const rich = g.player.guild.members.find((m: any) => m.cls === 'Voleur');
    for (const m of g.player.guild.members) m.dkp = m === rich ? 105 : 0;
    rich.gs = 0;
    const items = Object.values(g.content.items) as any[];
    for (const slot of ['neck', 'back']) {
      const item = items.find((it) => it.slot === slot && it.quality === 'purple' && (!it.use || it.use.includes('Voleur')) && it.stats?.some((s: any) => s.stat === 'Agilité'));
      g.rolls.push({ id: g.nextId(), item, t: 0, dur: 15000, choices: {}, plan: [], done: false, auto: null, winner: null, fade: 0, raid: { rule: 'dkp', to: rich.name, toDkp: 105, toGain: 0, toMember: true, can: true, take: null } });
    }
    return rich.name as string;
  });
  const frames = page.locator('#rolls .roll.raid');
  await expect(frames).toHaveCount(2);
  await expect(frames.nth(1).locator('.rwho')).toHaveText(`Plus haut : ${who} (105 DKP)`);
  // The hero has no points: the bid is there, greyed out.
  await expect(frames.nth(0).locator('[data-rl="1"]')).toBeDisabled();
  await page.evaluate(() => ((window as any).__ga.game.player.dkp = 80));
  await expect(frames.nth(0).locator('[data-rl="1"]')).toBeEnabled();
  await expect(frames.nth(0).locator('[data-rl="1"]')).toHaveText('Enchérir (80 DKP)');
  await page.screenshot({ path: `${SHOTS}/21-raid-dkp-frames.png` });
  // The first goes to the member, who pays half: the second frame says what they have left, not 105.
  await frames.nth(0).locator('[data-rl="0"]').click();
  await expect(frames.nth(1).locator('.rwho')).toHaveText(`Plus haut : ${who} (52 DKP)`);
  await page.screenshot({ path: `${SHOTS}/22-raid-dkp-after-win.png` });
  expect(errors).toEqual([]);
});

test('a raid behind a quest door shows its steps on the card, then opens', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  // Two of Onyxia's three Alliance steps are down: General Angerforge and Golem Lord Argelmach.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const brd = g.content.dungeons.find((d: any) => d.id === 'dungeon:230');
    g.player.bossKills['dungeon:230'] = brd.bosses.map((b: any) => (b.id === 'npc:9033' || b.id === 'npc:8983' ? 1 : 0));
  });
  await page.keyboard.press('i');
  await page.locator('#wLfg .cat[data-c="raid"]').first().click();
  const card = page.locator('#wLfg .rcard[data-rcard="raid:249"]');
  await expect(card.locator('.rdoor')).toContainText('Harmonisation : Amulette drakefeu');
  await expect(card.locator('.rdoor .rcount')).toHaveText('2/3');
  await expect(card.locator('.rstep')).toHaveText(['✓ Général Forgehargne (Profondeurs de Rochenoire)', '✓ Seigneur golem Argelmach (Profondeurs de Rochenoire)', '· Général Drakkisath (Pic Rochenoire – Supérieur)']);
  await expect(card.locator('[data-raidgo]')).toBeDisabled();
  await expect(card.locator('.rwhy')).toContainText('tue encore Général Drakkisath');
  // Zul'Gurub has no door.
  await expect(page.locator('#wLfg .rcard[data-rcard="raid:309"] .rdoor')).toHaveCount(0);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/21-raid-door-steps.png` });
  expect(errors).toEqual([]);
});

test('the raid’s summary lists all forty, ranked, with the hero’s own row pinned in view', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await startRaid(page, 'raid:409', 40);
  await heldAtPull(page);
  // Meters for every seat (the hero 23rd), then the run ends as a kill of the last boss would end it.
  await page.evaluate(() => {
    const r = (window as any).__ga.game.run;
    const seats = [...r.mates, ...r.raid.others];
    seats.forEach((m: any, i: number) => {
      const rank = m.me ? 22 : i < 22 ? i : i + 1;
      r.meters.set(m.name, { ...(r.meters.get(m.name) ?? {}), dealt: 100_000 - rank * 2000, healed: m.role === 'heal' ? 40_000 : 0, activeMs: 3_000_000 });
    });
    r.mode = 'done';
    r.t = 1e9;
    (window as any).__ga.setSpeed(4);
  });
  await expect(page.locator('#veil .sdms.many')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#veil .sdms .sdm:not(.sdh)')).toHaveCount(40);
  const me = page.locator('#veil .sdms .sdm.me');
  // Ranked 1 to 40 in order, the hero somewhere in the middle.
  const ranks = await page.locator('#veil .sdms .sdm:not(.sdh) .rk').allTextContents();
  expect(ranks).toEqual(Array.from({ length: 40 }, (_, i) => String(i + 1)));
  const myRank = Number(await me.locator('.rk').textContent());
  expect(myRank).toBeGreaterThan(15);
  // The forty lines scroll with the summary's body: wherever it is scrolled, the hero's row (mid-table) stays in its view,
  // pinned at its bottom when below, under the table's header when above.
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  const body = page.locator('#veil .sbody');
  const inView = async (): Promise<void> => {
    const view = (await body.boundingBox())!;
    const mine = (await me.boundingBox())!;
    expect(mine.y).toBeGreaterThanOrEqual(view.y - 1);
    expect(mine.y + mine.height).toBeLessThanOrEqual(view.y + view.height + 1);
  };
  await body.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await inView();
  await body.evaluate((el) => { el.scrollTop = 0; });
  await inView();
  // (The veil fades in: the shot waits for it.)
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/20-raid-summary.png` });
  expect(errors).toEqual([]);
});
