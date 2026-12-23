import { test, expect, type Page } from '@playwright/test';
import { isoWeekAt } from '../../src/sim/calendar.ts';
import { watchErrors, boot, bgSave, bgProposal, inZone, playUntil, setSpeed, SHOTS, screenBoxes, enterWorld, closeOpen } from './playthrough/fixture.ts';

/*
 * The battleground (#241) at ×8, seeded: the finder's tab, the queue (the eye and its pill), the proposal, the map window with an order,
 * a base assaulted, the hero in a fight, the score board at the end, the way back to the road; a reload mid-match (the deserter); a level
 * 19 save; Warsong Gulch (#242) at level 15. Each screenshot is taken at a 1152 and at a 1512 px wide screen, and the windows' layout is checked at both.
 */

test.use({ actionTimeout: 30_000 });
const VIEWS = [{ w: 1152, vp: { width: 1280, height: 720 } }, { w: 1512, vp: { width: 1680, height: 720 } }];
const OTHERS = ['#party', '#chat', '#buffs', '#tracker', '.mini', '#bbar'];

type Box = [string, number, number, number, number];
const hit = (a: Box, b: Box) => a[1] < b[1] + b[3] && b[1] < a[1] + a[3] && a[2] < b[2] + b[4] && b[2] < a[2] + a[4];

/** True when every element of the selector is `visibility:hidden` (the HUD pieces the map's cover hides, #424: they take no space on screen). */
const covered = (page: Page, sel: string) =>
  page.evaluate((s) => { const es = [...document.querySelectorAll(s)]; return es.length > 0 && es.every((e) => getComputedStyle(e).visibility === 'hidden'); }, sel);
const visibilities = (page: Page) =>
  page.evaluate(() => ['.mini', '#tracker', '#chatbox'].map((s) => getComputedStyle(document.querySelector(s)!).visibility));

/** A window's boxes that overlap none of the others', as the screen's own pixels; `what` names the failures. */
async function clear(page: Page, sel: string, others: string[]): Promise<string[]> {
  const mine = await screenBoxes(page, sel);
  const out: string[] = [];
  for (const o of others) for (const b of await screenBoxes(page, o)) {
    if (!b[3] || !b[4]) continue;
    if (await covered(page, o)) continue;
    for (const m of mine) if (hit(m, b)) out.push(`${sel} over ${o}`);
  }
  return out;
}

/** The map window's layout at the current width: inside the screen, over none of the HUD. */
async function mapFits(page: Page, withScore = false): Promise<void> {
  const [box] = await screenBoxes(page, '#wBg');
  const scr = await page.evaluate(() => { const e = document.getElementById('screen')!; return { w: e.offsetWidth, h: e.offsetHeight }; });
  expect(box, '#wBg is shown').toBeTruthy();
  expect(box[1]).toBeGreaterThanOrEqual(-1);
  expect(box[2]).toBeGreaterThanOrEqual(-1);
  expect(box[1] + box[3]).toBeLessThanOrEqual(scr.w + 1);
  expect(box[2] + box[4]).toBeLessThanOrEqual(scr.h + 1);
  expect(await clear(page, '#wBg', OTHERS)).toEqual([]);
  if (withScore) expect(await clear(page, '#bgScore', ['#wBg', '#buffs'])).toEqual([]);
}

/** A screenshot at each width, the callback run at each (the viewport is put back at the first). */
async function shoot(page: Page, name: string, check?: () => Promise<void>): Promise<void> {
  for (const v of [...VIEWS].reverse()) {
    await page.setViewportSize(v.vp);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.getElementById('screen')!.offsetWidth)).toBe(v.w);
    if (check) await check();
    await page.screenshot({ path: `${SHOTS}/bg-${name}-${v.w}.png` });
  }
  await page.setViewportSize(VIEWS[0].vp);
  await page.waitForTimeout(300);
}

const mode = (page: Page) => page.evaluate(() => (window as any).__ga.game.mode as string);
const labelsApart = (page: Page) =>
  page.evaluate(() => {
    const rs = [...document.querySelectorAll('#wBg .bml')].map((e) => e.getBoundingClientRect());
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) return [i, j];
    }
    return null;
  });
