import { expect, test, type Locator, type Page } from '@playwright/test';

/*
 * The talent window (ui/talents.ts, N) on the client's talent frame: its button and its count, a tree on its background with its talents,
 * the hover tooltip, a left click that puts a point in, a right click that takes it back (refused while a later pending point needs it),
 * « Annuler » and « Apprendre », the three tabs, a talent the game does not play, an active talent's spell in the spellbook, the hero too young
 * for a point, the trainer's reset and the character sheet's row. The screenshots (6x-talents-*) land in test-results/screens/. Any page error fails.
 */

const SHOTS = 'test-results/screens';

async function enter(page: Page, cls = 'Guerrier', level = 30, width = 1280): Promise<void> {
  // Auto-travel off: the hero is over Elwynn's level and would leave it, a trip that starts with the walk to the flight master and opens no Town (#470).
  const save = { v: 4, name: 'Testeur', race: cls === 'Druide' ? 'tauren' : cls === 'Chaman' ? 'orc' : 'humain', gender: 'm', cls, level, xp: 0, zone: 'zone:12', settings: { autoTravel: false }, savedAt: Date.now() };
  await page.setViewportSize({ width, height: 720 });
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
  // Nothing moves while the window is looked at.
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

const node = (page: Page, name: string): Locator => page.locator(`#wTalent .tnode[aria-label^="${name},"]`);
const count = (page: Page, name: string): Locator => node(page, name).locator('.trk b');
const points = (page: Page): Locator => page.locator('#wTalent .tpts');
const learned = (page: Page): Promise<Record<number, number>> => page.evaluate(() => ({ ...(window as any).__ga.game.player.talents }));
const spentOf = async (page: Page): Promise<number> => Object.values(await learned(page)).reduce((a, b) => a + b, 0);

/** Left clicks on a talent, n times. */
async function buy(page: Page, name: string, n: number): Promise<void> {
  for (let i = 0; i < n; i++) await node(page, name).click();
}

/** A screenshot of the page with the pointer out of the way. */
async function shot(page: Page, name: string): Promise<void> {
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** The badge's whole box is painted over the next micro button, not under it, closed and open (`.on` moves the button by a pixel),
 * at 1152 and 1512 wide, and the button stacks above its right neighbour. `tag` (the count) names the screenshots. */
async function badgeOnTop(page: Page, button: Locator, tag: string): Promise<void> {
  const badge = button.locator('.mbadge');
  const probe = (): Promise<{ covered: boolean; above: boolean }> => button.evaluate((btn) => {
    const el = btn.querySelector('.mbadge') as HTMLElement;
    const r = el.getBoundingClientRect();
    el.style.pointerEvents = 'auto'; // the badge ignores the mouse, so it is given it for the hit test
    const covered = [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]].every(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) === el);
    el.style.pointerEvents = '';
    const next = btn.nextElementSibling as HTMLElement;
    return { covered, above: Number(getComputedStyle(btn).zIndex) > (Number(getComputedStyle(next).zIndex) || 0) };
  });
  for (const w of [1152, 1512]) {
    await page.setViewportSize({ width: w, height: 720 });
    for (const open of [false, true]) {
      await button.evaluate((b, on) => b.classList.toggle('on', on), open);
      expect(await probe()).toEqual({ covered: true, above: true });
      const box = await badge.boundingBox();
      if (box) await page.screenshot({ path: `${SHOTS}/6x-talents-badge-${tag}-${w}${open ? '-on' : ''}.png`, clip: { x: box.x - 12, y: box.y - 6, width: box.width + 40, height: box.height + 30 } });
    }
    await button.evaluate((b) => b.classList.remove('on'));
  }
}

test('the badge of a one-digit count is on top of the next micro button too', async ({ page }) => {
  test.setTimeout(120_000);
  await enter(page, 'Guerrier', 18);
  const button = page.locator('#micro .mbtn[data-w="wTalent"]');
  await expect(button.locator('.mbadge')).toHaveText('9');
  await badgeOnTop(page, button, '9');
});

