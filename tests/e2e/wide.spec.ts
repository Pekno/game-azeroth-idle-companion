import { expect, test, type Page } from '@playwright/test';
import { bagWindowFits } from './playthrough/fixture.ts';

/*
 * The game on a 21:9 window (1680 x 720: a 1512 x 648 screen, a 504-px scene) and through a resize: every displayed element
 * with an id lies within the screen on the login, the select, a zone fight, a dungeon fight and the Town; the scene canvas is as
 * wide as the view; the incoming pack fades in on the ground at the sim's start (no plate yet), then walks in; a resize in the middle of a
 * fight (21:9 -> 16:9 -> 1920 x 940 -> back) throws nothing and follows the window. Screenshots land in test-results/screens/.
 */

const SHOTS = 'test-results/screens';
test.use({ viewport: { width: 1680, height: 720 } });

const save = { v: 4, name: 'Largeur', race: 'humain', gender: 'f', cls: 'Guerrier', level: 60, xp: 0, zone: 'zone:12', settings: { autoTravel: false }, savedAt: Date.now() };

/** The displayed elements with an id inside the screen that stick out of it, as their boxes in the screen's own pixels. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const scr = document.getElementById('screen')!;
    const sr = scr.getBoundingClientRect();
    const K = sr.width / scr.offsetWidth;
    const out: string[] = [];
    for (const e of scr.querySelectorAll<HTMLElement>('[id]')) {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      if (!r.width || !r.height || cs.display === 'none' || cs.visibility === 'hidden' || e.closest('[hidden]')) continue;
      const [x0, y0, x1, y1] = [(r.left - sr.left) / K, (r.top - sr.top) / K, (r.right - sr.left) / K, (r.bottom - sr.top) / K];
      if (x0 < -1 || y0 < -1 || x1 > scr.offsetWidth + 1 || y1 > scr.offsetHeight + 1) out.push(`#${e.id} ${[x0, y0, x1, y1].map(Math.round).join(',')}`);
    }
    return out;
  });

const sizes = (page: Page) =>
  page.evaluate(() => {
    const scr = document.getElementById('screen')!;
    return { screen: scr.offsetWidth, canvas: (document.getElementById('sc') as HTMLCanvasElement).width, tp: (document.getElementById('tp') as HTMLCanvasElement).width };
  });

const widthOf = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as HTMLCanvasElement).width, id);

test('the login and the creation fill a 21:9 screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=42');
  await expect(page.locator('#login')).toBeVisible({ timeout: 60_000 });
  expect((await sizes(page)).screen).toBe(1512);
  expect(await widthOf(page, 'loginScene')).toBe(504);
  expect(await outside(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/30-wide-login.png` });
  await page.keyboard.press('Shift');
  await expect(page.locator('#create')).toBeVisible({ timeout: 30_000 });
  expect(await widthOf(page, 'cc')).toBe(504);
  expect(await outside(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/30-wide-create.png` });
  expect(errors).toEqual([]);
});

test('the guild window and Inspect’s Profil tab sit side by side, clear of the party frames and of each other, at 21:9 and at 16:9', async ({ page }) => {
  test.setTimeout(150_000);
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
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.invitePolicy = 'none';
    const mate = (name: string, extra: object) => ({ name, cls: 'Prêtre', race: 'humain', gender: 'f', role: 'heal', traits: ['pro'], known: ['pro'], hp: 100, mana: 100, level: 60, ...extra });
    g.group.push(mate('Soigne', { temp: true, questsLeft: 9 }), mate('Bouclidur', { guild: true, cls: 'Guerrier', role: 'tank' }));
    g.player.guild.members.push({ name: 'Bouclidur', cls: 'Guerrier', role: 'tank', race: 'humain', gender: 'f', level: 60, loyalty: 60, gs: 120, xp: 0, traits: [], dkp: 0, online: true, nextToggle: 1e12 });
    g.touch('party', 'guild');
  });
  await expect(page.locator('#party .pf:not(.ppet)')).toHaveCount(2);
  await page.keyboard.press('o');
  await page.locator('#wGuild .grow').first().click();
  await page.locator('#wGuild [data-inspect]:not([data-inspect-tab])').click();
  await page.locator('#party .pf:not(.ppet)').first().locator('.pfn').click({ button: 'right' });
  await page.locator('#unitMenu .umi', { hasText: 'Profil' }).click();
  await expect(page.locator('#wInspect [data-itab="profile"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('#wInspect .ftitle')).toContainText('Soigne');
  const measure = () => page.evaluate(() => {
    const scr = document.getElementById('screen')!;
    const K = scr.getBoundingClientRect().width / scr.offsetWidth;
    const r = (e: Element) => { const b = e.getBoundingClientRect(); return { l: b.left / K, r: b.right / K, b: b.bottom / K }; };
    return {
      width: scr.offsetWidth,
      party: Math.max(...[...document.querySelectorAll('#party .pf, #party .cmd')].map((e) => r(e).r)),
      guild: r(document.getElementById('wGuild')!),
      inspect: r(document.getElementById('wInspect')!),
    };
  });
  const boxes = await measure();
  expect(boxes.width).toBe(1512);
  expect(boxes.guild.l).toBeGreaterThanOrEqual(boxes.party);
  expect(boxes.inspect.l).toBeGreaterThanOrEqual(boxes.guild.r - 0.5);
  expect(boxes.inspect.r).toBeLessThanOrEqual(boxes.width);
  expect(boxes.inspect.b).toBeLessThanOrEqual(648);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/30-wide-guild-inspect-profile.png` });
  // At 16:9 too, Inspect stays off the guild window: its pane's foot stays reachable.
  await page.setViewportSize({ width: 1152, height: 648 });
  await expect.poll(async () => (await measure()).width).toBe(1152);
  const narrow = await measure();
  expect(narrow.inspect.l).toBeGreaterThanOrEqual(narrow.guild.r - 0.5);
  expect(narrow.inspect.r).toBeLessThanOrEqual(narrow.width);
  await page.screenshot({ path: `${SHOTS}/30-narrow-guild-inspect-profile.png` });

  // The tab's two fullest cases, at both widths: a member with a long « Avec toi » (and a trial, a training, a rival's offer),
  // then an applicant with a verdict. Nothing runs off sideways, and the head's lines all stay inside its band.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    (window as any).__ga.setSpeed(0);
    g.player.guild.founded = true;
    g.player.guild.name = 'Les Gardiens du Crépuscule';
    const items = (Object.values(g.content.items) as any[]).filter((i) => i.quality === 'blue' || i.quality === 'purple').slice(0, 14).map((i) => i.id);
    const m = g.player.guild.members.find((x: any) => x.name === 'Bouclidur');
    Object.assign(m, { runs: 148, raids: 37, bosses: 912, got: items, since: Date.now(), trial: true, insight: 37, insightPvp: 12, audit: true, traits: ['pro', 'mentor', 'loyal', 'nolife'], known: ['pro', 'mentor', 'loyal'] });
    g.player.guild.courtship = { name: 'Bouclidur', by: 'Les Chevaliers de l’Aube d’Argent', left: 540_000 };
    g.player.guild.applicants.push({ name: 'Tourbillonne', cls: 'Guerrier', role: 'tank', level: 60, traits: ['pro', 'mentor', 'nolife'], known: ['pro', 'mentor'], times: 12, bosses: 34, met: { how: 'dungeon', where: 'Profondeurs de Rochenoire', at: 0 } });
    g.touch('party', 'guild');
  });
  /** The tab's boxes that are wider than their room, and the head's lines below its band. */
  const overflows = () => page.evaluate(() => {
    const out: string[] = [];
    const head = document.querySelector('#wInspect .iprohead')!;
    for (const e of [head, ...document.querySelectorAll('#wInspect .iprolist, #wInspect .iprolist *, #wInspect .iprohead *')] as HTMLElement[]) {
      if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`${e.className || e.tagName}: ${e.textContent!.slice(0, 40)}`);
    }
    const box = head.getBoundingClientRect();
    for (const e of head.children) {
      const r = e.getBoundingClientRect();
      if (r.top < box.top - 1 || r.bottom > box.bottom + 1) out.push(`head: ${e.textContent!.slice(0, 40)}`);
    }
    return out;
  });
  const shoot = async (file: string) => {
    await page.locator('#wInspect .iprolist').evaluate((e) => (e.scrollTop = 0));
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/${file}.png` });
  };
  /** Both widths, each shot at the top of the list and at its foot. */
  const bothWidths = async (name: string) => {
    for (const [w, h, screen] of [[1280, 720, 1152], [1680, 720, 1512]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await expect.poll(async () => (await measure()).width).toBe(screen);
      expect(await overflows(), `${name} at ${screen}`).toEqual([]);
      await shoot(`${name}-${screen}`);
      await page.locator('#wInspect .iprolist').evaluate((e) => (e.scrollTop = e.scrollHeight));
      await page.screenshot({ path: `${SHOTS}/${name}-foot-${screen}.png` });
    }
  };
  // Their row is still picked from above: a click on a picked row would drop the pick.
  await page.locator('#wGuild [data-inspect-tab="profile"]').click();
  await expect(page.locator('#wInspect .ftitle')).toContainText('Bouclidur');
  await expect(page.locator('#wInspect .iprolist')).toContainText('912 boss');
  await expect(page.locator('#wInspect .iprolist .pitem')).toHaveCount(3);
  await bothWidths('inspect-profile');
  await page.locator('#wGuild [data-gtab="recruit"]').click();
  await page.locator('#wGuild .grow', { hasText: 'Tourbillonne' }).click();
  await page.locator('#wGuild [data-inspect-tab="profile"]').click();
  await expect(page.locator('#wInspect .ftitle')).toContainText('Tourbillonne');
  await expect(page.locator('#wInspect .iprolist')).toContainText('Verdict');
  await bothWidths('inspect-profile-applicant');
  expect(errors).toEqual([]);
});

test('a zone fight, a dungeon fight and the Town on a 21:9 screen, and a resize in the middle of a fight', async ({ page }) => {
  test.setTimeout(150_000);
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
  expect(await widthOf(page, 'csScene')).toBe(504);
  expect(await outside(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/30-wide-select.png` });
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  expect(await sizes(page)).toEqual({ screen: 1512, canvas: 504, tp: 504 });

  // A zone fight. Frozen at the start of the pack's approach, a pack the road held (render/road-pack.ts) is already standing
  // there, whole: its plate is up (an ambush's pack, which the road did not hold, fades in over its first steps: its plate waits);
  // then every element is on the screen.
  const zone = () => page.evaluate(() => { const g = (window as any).__ga.game; return { mode: g.mode, phase: g.zone.phase, x: g.zone.mobX }; });
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  let checked = false;
  for (let i = 0; i < 4000 && !checked; i++) {
    const z = await zone();
    if (z.mode === 'zone' && z.phase === 'come') {
      await page.evaluate(() => (window as any).__ga.setSpeed(0));
      const at = await zone();
      if (at.x > 396 - 10) {
        await page.waitForTimeout(120);
        expect(await page.locator('#plates .plate.foe').count(), 'a pack the road held is whole at the sim start').toBeLessThanOrEqual(3);
        checked = true;
      }
      await page.evaluate(() => (window as any).__ga.setSpeed(1));
    } else await page.waitForTimeout(25);
  }
  expect(checked, 'saw a pack start its approach').toBe(true);
  await expect.poll(async () => (await zone()).phase, { timeout: 60_000, intervals: [50] }).toBe('fight');
  await expect(page.locator('#plates .plate.foe').first()).toBeVisible();
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  expect(await outside(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/30-wide-zone-fight.png` });

  // The resize, in the middle of that fight: 21:9 -> 16:9 -> 1920 x 940 -> back.
  for (const [w, h, screen] of [[1280, 720, 1152], [1920, 940, 1320], [1680, 720, 1512]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await expect.poll(() => sizes(page)).toEqual({ screen, canvas: screen / 3, tp: screen / 3 });
    await page.waitForTimeout(200);
    expect(await outside(page), `${w} x ${h}`).toEqual([]);
    if (w === 1920) await page.screenshot({ path: `${SHOTS}/30-wide-resized-1920.png` });
    if (w === 1280) await page.screenshot({ path: `${SHOTS}/30-wide-resized-1280.png` });
  }

  // The Town, window open.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.player.gold = 5000;
    ga.setSpeed(1);
  });
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'goTown', tab: 'inn' }));
  await expect(page.locator('#wTown')).toBeVisible({ timeout: 90_000 });
  // (The absence summary of the save's minute away covers the Town: « Continuer » puts it away, for the screenshots.)
  const away = page.getByRole('button', { name: 'Continuer' });
  if (await away.isVisible().catch(() => false)) await away.click();
  await page.waitForTimeout(800);
  expect((await sizes(page)).canvas).toBe(504);
  expect(await outside(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/30-wide-town.png` });
  // The bags open beside it, right of its edge at this width too: four of the biggest bags (issue #67).
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(0);
    const g = ga.game;
    const big = (Object.values(g.content.items) as any[]).find((i) => i.kind === 'bag' && i.slots === 18);
    for (let k = 0; k < 4; k++) g.player.bags[k] = structuredClone(big);
    g.touch('inventory', 'hud');
  });
  await page.keyboard.press('b');
  await expect(page.locator('#wBag .bframe')).toHaveCount(5);
  await expect.poll(() => bagWindowFits(page, false).then((n) => n, () => -1)).toBe(5);
  await page.screenshot({ path: `${SHOTS}/30-wide-town-bags.png` });
  await page.keyboard.press('b');
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'closeShop' }));
  await expect.poll(async () => (await zone()).phase, { timeout: 60_000, intervals: [100] }).not.toBe('inn');

  // A dungeon fight.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    ga.setSpeed(8);
    g.dispatch({ type: 'startQueue', roles: [g.hero.role], random: false, dungeons: ['dungeon:389'] });
  });
  await expect.poll(() => page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.queue?.phase === 'prop' && !g.queue.meReady) g.dispatch({ type: 'acceptProposal' });
    return g.run?.mode;
  }), { timeout: 90_000, intervals: [100] }).toBe('fight');
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(300);
  expect((await sizes(page)).canvas).toBe(504);
  expect(await outside(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/30-wide-dungeon-fight.png` });

  expect(errors).toEqual([]);
});