const dotsAt = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#wBg .bmdot')].map((e) => `${(e as HTMLElement).title}@${(e as HTMLElement).style.left},${(e as HTMLElement).style.top}`).join('|'));

test('a battleground: the tab, the queue, the proposal, the map and its order, a base assaulted, a fight, the score board, the road again', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': bgSave() }, '?seed=7');
  await inZone(page);
  // Out of the inn and on the road before the queue (a match starts when the hero is free).
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 8);

  // The tab, then the queue: the eye and its pill.
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  await expect(lfg).toContainText('Arathi Basin');
  // Alterac Valley (#236) and Warsong Gulch (#242) come first; this test plays Arathi Basin.
  await lfg.locator('.bgr', { hasText: 'Arathi Basin' }).click();
  await expect(lfg.locator('#find')).toContainText('Rejoindre la file');
  await page.mouse.move(5, 5);
  await shoot(page, '1-tab');
  await lfg.locator('#find').click();
  await expect(page.locator('#qbtn')).toBeVisible();
  await expect(page.locator('#qpill')).toContainText('Arathi Basin');
  await expect(lfg.locator('#find')).toContainText('Quitter la file');
  await closeOpen(page);
  await expect(lfg).toBeHidden();

  // The wait shortened: the proposal.
  await bgProposal(page);
  await expect(page.locator('#veil')).toContainText('Ton champ de bataille est prêt');
  await shoot(page, '2-proposal');
  await page.locator('#pin').click();
  await setSpeed(page, 8);

  // The map, during the preparation: the score lines' third line (the countdown).
  const map = page.locator('#wBg');
  await expect(map).toBeVisible({ timeout: 60_000 });
  expect(await mode(page)).toBe('bg');
  await setSpeed(page, 0);
  await expect(page.locator('#bgScore .bgsl.prep')).toBeVisible();
  await expect(page.locator('#bgScore .bgsl')).toHaveCount(3);
  await expect(map.locator('.bmbase')).toHaveCount(5);
  await shoot(page, '3-prep', () => mapFits(page, true));
  // The map is 580×420, and while it is open the minimap, the tracker and the chat give way (#424).
  const [arathi] = await screenBoxes(page, '#wBg .bmbox');
  expect(arathi[3]).toBeCloseTo(580, 0);
  expect(arathi[4]).toBeCloseTo(420, 0);
  expect(await visibilities(page)).toEqual(['hidden', 'hidden', 'hidden']);

  // A click on a base: the gold ring, the dashed line, « Ordre : attaquer … ».
  await map.locator('.bmbase', { hasText: 'Gold Mine' }).locator('.bmname').click();
  await expect(map.locator('.bmbase.ord')).toHaveCount(1);
  await expect(map.locator('.bml1')).toContainText(/Ordre : (attaquer|défendre) /);
  await expect(map.locator('svg.bmord line')).toHaveCount(1);
  expect(await map.locator('.bml1').textContent()).toMatch(/^Ordre : attaquer /);
  await expect(map.locator('[data-bgmap-cancel]')).toBeEnabled();
  expect(await labelsApart(page)).toBeNull();
  await page.mouse.move(5, 5);
  await shoot(page, '4-order', () => mapFits(page, true));

  // The gates open; until a base is assaulted (its bar visible).
  await setSpeed(page, 8);
  const d0 = await dotsAt(page);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.match?.open === true), { timeout: 240_000, intervals: [200] }).toBe(true);
  await expect(map.locator('.bmbar').first()).toBeVisible({ timeout: 240_000 });
  await page.waitForTimeout(3000);
  expect(await dotsAt(page)).not.toBe(d0);
  expect(await labelsApart(page)).toBeNull();
  await setSpeed(page, 1);
  // The score lines follow the match: the gates' line is gone once they are open.
  await expect(page.locator('#bgScore .bgsl.prep')).toHaveCount(0);
  await expect(page.locator('#bgScore .bgsl')).toHaveCount(2);
  await shoot(page, '5-assault', () => mapFits(page, true));

  // The hero in a fight, the window open: the target frame is visible.
  await setSpeed(page, 8);
  // (Waited for inside the page, which freezes the sim the frame a fight seats the hero: a poll from outside could miss a short fight.)
  const seen = await page.evaluate(() => new Promise<boolean>((done) => {
    const ga = (window as any).__ga;
    const t0 = Date.now();
    const id = setInterval(() => {
      if (ga.game.match?.fights.some((f: any) => f.scene)) { clearInterval(id); ga.setSpeed(0); done(true); }
      else if (Date.now() - t0 > 300_000) { clearInterval(id); done(false); }
    }, 5);
  }));
  expect(seen).toBe(true);
  await setSpeed(page, 1);
  await expect(page.locator('#target')).toBeVisible();
  await expect(page.locator('#loc')).toHaveText('Arathi Basin');
  await shoot(page, '6-fight', async () => {
    await mapFits(page, true);
    expect(await clear(page, '#wBg', ['#target', '#party', '#buffs'])).toEqual([]);
  });

  // Closed by its ×, the map gives the pieces back; M opens it again and they are hidden again.
  await map.locator('[data-bgmap-close]').click();
  await expect(map).toBeHidden();
  expect(await visibilities(page)).toEqual(['visible', 'visible', 'visible']);
  await page.keyboard.press('m');
  await expect(map).toBeVisible();
  expect(await visibilities(page)).toEqual(['hidden', 'hidden', 'hidden']);

  // The order cancelled; the scores during the match, then closed.
  await map.locator('[data-bgmap-cancel]').click();
  await expect(map.locator('.bml1')).not.toContainText('Ordre');
  await expect(map.locator('[data-bgmap-cancel]')).toBeDisabled();
  await setSpeed(page, 0);
  await map.locator('[data-bgmap-scores]').click();
  const board = page.locator('#veil .bgsb');
  await expect(board).toBeVisible();
  await expect(board).toContainText('Arathi Basin');
  await expect(board.locator('#bgsclose')).toHaveText('Fermer');
  await page.locator('#bgsclose').click();
  await expect(board).toBeHidden();

  // The match to its end, no order given at the end: the board.
  await setSpeed(page, 8);
  await expect(board).toBeVisible({ timeout: 600_000 });
  await setSpeed(page, 0);
  // A « Sur la route » frame can open over the board: closed by its ✕ (the default answer). The sim is frozen, so no other opens;
  // the wait is for the frame's own redraw, a few times a second.
  await page.waitForTimeout(500);
  if (await page.locator('#rmX').isVisible()) await page.locator('#rmX').click();
  await expect(page.locator('#roadMoment')).toBeHidden();
  await expect(board.locator('#bgsclose')).toHaveText('Quitter le champ de bataille');
  await expect(board).toContainText(/(L'Alliance|La Horde) gagne/);
  await expect(board.locator('.bsfoot')).toContainText('Honneur gagné');
  expect(await board.locator('.bsrow:not(.bshd)').count()).toBeGreaterThan(10);
  expect(await board.locator('.bsrow.me').count()).toBe(1);
  await expect(page.locator('#bgScore')).toBeHidden();
  // The match's end closed the map: the pieces it hid are back.
  await expect(map).toBeHidden();
  expect(await visibilities(page)).toEqual(['visible', 'visible', 'visible']);
  await expect(page.locator('#loc')).not.toHaveText('Arathi Basin');
  // (a modal veil: it lies over the HUD on purpose, and inside the screen.)
  await shoot(page, '7-board', async () => {
    const [b] = await screenBoxes(page, '#veil .bgsb');
    const scr = await page.evaluate(() => ({ w: document.getElementById('screen')!.offsetWidth, h: document.getElementById('screen')!.offsetHeight }));
    expect(b[1]).toBeGreaterThanOrEqual(0);
    expect(b[2]).toBeGreaterThanOrEqual(0);
    expect(b[1] + b[3]).toBeLessThanOrEqual(scr.w + 1);
    expect(b[2] + b[4]).toBeLessThanOrEqual(scr.h + 1);
  });
  // The hero is back on the road behind the board: a road moment may have opened over its tabs. Its ✕ takes the default.
  const moment = page.locator('#roadMoment');
  if (await moment.isVisible()) {
    await moment.locator('#rmX').click();
    await expect(moment).toBeHidden();
  }
  for (const [t, cls] of [['alliance', 'alliance'], ['horde', 'horde']] as const) {
    await board.locator(`[data-bgtab="${t}"]`).click();
    const names = board.locator('.bsrow:not(.bshd) .name');
    expect(await names.count()).toBeGreaterThan(0);
    for (const c of await names.evaluateAll((es) => es.map((e) => e.className))) expect(c).toContain(cls);
  }
  await board.locator('[data-bgtab="all"]').click();
  await page.locator('#bgsclose').click();
  await expect(board).toBeHidden();

  // The road again.
  await setSpeed(page, 4);
  await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('zone');
  await inZone(page);
  await expect(map).toBeHidden();
  expect(errors).toEqual([]);
});

