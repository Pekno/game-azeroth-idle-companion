import { expect, test, type Page } from '@playwright/test';
import { pickDropdown } from './dropdown.ts';

/*
 * The guild calendar: the minimap's clock opens the « Calendrier » tab, a raid night is planned two days ahead (weekly), the form's
 * expected sign-ups are the pane's, a second Molten Core of the week is refused while its lock is ended, the DKP view, the night's
 * chat line and prompt, « Plus tard », « Lancer le raid » left in the pane, the missed night and the limit of 4 weeks.
 * The sim's clock is steered with the `clock` command (a page timer holds it: the UI's own minute tick would move it back to now),
 * never with Playwright's fake clock, which would freeze the loop. Screenshots land in test-results/screens/, at 1152 and 1512 wide.
 */

const SHOTS = 'test-results/screens';
const MC = 'raid:409';
const HOUR = 3_600_000;

const raiderSave = () => ({ v: 4, name: 'Raideuse', race: 'humain', gender: 'f', cls: 'Guerrier', level: 60, xp: 0, zone: 'zone:12', role: 'tank', settings: { autoTravel: false }, savedAt: Date.now() });

async function enter(page: Page): Promise<void> {
  await page.addInitScript((save) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(save));
    sessionStorage.setItem('e2e-seeded', '1');
  }, raiderSave());
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
}

/** A founded guild of 40 at 60 (as raid.spec's), the raids' quest doors open. */
const foundGuild = (page: Page) => page.evaluate(() => {
  const g = (window as any).__ga.game;
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) {
    const role = i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps';
    const [cls, race] = role === 'tank' ? ['Guerrier', 'nain'] : role === 'heal' ? ['Prêtre', 'humain'] : ['Mage', 'humain'];
    g.player.guild.members.push({ name: `Membre${i}`, cls, race, gender: i % 2 ? 'f' : 'm', role, level: 60, loyalty: 60, gs: 1166, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12 });
  }
  for (const id of ['dungeon:230', 'dungeon:229:1', 'dungeon:229:2']) g.player.bossKills[id] = g.content.dungeons.find((d: any) => d.id === id).bosses.map(() => 1);
});

/** Holds the sim's clock at `now` (the UI's minute tick would set the real time back). */
const steer = (page: Page, now: number) => page.evaluate((now) => {
  const w = window as any;
  w.__calNow = now;
  w.__ga.game.dispatch({ type: 'clock', now });
  if (!w.__calTimer) w.__calTimer = setInterval(() => w.__ga.game.dispatch({ type: 'clock', now: w.__calNow }), 200);
}, now);

/** The local day key (« 2026-12-02 ») `n` days from the real now, and that day's local weekday (Monday 0). */
const dayIn = (page: Page, n: number) => page.evaluate((n) => {
  const d = new Date(); d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, '0');
  return { key: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, wd: (d.getDay() + 6) % 7 };
}, n);

/** Clicks a day's cell, paging to its month when it is not on the grid. */
async function pickDay(page: Page, key: string): Promise<void> {
  const cell = page.locator(`#wGuild [data-calday="${key}"]`);
  for (let i = 0; i < 3 && !(await cell.count()); i++) await page.locator('#wGuild [data-calmonth="1"]').click();
  await cell.click();
}