test('the window: open on N and by the button, hover, click, right click, cancel, learn, the tabs', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);

  // The button carries the points to spend; its click opens the window as N does, and either closes it.
  const button = page.locator('#micro .mbtn[data-w="wTalent"]');
  await expect(button.locator('.mbadge')).toHaveText('21');
  await badgeOnTop(page, button, '21');
  await expect(button).toHaveAttribute('title', 'Talents (N) : 21 points à dépenser');
  await button.click();
  await expect(page.locator('#wTalent')).toBeVisible();
  await button.click();
  await expect(page.locator('#wTalent')).toBeHidden();
  await page.keyboard.press('n');
  const win = page.locator('#wTalent');
  await expect(win).toBeVisible();
  await expect(win.locator('.ftitle')).toHaveText('Talents');
  await expect(win).toHaveClass(/\bfwin\b/);
  await expect(win.locator('.ftab')).toHaveText(['Arms 0', 'Fury 0', 'Protection 0']);
  await expect(win.locator('.ftab.on')).toHaveText('Arms 0');
  await expect(points(page)).toContainText('Points à dépenser : 21');
  await expect(win.locator('[data-tact="learn"]')).toHaveCount(0);
  await expect(win.locator('.qpb.off')).toHaveCount(2);
  // The whole tree is in the frame: every node inside the tree's well, the well in the frame, the tabs on the screen.
  const fits = await page.evaluate(() => {
    const s = document.getElementById('screen')!.getBoundingClientRect();
    const tabs = document.querySelector('#wTalent .ftabs')!.getBoundingClientRect();
    const f = document.querySelector('#wTalent .ufr')!.getBoundingClientRect();
    const tree = document.querySelector('#wTalent .ttree')!.getBoundingClientRect();
    const nodes = [...document.querySelectorAll('#wTalent .tnode')].map((n) => n.getBoundingClientRect());
    return {
      tabsIn: tabs.bottom <= s.bottom && f.top >= s.top,
      nodesIn: nodes.every((n) => n.left >= tree.left && n.right <= tree.right && n.top >= tree.top && n.bottom <= tree.bottom),
      treeIn: tree.left >= f.left && tree.right <= f.right && tree.bottom <= f.bottom,
    };
  });
  expect(fits).toEqual({ tabsIn: true, nodesIn: true, treeIn: true });
  await shot(page, '60-talents-open');

  // Hovering a talent: its name, rank, this rank's effect, the hint.
  await node(page, 'Improved Heroic Strike').hover();
  const tip = page.locator('#tip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Improved Heroic Strike');
  await expect(tip).toContainText('Rang 0/3');
  // (A talent with no point yet reads its first rank, labelled.)
  await expect(tip).toContainText('Rang 1 :');
  await expect(tip).toContainText('Réduit le coût en rage de Frappe héroïque de 1.');
  await expect(tip).toContainText('Clic pour apprendre');
  await expect(tip).not.toContainText('Rang suivant');
  await page.screenshot({ path: `${SHOTS}/61-talents-tooltip.png` });
  // A talent of the second tier is locked: the tooltip says why, in red, and a click does nothing.
  await node(page, 'Improved Charge').hover();
  await expect(tip).toContainText('Il faut 5 points en Arms.');
  await expect(tip).not.toContainText('Clic pour apprendre');
  await node(page, 'Improved Charge').click();
  await expect(points(page)).not.toContainText('en attente');
  await expect(count(page, 'Improved Charge')).toHaveCount(0);

  // Five points in the first tier: the counts, the line under the buttons, and the second tier opens.
  await buy(page, 'Improved Heroic Strike', 3);
  await buy(page, 'Deflection', 2);
  await expect(count(page, 'Improved Heroic Strike')).toHaveText('3/3');
  await expect(node(page, 'Improved Heroic Strike')).toHaveClass(/\bmax\b/);
  await expect(count(page, 'Deflection')).toHaveText('2/5');
  await expect(node(page, 'Deflection')).toHaveClass(/\bgo\b/);
  await expect(points(page)).toContainText('Points à dépenser : 16 (5 en attente)');
  await expect(win.locator('.ftab').first()).toHaveText('Arms 5');
  await expect(node(page, 'Improved Charge')).toHaveClass(/\bgo\b/);
  await expect(win.locator('[data-tact="learn"]')).toHaveCount(1);
  await buy(page, 'Improved Charge', 1);
  await expect(count(page, 'Improved Charge')).toHaveText('1/2');
  // The hover tooltip reads the rank held and, with room, the next one.
  await node(page, 'Improved Charge').hover();
  await expect(tip).toContainText('Rang 1/2');
  await expect(tip).toContainText('Rang suivant');
  await expect(tip).toContainText('Clic droit pour retirer');
  await page.screenshot({ path: `${SHOTS}/62-talents-pending.png` });

  // A right click on a point that the second tier's point needs is refused (the tooltip says so); the second tier's own comes back.
  await node(page, 'Deflection').click({ button: 'right' });
  await expect(count(page, 'Deflection')).toHaveText('2/5');
  await node(page, 'Deflection').hover();
  await expect(tip).toContainText('D’autres points en attente en dépendent.');
  await page.screenshot({ path: `${SHOTS}/63-talents-refused.png` });
  await node(page, 'Improved Charge').click({ button: 'right' });
  await expect(count(page, 'Improved Charge')).toHaveText('0/2');
  await node(page, 'Deflection').click({ button: 'right' });
  await expect(count(page, 'Deflection')).toHaveText('1/5');
  await expect(points(page)).toContainText('Points à dépenser : 17 (4 en attente)');

  // « Annuler » drops them all; the sim saw none.
  await win.locator('[data-tact="cancel"]').click();
  await expect(points(page)).not.toContainText('en attente');
  await expect(points(page)).toContainText('Points à dépenser : 21');
  await expect(node(page, 'Improved Heroic Strike')).toHaveClass(/\bgo\b/);
  await expect(count(page, 'Improved Heroic Strike')).toHaveText('0/3');
  expect(await spentOf(page)).toBe(0);

  // « Apprendre » spends them for real, in one command: the save holds them, the button's count drops, the tab counts them.
  await buy(page, 'Improved Heroic Strike', 3);
  await buy(page, 'Deflection', 2);
  await buy(page, 'Improved Charge', 1);
  await win.locator('[data-tact="learn"]').click();
  await expect(points(page)).toContainText('Points à dépenser : 15');
  await expect(points(page)).not.toContainText('en attente');
  await expect(win.locator('.ftab').first()).toHaveText('Arms 6');
  expect(await spentOf(page)).toBe(6);
  await expect(button.locator('.mbadge')).toHaveText('15');
  await expect(count(page, 'Improved Heroic Strike')).toHaveText('3/3');
  await expect(win.locator('.qpb.off')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(win).toBeHidden();
  await page.evaluate(() => (window as any).__ga.toggleWin('wTalent'));
  await shot(page, '64-talents-learned');


  // The tabs: another tree, its own background, its own counts; the choice is kept while the window is closed and opened again.
  const bgArms = await win.locator('.tbg').getAttribute('src');
  await win.locator('.ftab', { hasText: 'Fury' }).click();
  await expect(win.locator('.ftab.on')).toHaveText('Fury 0');
  expect(await win.locator('.tbg').getAttribute('src')).not.toBe(bgArms);
  await expect(node(page, 'Cruelty')).toBeVisible();
  await expect(node(page, 'Improved Heroic Strike')).toHaveCount(0);
  await shot(page, '66-talents-fury');

  // A talent the game does not play says so, in grey, under what it would do (Improved Intercept, the warrior's last one since Tactical Mastery plays, issue #28).
  await node(page, 'Improved Intercept').hover();
  await expect(tip).toContainText('Sans effet dans ce jeu');
  await page.screenshot({ path: `${SHOTS}/65-talents-no-mechanic.png` });
  await page.keyboard.press('n');
  await expect(win).toBeHidden();
  await page.keyboard.press('n');
  await expect(win.locator('.ftab.on')).toHaveText('Fury 0');
  expect(errors).toEqual([]);
});