test('a reload mid-match: the deserter’s chat line and the greyed finder button', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': bgSave() }, '?seed=7');
  await inZone(page);
  // Out of the inn and on the road before the queue (a match starts when the hero is free).
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 8);
  await page.evaluate(() => { const g = (window as any).__ga.game; g.dispatch({ type: 'bgQueue', bg: g.content.pvp.battlegrounds.find((b: any) => b.name === 'Arathi Basin').id }); g.bgQueue.left = 0; });
  await playUntil(page, (g) => g.bgQueue?.phase === 'prop');
  await expect(page.locator('#pin')).toBeVisible();
  await page.locator('#pin').click();
  await setSpeed(page, 8);
  await expect(page.locator('#wBg')).toBeVisible({ timeout: 60_000 });
  await setSpeed(page, 1);
  // The save of the match's start holds the deserter's wait; a reload ends the match.
  await page.evaluate(() => (window as any).__ga.game.touch('save'));
  await page.waitForTimeout(1500);
  await page.reload();
  await enterWorld(page);
  await inZone(page);
  // The absence's summary, if the reload is long enough to earn one.
  const cont = page.getByRole('button', { name: 'Continuer' });
  if (await cont.isVisible()) await cont.click();
  await expect(page.locator('#chat')).toContainText('Tu as quitté le champ de bataille : match perdu. Déserteur pendant');
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  await lfg.locator('.bgr', { hasText: 'Warsong Gulch' }).click();
  const find = lfg.locator('.qpb').first();
  await expect(find).toContainText(/Déserteur : \d+:\d\d/);
  await page.mouse.move(5, 5);
  await shoot(page, '8-deserter');
  expect(errors).toEqual([]);
});