/** The pane at both widths: a screenshot each, back at 1152 after. */
async function shots(page: Page, name: string, check?: (page: Page) => Promise<void>): Promise<void> {
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(250);
    await check?.(page);
    await page.screenshot({ path: `${SHOTS}/31-calendar-${name}-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(250);
}

/** No line of the pane goes past the pane's own right edge (a cut word has no ellipsis), and none is scrolled sideways. */
async function paneHolds(page: Page): Promise<void> {
  const bad = await page.evaluate(() => {
    const pane = document.querySelector('#wGuild .qscroll.gpane') as HTMLElement;
    const r = pane.getBoundingClientRect();
    const out: string[] = [`pane ${Math.round(r.left)}-${Math.round(r.right)} sw ${pane.scrollWidth} cw ${pane.clientWidth}`];
    for (const el of Array.from(pane.querySelectorAll('.calpane *')) as HTMLElement[]) {
      const b = el.getBoundingClientRect();
      if (b.width && b.right > r.right + 1) out.push(`${el.className || el.tagName}: ${Math.round(b.right)} ${(el.textContent ?? '').slice(0, 30)}`);
    }
    const btns = Array.from(pane.querySelectorAll('.calpane button')) as HTMLElement[];
    const lines = Array.from(pane.querySelectorAll('.calpane .rline, .calpane .rhead, .calpane .rwhy')) as HTMLElement[];
    for (const l of lines) {
      if (l.scrollWidth > l.clientWidth + 1 && !l.title) out.push(`wide: ${(l.textContent ?? '').slice(0, 30)}`);
      const a = l.getBoundingClientRect();
      for (const bt of btns) {
        if (l.contains(bt)) continue;
        const c = bt.getBoundingClientRect();
        if (a.width && c.width && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom) out.push(`overlap: ${(l.textContent ?? '').slice(0, 30)} / ${(bt.textContent ?? '').slice(0, 20)}`);
      }
    }
    return out;
  });
  expect(bad.length, bad.join('\n')).toBe(1);
}

/** No cell of the grid is clipped by its list, and the loot rule line can be scrolled to inside the pane. */
async function layoutHolds(page: Page): Promise<void> {
  const list = (await page.locator('#wGuild .qscroll.glist').boundingBox())!;
  const cells = page.locator('#wGuild .calc');
  expect(await cells.count()).toBe(42);
  for (let i = 0; i < 42; i++) {
    const b = (await cells.nth(i).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(list.x - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(list.x + list.width + 1);
    expect(b.y).toBeGreaterThanOrEqual(list.y - 1);
    expect(b.y + b.height).toBeLessThanOrEqual(list.y + list.height + 1);
  }
  await paneHolds(page);
  await page.locator('#glootrule').scrollIntoViewIfNeeded();
  const pane = (await page.locator('#wGuild .qscroll.gpane').boundingBox())!;
  const rule = (await page.locator('#glootrule').boundingBox())!;
  expect(rule.y).toBeGreaterThanOrEqual(pane.y - 1);
  expect(rule.y + rule.height).toBeLessThanOrEqual(pane.y + pane.height + 1);
}

test('the guild calendar: plan a raid night, its sign-ups, the night’s prompt, a missed night and the limit', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await foundGuild(page);
  const t0 = Date.now();
  await steer(page, t0);

  // The minimap's clock opens the guild window on « Calendrier ».
  await page.locator('#clock').click();
  const win = page.locator('#wGuild');
  await expect(win).toBeVisible();
  await expect(win.locator('.ftitle')).toHaveText('Calendrier');
  await expect(win.locator('.caltoday')).toContainText('(heure réelle)');
  await expect(win.locator('.calc')).toHaveCount(42);

  // A day in 2 days, Molten Core at 21:00 every week: the form's expected sign-ups are the pane's.
  const plan = await dayIn(page, 2);
  await pickDay(page, plan.key);
  await expect(win.locator('.calpane')).toContainText('Aucun événement ce jour.');
  await shots(page, 'empty-day');
  await win.locator('[data-calplan]').click();
  await pickDropdown(win, '#calraid', MC);
  await pickDropdown(win, '#calhour', '21:00');
  await win.locator('[data-calrep]').click();
  await expect(win.locator('.calpane')).toContainText('Inscrits attendus : ≈ ');
  const expected = await win.locator('.calpane').innerText().then((t) => /Inscrits attendus :\s*≈ (\d+)\/40/.exec(t)![1]);
  await shots(page, 'form', paneHolds);
  await win.locator('[data-calgo]').click();
  await expect(win.locator(`.calc[data-calday="${plan.key}"] .ci`)).toHaveText('CM');
  await expect(win.locator('.calpane')).toContainText(`Inscrits : ≈ ${expected}/40`);
  await expect(win.locator('.calpane')).toContainText('Chaque semaine : oui');
  await expect(win.locator('.calpane')).toContainText('Dans ');
  await expect(win.locator('.calpane [data-raidgo]')).toHaveCount(0);
  await shots(page, 'event', layoutHolds);

  // A second Molten Core the same week, its lock ended: « Planifier » is greyed with the reason, in red.
  const week = await page.evaluate(() => (window as any).__ga.game.player.calendar.events[0].weekId as string);
  const other = await dayIn(page, plan.wd < 6 ? 3 : 1);
  await page.evaluate(({ week }) => { (window as any).__ga.game.player.raidLocks['raid:409'] = { weekId: week, down: [], ended: true }; }, { week });
  await pickDay(page, other.key);
  await win.locator('[data-calplan]').click();
  await expect(win.locator('[data-calgo]')).toBeDisabled();
  await expect(win.locator('.calpane .rwhy')).toContainText('est verrouillé cette semaine-là');
  await shots(page, 'refused', paneHolds);
  await win.locator('[data-calback]').click();
  await page.evaluate(() => { delete (window as any).__ga.game.player.raidLocks['raid:409']; });

  // The DKP view and « Retour ».
  await win.locator('[data-caldkp]').click();
  await expect(win.locator('.calpane [data-calback]')).toBeVisible();
  await shots(page, 'dkp');
  await win.locator('[data-calback]').click();
  await expect(win.locator('[data-caldkp]')).toBeVisible();

  // Five minutes before the hour: the gold chat line, then the prompt once the hero is between two steps.
  // The prompt is for a player who is playing: the window (which would cover it) is closed.
  await win.locator('[data-close="wGuild"]').first().click();
  await expect(win).toBeHidden();
  const at = await page.evaluate(() => (window as any).__ga.game.player.calendar.events[0].at as number);
  await steer(page, at - 5 * 60_000);
  await expect(page.locator('#chatbox')).toContainText('se connectent pour Cœur du Magma');
  await expect(page.locator('#nightgo')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('#pops .nightpop')).toContainText('inscrits sont en ligne');
  await shots(page, 'prompt');
  await page.locator('#nightlater').click();
  await expect(page.locator('#nightgo')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(page.locator('#nightgo')).toHaveCount(0);
  await page.locator('#clock').click();
  await pickDay(page, plan.key);
  await expect(win.locator('.calpane [data-raidgo]')).toBeVisible();
  await expect(win.locator('.calpane')).toContainText('Inscrits : ');
  await shots(page, 'night', layoutHolds);

  // Past the window, the raid not launched: « ✗ » on the cell, « Manqué » in the pane.
  await steer(page, at + 3 * HOUR + 60_000);
  await expect(win.locator(`.calc[data-calday="${plan.key}"] .cm`)).toHaveText('✗');
  await win.locator(`[data-calday="${plan.key}"]`).click();
  await expect(win.locator('.calpane')).toContainText('Manqué');
  await shots(page, 'missed');

  // The weekly repeat made the next night; a day 5 weeks ahead of the clock is beyond the limit.
  expect(await page.evaluate(() => (window as any).__ga.game.player.calendar.events.filter((e: any) => !e.missed).length)).toBe(1);
  const far = await dayIn(page, 3 + 35);
  await pickDay(page, far.key);
  await expect(win.locator('.calpane')).toContainText('On planifie jusqu’à 4 semaines à l’avance.');
  await expect(win.locator('.calpane [data-calplan]')).toHaveCount(0);
  await shots(page, 'beyond', layoutHolds);

  expect(errors).toEqual([]);
});

test('the guild calendar: a Soirée JcJ is planned, its pane, the pop, the strip and its stop, the report of a past night', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await foundGuild(page);
  const t0 = Date.now();
  await steer(page, t0);

  await page.locator('#clock').click();
  const win = page.locator('#wGuild');
  await expect(win).toBeVisible();
  const plan = await dayIn(page, 2);
  await pickDay(page, plan.key);
  await win.locator('[data-calplan]').click();

  // The type switch: the raid's form (« /40 »), then the night's (« /15 », the bracket, the shared budget).
  await expect(win.locator('#calraid')).toBeVisible();
  await expect(win.locator('.calpane')).toContainText('/40');
  await pickDropdown(win, '#calkind', 'bg');
  await expect(win.locator('#calbg')).toBeVisible();
  await expect(win.locator('#calraid')).toHaveCount(0);
  await win.locator('#calbg').click();
  await page.locator('#ddList .ddi', { hasText: 'Bassin Arathi' }).click();
  await pickDropdown(win, '#calhour', '21:00');
  await expect(win.locator('.calpane')).toContainText(/Inscrits attendus :\s*≈ \d+\/15/);
  await expect(win.locator('.calpane')).not.toContainText('/40');
  await expect(win.locator('.calpane')).toContainText('Ta tranche : niveaux 60');
  await expect(win.locator('.calpane')).toContainText('Budget commun');
  await expect(win.locator('[data-calgo]')).toBeEnabled();
  await shots(page, 'bg-form', paneHolds);
  await win.locator('[data-calgo]').click();

  // The pane before the window.
  await expect(win.locator(`.calc[data-calday="${plan.key}"] .ci`)).toHaveText('BA');
  await expect(win.locator('.calpane')).toContainText('Soirée JcJ · Bassin Arathi');
  await expect(win.locator('.calpane')).toContainText('(heure réelle)');
  await expect(win.locator('.calpane')).toContainText(/Inscrits : ≈ \d+\/15/);
  await expect(win.locator('.calpane')).toContainText('même en ton absence');
  await expect(win.locator('.calpane [data-calcancel]')).toBeVisible();
  await expect(win.locator('.calpane [data-raidgo]')).toHaveCount(0);
  await shots(page, 'bg-event', paneHolds);

  // The window opens: the pop (the window closed), then the strip with its stop button.
  await win.locator('[data-close="wGuild"]').first().click();
  await expect(win).toBeHidden();
  const ev = await page.evaluate(() => { const e = (window as any).__ga.game.player.calendar.events[0]; return { id: e.id as number, at: e.at as number, kind: e.kind as string }; });
  expect(ev.kind).toBe('bg');
  await steer(page, ev.at + 60_000);
  await expect(page.locator('#pops .nightpop')).toContainText('Soirée JcJ · Bassin Arathi', { timeout: 90_000 });
  await expect(page.locator('#nightstopnow')).toBeVisible();
  await shots(page, 'bg-pop');
  await page.locator('#nightok').click();
  await expect(page.locator('#pops .nightpop')).toHaveCount(0);
  await expect(page.locator('#bgScore .night')).toContainText('Soirée JcJ', { timeout: 90_000 });
  const stop = page.locator('#nightstop');
  await expect(stop).toBeVisible();
  await expect(stop).toHaveText('Arrêter la soirée');
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(250);
    const b = (await stop.boundingBox())!;
    const hit = await page.evaluate(({ x, y }) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('#nightstop') !== null, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    expect(hit, `the stop button takes the click at ${label}`).toBe(true);
    await page.screenshot({ path: `${SHOTS}/31-calendar-bg-strip-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // The pane in the window, then the stop.
  await page.locator('#clock').click();
  await pickDay(page, plan.key);
  await expect(win.locator('.calpane')).toContainText('inscrits en ligne');
  await expect(win.locator('.calpane [data-nightstop]')).toBeVisible();
  await shots(page, 'bg-night', paneHolds);
  await stop.click();
  await expect(win.locator('.calpane')).toContainText('Soirée arrêtée.');
  await expect(win.locator('.calpane [data-nightstop]')).toHaveCount(0);
  await expect(page.locator('#bgScore')).toBeHidden();

  // A past day with a report: seeded, the « Présents » list scrolls in its own box.
  await win.locator('[data-close="wGuild"]').first().click();
  await page.evaluate(({ id }) => {
    const g = (window as any).__ga.game;
    const e = g.player.calendar.events.find((x: any) => x.id === id);
    e.done = true;
    e.missed = false;
    e.result = {
      matches: 6, wins: 4, honor: 1840, hks: 37, marks: 14, renown: 32, me: { kills: 9, bases: 3 }, away: true,
      came: Array.from({ length: 9 }, (_, i) => ({ name: `Membre${i}`, kills: 21 - i, bases: i === 2 ? 11 : 4 })),
    };
  }, { id: ev.id });
  await steer(page, ev.at + 3 * HOUR + 60_000);
  await page.locator('#clock').click();
  await pickDay(page, plan.key);
  await expect(win.locator(`.calc[data-calday="${plan.key}"] .cm`)).toHaveText('✓');
  await expect(win.locator('.calpane')).toContainText('Jouée en ton absence');
  await expect(win.locator('.calpane')).toContainText('Matchs : 6 · 4 victoires, 2 défaites');
  await expect(win.locator('.calpane')).toContainText('Honneur : 1 840');
  await expect(win.locator('.calpane')).toContainText('Présents (9)');
  await expect(win.locator('.calpane .calcame > div')).toHaveCount(9);
  const box = await win.locator('.calpane .calcame').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  expect(box.sh, 'nine rows scroll inside the list').toBeGreaterThan(box.ch);
  await shots(page, 'bg-report', paneHolds);

  // The same past day as a raid night played away: the report, the « Présents » box scrolling, « Inconnus ».
  await win.locator('[data-close="wGuild"]').first().click();
  await page.evaluate(({ id, mc }) => {
    const g = (window as any).__ga.game;
    const e = g.player.calendar.events.find((x: any) => x.id === id);
    e.kind = 'raid';
    e.raidId = mc;
    delete e.bg;
    e.result = {
      matches: 0, wins: 0, honor: 0, hks: 0, marks: 0, renown: 0, me: { kills: 0, bases: 0 }, came: [], away: true,
      raid: { id: mc, killed: 7, down: 7, bosses: 10, wipes: 4, why: 'wipes', boss: 'Garr', epics: 16, mine: [], lapsed: 2, dkp: 70, came: Array.from({ length: 9 }, (_, i) => `Membre${i}`), strangers: 9, repair: 12500 },
    };
  }, { id: ev.id, mc: MC });
  await page.locator('#clock').click();
  await pickDay(page, plan.key);
  await expect(win.locator('.calpane')).toContainText('Jouée en ton absence');
  await expect(win.locator('.calpane')).toContainText('Boss vaincus : 7/10');
  await expect(win.locator('.calpane')).toContainText('Arrêt : 4 wipes sur Garr');
  await expect(win.locator('.calpane')).toContainText('2 pièces laissées (délai écoulé)');
  await expect(win.locator('.calpane')).toContainText('Réparations à prévoir : 1 po 25 pa');
  await expect(win.locator('.calpane')).toContainText('Présents (9)');
  await expect(win.locator('.calpane')).toContainText('Inconnus : 9');
  const rbox = await win.locator('.calpane .calcame').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  expect(rbox.sh, 'nine rows scroll inside the list').toBeGreaterThan(rbox.ch);
  await shots(page, 'raid-report', paneHolds);

  expect(errors).toEqual([]);
});