test('closing the window drops the points waiting; an active talent comes to the spellbook', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await page.keyboard.press('n');
  const win = page.locator('#wTalent');
  await buy(page, 'Improved Heroic Strike', 2);
  await expect(points(page)).toContainText('(2 en attente)');
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await expect(points(page)).toContainText('Points à dépenser : 21');
  await expect(points(page)).not.toContainText('en attente');
  expect(await spentOf(page)).toBe(0);

  // Fury: ten points in the first tier, ten in the second, and Death Wish (tier 4: twenty in the tree) is the twenty-first.
  await win.locator('.ftab', { hasText: 'Fury' }).click();
  await buy(page, 'Booming Voice', 5);
  await buy(page, 'Cruelty', 5);
  await buy(page, 'Unbridled Wrath', 5);
  await buy(page, 'Improved Demoralizing Shout', 5);
  await expect(node(page, 'Death Wish')).toHaveClass(/\bgo\b/);
  await buy(page, 'Death Wish', 1);
  await expect(count(page, 'Death Wish')).toHaveText('1/1');
  await node(page, 'Death Wish').hover();
  await expect(page.locator('#tip')).toContainText('Enseigne');
  await page.screenshot({ path: `${SHOTS}/67-talents-active.png` });
  await win.locator('[data-tact="learn"]').click();
  await expect(points(page)).toContainText('Points à dépenser : 0');
  await expect(page.locator('#chat')).toContainText('Tu apprends');
  const line = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const l = g.content.classSpells[g.player.cls].lines.find((x: any) => x.line === 'Death Wish');
    return { fr: l.fr as string, known: g.player.spells.includes(l.ranks[0].id) as boolean };
  });
  expect(line.known).toBe(true);
  await page.keyboard.press('n');
  await page.keyboard.press('k');
  // The new line is on a later page of the book (a grid of twelve cells a page).
  const book = page.locator('#wSpell');
  for (let i = 0; i < 4 && !(await book.innerText()).includes(line.fr); i++) await book.locator('[data-book="next"]').click();
  await expect(book).toContainText(line.fr);
  await expect(page.locator('#micro .mbtn[data-w="wTalent"] .mbadge')).toHaveCount(0);
  expect(errors).toEqual([]);
});