test('a level 19 hero reads « Niveau 20 requis »', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...bgSave(), level: 19 } }, '?seed=7');
  await inZone(page);
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  // Warsong Gulch (level 10) the hero can join; Arathi Basin (level 20) and Alterac Valley (level 51) he cannot.
  await lfg.locator('.bgr', { hasText: 'Warsong Gulch' }).click();
  await expect(lfg.locator('.qpb').first()).toContainText('Rejoindre la file');
  await lfg.locator('.bgr', { hasText: 'Arathi Basin' }).click();
  await expect(lfg.locator('.qpb.off')).toContainText('Niveau 20 requis');
  await page.mouse.move(5, 5);
  await shoot(page, '9-level');
  expect(errors).toEqual([]);
});

test('a Soirée JcJ under way: the finder’s tab offers « Arrêter la soirée » and names who comes along', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  // A guild of 12 and a night that began a minute ago, written in the save (the sim's clock follows the real one at boot).
  const at = Date.now() - 60_000;
  const members = Array.from({ length: 12 }, (_, i) => ({
    name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: i < 3 ? 'tank' : 'dps', level: 25, loyalty: 100,
    gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12,
  }));
  const save = { ...bgSave(), guild: { founded: true, tier: 3, members }, calendar: { nextId: 2, events: [{ id: 1, kind: 'bg', raidId: '', bg: 'bg:3', at, tz: 0, weekId: isoWeekAt(at, 0) }] } };
  await boot(page, { 'groupe-aleatoire-v4': save }, '?seed=7');
  await inZone(page);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.night?.kind ?? null), { timeout: 90_000 }).toBe('bg');
  await expect(page.locator('#bgScore .night')).toContainText('Soirée JcJ', { timeout: 90_000 });
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  await expect(lfg).toContainText('Arathi Basin');
  await expect(lfg.locator('#find')).toContainText('Arrêter la soirée');
  await expect(lfg).toContainText(/Soirée JcJ en cours : (\d+ inscrits? en ligne viendr|aucun inscrit en ligne ne vient)/);
  await page.mouse.move(5, 5);
  await shoot(page, '10-night-tab');
  await lfg.locator('#find').click();
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.calendar.events[0].result?.stopped === true)).toBe(true);
  await expect(page.locator('#bgScore')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__ga.game.bgQueue)).toBeNull();
  expect(errors).toEqual([]);
});