async function lockedCheck(page: Page, shotName: string): Promise<void> {
  const btn = page.locator('#micro .mbtn[data-w="wTalent"]');
  const win = page.locator('#wTalent');
  await expect(btn).toHaveClass(/locked/);
  await expect(btn.locator('.mbadge')).toHaveCount(0);
  await expect(btn).toHaveAttribute('title', 'Talents (N) : débloqués au niveau 10');
  await page.keyboard.press('n');
  await expect(win).toBeHidden();
  // aria-disabled: Playwright would wait for it to enable, so the press is forced.
  await btn.click({ force: true });
  await expect(win).toBeHidden();
  await page.evaluate(() => (window as any).__ga.toggleWin('wTalent'));
  await expect(win).toBeHidden();
  await expect(page.locator('#chatbox')).toContainText('Talents : débloqués au niveau 10.');
  await btn.hover();
  await shot(page, shotName);
}

test('below level 10 the Talents button is locked; it unlocks at the level-up; the character sheet names the spec and the split', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'Mage', 9);
  await lockedCheck(page, '68-talents-locked');
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.level = 10;
    g.touch('hud');
  });
  const btn = page.locator('#micro .mbtn[data-w="wTalent"]');
  await expect(btn).not.toHaveClass(/locked/);
  await expect(btn.locator('.mbadge')).toHaveText('1');
  await page.keyboard.press('n');
  await expect(page.locator('#wTalent')).toBeVisible();
  await page.keyboard.press('n');
  // The sheet's role line: the role, then the spec and the points in each tree (« DPS · Givre 0 / 0 / 0 »).
  await page.keyboard.press('c');
  await expect(page.locator('#wChar .csrole')).toHaveText(/DPS · \S+ \d+ \/ \d+ \/ \d+/);
  await shot(page, '69-talents-sheet');
  expect(errors).toEqual([]);
});

test('the locked Talents button at 1512 wide', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'Mage', 9, 1512);
  await lockedCheck(page, '68-talents-locked-wide');
  expect(errors).toEqual([]);
});