test('Warsong Gulch at level 15: the tab, the queue, the flags in every state, the order on a flag, the board, the way out', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...bgSave(), level: 15 } }, '?seed=7');
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 8);

  // The tab: both rows, the bracket 10-19, Arathi's level gate.
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  const wsg = lfg.locator('.bgr', { hasText: 'Warsong Gulch' });
  await wsg.click();
  await expect(lfg).toContainText('Ta tranche : niveaux 10-19');
  await expect(wsg).toContainText('niv. 10-60 · 10 contre 10');
  await expect(lfg.locator('.bgr', { hasText: 'Arathi Basin' })).toBeVisible();
  await expect(lfg.locator('.qpb').first()).toBeVisible();
  await wsg.click();
  await expect(lfg.locator('#find')).toContainText('Rejoindre la file');
  await page.mouse.move(5, 5);
  await shoot(page, 'w1-tab');
  await lfg.locator('.bgr', { hasText: 'Arathi Basin' }).click();
  await expect(lfg.locator('.qpb.off')).toContainText('Niveau 20 requis');
  await wsg.click();
  await lfg.locator('#find').click();
  await expect(page.locator('#qpill')).toContainText('Warsong Gulch');
  await closeOpen(page);

  // The proposal, then the map in preparation.
  await bgProposal(page);
  await page.locator('#pin').click();
  await setSpeed(page, 8);
  const map = page.locator('#wBg');
  await expect(map).toBeVisible({ timeout: 60_000 });
  expect(await mode(page)).toBe('bg');
  await setSpeed(page, 0);
  await expect(page.locator('#bgScore .bgsl.prep')).toBeVisible();
  await expect(map.locator('.bmflag')).toHaveCount(2);
  // The hero's side is a raid (#423): ten seats in two groups of five, the hero's cell marked, the raid frames the PvE raids use.
  await expect(page.locator('#party.raid .rfg')).toHaveCount(2);
  await expect(page.locator('#party .rfc')).toHaveCount(10);
  await expect(page.locator('#party .rfg').first().locator('.rfc')).toHaveCount(5);
  await expect(page.locator('#party .rfc.me')).toHaveCount(1);
  await expect(page.locator('#party .pf')).toHaveCount(0);
  await shoot(page, 'w2-prep', () => mapFits(page, true));

  // The gates open; a click on the enemy flag.
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.match?.open === true), { timeout: 240_000, intervals: [200] }).toBe(true);
  await setSpeed(page, 0);
  const sides = await page.evaluate(() => { const m = (window as any).__ga.game.match; return { me: m.hero as string, enemy: m.hero === 'alliance' ? 'horde' : 'alliance' }; });
  const enemyFlag = map.locator(`.bmflag.${sides.enemy}`);
  await enemyFlag.locator('.bmfg').click();
  await expect(enemyFlag).toHaveClass(/ord/);
  await expect(map.locator('.bml1')).toContainText('Ordre : ');
  await expect(map.locator('svg.bmord line')).toHaveCount(1);
  await page.mouse.move(5, 5);
  await shoot(page, 'w3-order', () => mapFits(page, true));

  // Each flag state set by hand, the sim frozen.
  const setFlag = (flag: object) => page.evaluate(([s, f]) => {
    const ga = (window as any).__ga;
    Object.assign(ga.game.match.flags[s as string], f);
    ga.game.touch('bg');
  }, [sides.enemy, flag] as const);
  const ally = await page.evaluate(() => { const m = (window as any).__ga.game.match; return m.players.find((p: any) => p.team === m.hero && !p.me).name as string; });
  const heroName = await page.evaluate(() => { const m = (window as any).__ga.game.match; return m.players.find((p: any) => p.me).name as string; });
  await setFlag({ state: 'carried', carrier: ally, left: 0 });
  await expect(page.locator('#bgScore')).toContainText('drapeau pris par');
  await expect(enemyFlag).toHaveClass(/carried/);
  await shoot(page, 'w4-carried', () => mapFits(page, true));
  await setFlag({ state: 'dropped', carrier: null, left: 7000 });
  await expect(page.locator('#bgScore')).toContainText('drapeau au sol');
  await expect(enemyFlag.locator('.bmbar')).toBeVisible();
  await shoot(page, 'w5-dropped', () => mapFits(page, true));
  await setFlag({ state: 'back', carrier: null, left: 18000 });
  await expect(page.locator('#bgScore')).toContainText('drapeau de retour dans');
  await shoot(page, 'w6-back', () => mapFits(page, true));
  await setFlag({ state: 'carried', carrier: heroName, left: 0 });
  await expect(map.locator('.bml1')).toContainText('Tu portes le drapeau');
  await shoot(page, 'w7-hero-carries', () => mapFits(page, true));
  await setFlag({ state: 'home', carrier: null, left: 0 });

  // « Quitter… » asks for the deserter's confirm; « Non » stays in.
  await map.locator('[data-bgmap-quit]').click();
  await expect(page.locator('#confirmPop')).toContainText('Quitter le champ de bataille ? Tu seras déserteur pendant');
  await page.locator('#cfNo').click();
  await expect(page.locator('#confirmPop')).toBeHidden();

  // The match won by hand: the board and its two heads.
  await page.evaluate(() => {
    const m = (window as any).__ga.game.match;
    m.score[m.hero] = 3;
    const me = m.players.find((p: any) => p.me);
    me.feats = [2, 1];
  });
  await setSpeed(page, 8);
  const board = page.locator('#veil .bgsb');
  await expect(board).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 0);
  await expect(board).toContainText('Drapeaux capturés');
  await expect(board).toContainText('Drapeaux ramenés');
  await shoot(page, 'w8-board');
  await page.locator('#bgsclose').click();
  await expect(board).toBeHidden();
  await setSpeed(page, 4);
  await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('zone');
  // Back to the party frames once the match is over.
  await expect(page.locator('#party.raid')).toHaveCount(0);
  await expect(page.locator('#party .rfc')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Alterac Valley: « Niveau 51 requis » at level 50, the finder’s row', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...bgSave(), level: 50 } }, '?seed=7');
  await inZone(page);
  await setSpeed(page, 8);
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  await lfg.locator('.bgr', { hasText: 'Alterac Valley' }).click();
  await expect(lfg.locator('.qpb.off')).toContainText('Niveau 51 requis');
  await page.mouse.move(5, 5);
  await shoot(page, 'a0-level');
  expect(errors).toEqual([]);
});