test('the class trainer: « Oublier tes talents » gives the points back for its price, the window and the button follow', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await page.keyboard.press('n');
  await buy(page, 'Improved Heroic Strike', 3);
  await buy(page, 'Deflection', 2);
  await page.locator('#wTalent [data-tact="learn"]').click();
  await expect(points(page)).toContainText('Points à dépenser : 16');
  await page.keyboard.press('n');
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.gold = 100000;
    g.dispatch({ type: 'setInnShop', on: true });
    g.player.hearthCd = 0;
    g.dispatch({ type: 'hearth' });
  });
  const town = page.locator('#wTown');
  await expect(town).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await town.locator('.ftabs .ftab[data-tab="trainer"]').click();
  const body = town.locator('.qscroll.tbody');
  await expect(body).toContainText('Oublier tes talents');
  await expect(body).toContainText('5 points');
  const reset = body.locator('[data-act="resetTalents"]');
  await expect(reset).toBeEnabled();
  const gold0 = await page.evaluate(() => (window as any).__ga.game.player.gold as number);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/70-talents-trainer.png` });
  await reset.click();
  await expect(page.locator('#chat')).toContainText('Tu oublies tes talents');
  expect(await spentOf(page)).toBe(0);
  const gold1 = await page.evaluate(() => (window as any).__ga.game.player.gold as number);
  expect(gold0 - gold1).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).__ga.game.player.respecs as number)).toBe(1);
  await expect(page.locator('#micro .mbtn[data-w="wTalent"] .mbadge')).toHaveText('21');
  expect(errors).toEqual([]);
});

for (const [w, tag] of [[1280, '16-9'], [1680, '21-9']] as const) {
  test(`the window at ${w} px (${tag}): the frame, its tree and its tabs stay on the screen`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await enter(page, 'Druide', 40, w);
    await page.keyboard.press('n');
    await expect(page.locator('#wTalent')).toBeVisible();
    const box = await page.evaluate(() => {
      const s = document.getElementById('screen')!.getBoundingClientRect();
      const b = document.querySelector('#wTalent .ufr')!.getBoundingClientRect();
      const t = document.querySelector('#wTalent .ftabs')!.getBoundingClientRect();
      return { left: b.left - s.left, right: s.right - b.right, top: b.top - s.top, below: s.bottom - t.bottom };
    });
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    // The tabs end above the action bar.
    expect(box.below).toBeGreaterThanOrEqual(60);
    await shot(page, `71-talents-${tag}`);
    expect(errors).toEqual([]);
  });
}

for (const [w, tag] of [[1280, '16-9'], [1680, '21-9']] as const) {
  test(`the tooltips at ${w} px (${tag}): the long texts wrap inside the tooltip and the tooltip stays on the screen, at the bottom row and the right column`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await enter(page, 'Guerrier', 60, w);
    await page.keyboard.press('n');
    await expect(page.locator('#wTalent')).toBeVisible();
    const tip = page.locator('#tip');
    // The bottom row (Mortal Strike, an active talent: cost, cooldown and effects), the right column (Impale), a long modifier (Impale lists spells) and a proc.
    for (const name of ['Mortal Strike', 'Impale', 'Sweeping Strikes', 'Sword Specialization', 'Deep Wounds']) {
      await node(page, name).hover();
      await expect(tip).toBeVisible();
      const fit = await page.evaluate(() => {
        const s = document.getElementById('screen')!.getBoundingClientRect();
        const t = document.getElementById('tip')!;
        const b = t.getBoundingClientRect();
        return { in: b.left >= s.left && b.right <= s.right && b.top >= s.top && b.bottom <= s.bottom, wraps: t.scrollWidth <= t.clientWidth + 1 };
      });
      expect(fit, `${name} at ${w}`).toEqual({ in: true, wraps: true });
    }
    await node(page, 'Mortal Strike').hover();
    await expect(tip).toContainText('Enseigne Frappe mortelle');
    await expect(tip).toContainText('30 rage');
    await expect(tip).toContainText('Recharge : 6 s');
    await expect(tip).not.toContainText(/Amélioration|Affaiblissement|vous|votre/);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/72-talents-tooltip-${tag}.png` });
    await node(page, 'Impale').hover();
    await page.screenshot({ path: `${SHOTS}/73-talents-tooltip-long-${tag}.png` });
    expect(errors).toEqual([]);
  });
}

test('the totems tab: Mana Tide Totem is a reserve under the water element, planted by itself and not a choice', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'Chaman', 50);
  // (The shaman holds the talent: a point laid on the hero is all the tab reads.)
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const t = Object.values(g.content.talents).find((x: any) => x.name === 'Mana Tide Totem') as any;
    g.player.talents = { ...g.player.talents, [t.id]: 1 };
  });
  await page.keyboard.press('k');
  const book = page.locator('#wSpell');
  await expect(book).toBeVisible();
  await book.locator('.ftab', { hasText: 'Totems' }).click();
  // One page per element: find the water one.
  for (let i = 0; i < 4 && !(await book.innerText()).includes('Totem de Marée de mana'); i++) await book.locator('[data-book="next"]').click();
  const row = book.locator('.bcell.reserve', { hasText: 'Totem de Marée de mana' });
  await expect(row).toBeVisible();
  await expect(row.locator('.bsub')).toContainText('Posé tout seul sous 20 % de mana');
  await expect(row.locator('[data-book="totem"]')).toHaveCount(0);
  await expect(row).not.toHaveAttribute('data-book', /.*/);
  // The cells of the element's own totems are still a click to choose.
  await expect(book.locator('[data-book="totem"][data-el="water"]').first()).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/74-totems-reserve.png` });
  expect(errors).toEqual([]);
});