test('Alterac Valley at level 60: the tall window in the preparation, a tower burning, an order', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...bgSave(), level: 60, settings: { autoTravel: false } } }, '?seed=7');
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 8);
  const lfg = page.locator('#wLfg');
  await page.keyboard.press('i');
  await expect(lfg).toBeVisible();
  await lfg.locator('.cat[data-c="bg"]').click();
  await lfg.locator('.bgr', { hasText: 'Alterac Valley' }).click();
  await expect(lfg.locator('#find')).toContainText('Rejoindre la file');
  await lfg.locator('#find').click();
  await expect(page.locator('#qpill')).toContainText('Alterac Valley');
  await closeOpen(page);
  await bgProposal(page);
  await shoot(page, 'a1-proposal');
  await page.locator('#pin').click();
  await setSpeed(page, 8);
  const map = page.locator('#wBg');
  await expect(map).toBeVisible({ timeout: 60_000 });
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await setSpeed(page, 0);
  await expect(map).toHaveClass(/\bav\b/);
  // Forty seats in eight groups of five.
  await expect(page.locator('#party.raid .rfg')).toHaveCount(8);
  await expect(page.locator('#party .rfc')).toHaveCount(40);
  await expect(map.locator('.bmbox')).toHaveCSS('height', '440px');
  // Alterac Valley's window covers nothing: the chat stays.
  expect(await visibilities(page)).toEqual(['visible', 'visible', 'visible']);
  await expect(map.locator('.avrow').first()).toBeVisible();

  // Over neither the action bar nor the chat, at both widths; the strip stays whole.
  const tall = async () => {
    await mapFits(page, true);
    expect(await clear(page, '#wBg', ['#trip', '#veil .pready'])).toEqual([]);
    const [strip] = await screenBoxes(page, '#wBg .bmbox');
    expect(strip[3]).toBeCloseTo(150, 0);
    expect(strip[4]).toBeCloseTo(440, 0);
  };
  await shoot(page, 'a1-prep', tall);

  // A tower burns: its bar and time in the list.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    const m = ga.game.match;
    const key = Object.keys(m.bases).find((k) => k.startsWith('tower:') && m.bases[k].holder)!;
    const b = m.bases[key];
    b.assault = b.holder === 'alliance' ? 'horde' : 'alliance';
    b.left = 150_000;
    ga.game.touch('bg');
  });
  await expect(map.locator('.avsub .bmbar').first()).toBeVisible();
  await expect(page.locator('#loc')).toHaveText('Alterac Valley');
  await shoot(page, 'a2-burning', tall);

  // A click on a row: the gold ring on the strip, « Ordre : … », the dashed line; again, it cancels.
  await map.locator('.avrow').nth(3).click();
  await expect(map.locator('.avrow.ord')).toHaveCount(1);
  await expect(map.locator('.bml1')).toContainText(/Ordre : (attaquer|défendre) /);
  await expect(map.locator('svg.bmord line')).toHaveCount(1);
  await page.mouse.move(5, 5);
  await shoot(page, 'a3-order', tall);
  await map.locator('[data-bgmap-cancel]').click();
  await expect(map.locator('.avrow.ord')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Warsong Gulch: once the hero’s fight is over, no spell effect is left on the field (#461)', async ({ page }) => {
  test.setTimeout(600_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...bgSave(), level: 15 } }, '?seed=7');
  await inZone(page);
  await expect.poll(() => page.evaluate(() => ['wait', 'come', 'fight'].includes((window as any).__ga.game.zone.phase)), { timeout: 60_000 }).toBe(true);
  await setSpeed(page, 8);
  await page.keyboard.press('i');
  const lfg = page.locator('#wLfg');
  await lfg.locator('.cat[data-c="bg"]').click();
  await lfg.locator('.bgr', { hasText: 'Warsong Gulch' }).click();
  await lfg.locator('#find').click();
  await expect(page.locator('#qpill')).toContainText('Warsong Gulch');
  await closeOpen(page);
  await bgProposal(page);
  await page.locator('#pin').click();
  await setSpeed(page, 8);
  await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('bg');
  // Waited for inside the page: the hero seated in a fight with effects playing, then the fight over; the sim frozen once it has been for 6 s of play.
  const left = await page.evaluate(() => new Promise<number>((done) => {
    const ga = (window as any).__ga;
    let fought = false;
    let overAt = 0;
    const t0 = Date.now();
    const id = setInterval(() => {
      const inFight = !!ga.game.match?.fights.some((f: any) => f.scene);
      if (inFight) { fought = true; overAt = 0; }
      else if (fought) {
        overAt = overAt || Date.now();
        if (Date.now() - overAt > 2500) { clearInterval(id); ga.setSpeed(0); done(ga.view.fx.size); }
      }
      if (Date.now() - t0 > 400_000) { clearInterval(id); done(-1); }
    }, 50);
  }));
  expect(left, 'effects left on the field after the fight (-1: no fight seen)').toBe(0);
  await shoot(page, 'w9-fight-over');
  expect(errors).toEqual([]);
});
