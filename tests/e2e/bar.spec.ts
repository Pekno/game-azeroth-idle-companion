import { expect, test, type Page } from '@playwright/test';

/*
 * The bottom bar (ui/menubar.ts): the action bar, the micro menu's ten buttons and the bag strip under one XP bar, at both ends of the
 * screen's width (16:9 and 21:9); the Aide window; the minimap's profession buttons (ui/trade-buttons.ts). The screenshots (31-bar-*) land
 * in test-results/screens/. Any page error fails a test.
 */

import { barFits } from './bar-fits.ts';

const SHOTS = 'test-results/screens';

async function enter(page: Page, cls = 'Guerrier', level = 20): Promise<void> {
  const save = { v: 4, name: 'Testeur', race: cls === 'Druide' ? 'tauren' : 'humain', gender: 'm', cls, level, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };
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
  // Nothing moves while the bar is looked at.
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

/** The minimap and its rim (the profession buttons sit outside its box), with the zone's name above and the clock under it. */
async function miniShot(page: Page, name: string): Promise<void> {
  const m = (await page.locator('.mini').boundingBox())!;
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: m.x - 70, y: Math.max(0, m.y), width: m.width + 76, height: m.height + 10 } });
}

/** Both ends of the screen's width: 16:9 and 21:9 (the screen is 648 tall and follows the window's ratio). */
const WIDTHS = [
  { w: 1280, tag: '1280' },
  { w: 1680, tag: '1680' },
] as const;

test('the micro menu: ten buttons, each opens its window (Talents on N too), the Game Menu and Aide open', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);

  const buttons = page.locator('#micro .mbtn');
  await expect(buttons).toHaveCount(10);
  expect(await buttons.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
    'Personnage',
    'Livre de sorts',
    'Talents',
    'Hauts faits',
    'Quêtes',
    'Guilde',
    'Recherche de groupe',
    'Carte du monde',
    'Menu du jeu',
    'Aide',
  ]);

  // Each window's button opens it (its light on), and a second click closes it.
  const WINS: Array<[string, string, string]> = [
    ['wChar', 'Personnage (C)', '#wChar'],
    ['wSpell', 'Livre de sorts (K)', '#wSpell'],
    ['wAch', 'Hauts faits (Y)', '#wAch'],
    ['wQuest', 'Quêtes (L)', '#wQuest'],
    ['wGuild', 'Guilde (O)', '#wGuild'],
    ['wLfg', 'Recherche de groupe (I)', '#wLfg'],
    ['wMap', 'Carte du monde (M)', '#wMap'],
    ['wHelp', 'Aide', '#wHelp'],
  ];
  for (const [id, title, win] of WINS) {
    const b = page.locator(`#micro .mbtn[data-w="${id}"]`);
    await expect(b).toHaveAttribute('title', title);
    await b.click();
    await expect(page.locator(win)).toBeVisible();
    await expect(b).toHaveClass(/\bon\b/);
    await b.click();
    await expect(page.locator(win)).toBeHidden();
    await expect(b).not.toHaveClass(/\bon\b/);
  }

  // Talents: its button opens the window like the others (its title adds the points to spend), and N opens and closes it; the hero at level 20 has 11 points to spend, shown on the button.
  const talents = page.locator('#micro .mbtn[data-w="wTalent"]');
  await expect(talents).toHaveAttribute('title', 'Talents (N) : 11 points à dépenser');
  await talents.click();
  await expect(page.locator('#wTalent')).toBeVisible();
  await expect(talents).toHaveClass(/\bon\b/);
  await talents.click();
  await expect(page.locator('#wTalent')).toBeHidden();
  await page.keyboard.press('n');
  await expect(page.locator('#wTalent')).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.locator('#wTalent')).toBeHidden();
  await expect(page.locator('#micro .mbtn[data-w="wTalent"] .mbadge')).toHaveText('11');
  for (const w of ['#wChar', '#wSpell', '#wTalent', '#wAch', '#wQuest', '#wGuild', '#wLfg', '#wMap', '#wHelp']) await expect(page.locator(w)).toBeHidden();

  // Menu du jeu opens the Game Menu, as Escape with nothing open does; Escape closes it.
  const menu = page.locator('#micro .mbtn[aria-label="Menu du jeu"]');
  await expect(menu).toHaveAttribute('title', 'Menu du jeu (Échap)');
  await menu.click();
  await expect(page.locator('#gamemenu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#gamemenu')).toBeHidden();

  // Aide: the how-to in thirteen sections (the last, « Conseils », is tips.spec.ts's) on the client's quest log frame, the bar as it is, closed by Escape and by its ×; no key opens it.
  await page.keyboard.press('h');
  await expect(page.locator('#wHelp')).toBeHidden();
  await page.locator('#micro .mbtn[data-w="wHelp"]').click();
  const help = page.locator('#wHelp');
  await expect(help).toBeVisible();
  await expect(help).toHaveClass(/\bfwin\b/);
  await expect(help.locator('.ftitle')).toHaveText('Aide');
  await expect(help.locator('.qcount')).toHaveText('Rubrique 1/13');
  await expect(help.locator('.hr')).toHaveCount(13);
  await expect(help.locator('.hdet .qt')).toHaveText('Débuter');
  await expect(help.locator('.hdet')).toContainText('La barre d’action');
  await expect(help.locator('.hdet')).toContainText('Talents (N)');
  await expect(help).not.toContainText('En bas à droite');
  // « Précédente » is greyed on the first section; a row picks its section, « Suivante » steps on, and the window reopens on the pick.
  await expect(help.locator('[data-hstep="-1"]')).toHaveCount(0);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/31-aide.png` });
  await help.locator('.hr').nth(6).click();
  await expect(help.locator('.hdet .qt')).toHaveText('Groupes et donjons');
  await expect(help.locator('.qcount')).toHaveText('Rubrique 7/13');
  await expect(help.locator('.hr.on')).toHaveCount(1);
  await help.locator('[data-hstep="1"]').click();
  await expect(help.locator('.hdet .qt')).toHaveText('La guilde');
  await expect(help.locator('.hdet')).toContainText('Exemple :');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/31-aide-guilde.png` });
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await page.locator('#micro .mbtn[data-w="wHelp"]').click();
  await expect(help.locator('.hdet .qt')).toHaveText('La guilde');
  await help.locator('[data-close="wHelp"]').first().click();
  await expect(help).toBeHidden();

  // The key buttons still open their windows by key, and the bar stays whole.
  await page.keyboard.press('c');
  await expect(page.locator('#wChar')).toBeVisible();
  await expect(page.locator('#micro .mbtn[data-w="wChar"]')).toHaveClass(/\bon\b/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#wChar')).toBeHidden();
  expect(errors).toEqual([]);
});

for (const { w, tag } of WIDTHS) {
  test(`the bar at ${w} px: three pieces under one XP bar, the bag strip empty, then with bags, a click opening the bag window (${tag})`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: w, height: 720 });
    await enter(page);
    await barFits(page);

    // The empty strip: the backpack and four empty bag slots (the client's empty bags), each with a tooltip on where to find a bag.
    const cells = page.locator('#bagbar .bsl');
    await expect(cells).toHaveCount(4);
    await expect(page.locator('#bagbar .bsl.empty')).toHaveCount(4);
    await expect(page.locator('#bagbar .bagpack')).toHaveCount(1);
    await expect(page.locator('#bagbar .bagpack img')).toHaveAttribute('src', /^data:image\/png/);
    await cells.nth(2).hover();
    await expect(page.locator('#tip')).toContainText('Emplacement de sac');
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/31-bar-empty-${tag}.png` });

    // A click on a slot or on the backpack toggles the bag window (B does too), which sits above the bar.
    const bag = page.locator('#wBag');
    await cells.nth(1).click();
    await expect(bag).toBeVisible();
    await expect(page.locator('#bagbar .bagpack')).toHaveClass(/\bon\b/);
    const [wb, bar] = await Promise.all([bag.boundingBox(), page.locator('#xpbar').boundingBox()]);
    expect(wb!.y + wb!.height).toBeLessThanOrEqual(bar!.y + 1);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/31-bar-bag-open-${tag}.png` });
    await page.locator('#bagbar .bagpack').click();
    await expect(bag).toBeHidden();
    await cells.nth(0).click();
    await expect(bag).toBeVisible();
    await page.keyboard.press('b');
    await expect(bag).toBeHidden();

    // One bag worn: its icon over the first well, its tooltip the item's; the other three stay empty.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      const bags = Object.values(g.content.items as Record<string, any>).filter((i) => i.kind === 'bag');
      g.player.bags[0] = structuredClone(bags.find((b) => b.slots === 10) ?? bags[0]);
      g.touch('inventory', 'hud');
    });
    await expect(page.locator('#bagbar .bsl[data-bag="0"]')).toHaveCount(1);
    await expect(page.locator('#bagbar .bsl[data-bag="0"] img.bic')).toHaveAttribute('src', /^data:image\/png/);
    await expect(page.locator('#bagbar .bsl.empty')).toHaveCount(3);
    const name = await page.evaluate(() => (window as any).__ga.game.player.bags[0].name as string);
    await page.locator('#bagbar .bsl[data-bag="0"]').hover();
    await expect(page.locator('#tip')).toContainText(name);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/31-bar-1bag-${tag}.png` });

    // Four worn: the strip shows the four, and the bag window above it a frame each with no bag bar of its own.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      const bags = Object.values(g.content.items as Record<string, any>).filter((i) => i.kind === 'bag');
      [18, 14, 12].forEach((n, i) => (g.player.bags[i + 1] = structuredClone(bags.find((b) => b.slots === n) ?? bags[0])));
      g.touch('inventory', 'hud');
    });
    await expect(page.locator('#bagbar .bsl[data-bag]')).toHaveCount(4);
    await expect(page.locator('#bagbar .bsl.empty')).toHaveCount(0);
    await page.keyboard.press('b');
    await expect(bag.locator('.bframe')).toHaveCount(5);
    await expect(bag.locator('.bstrip, .bsl')).toHaveCount(0);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/31-bar-4bags-${tag}.png` });
    await page.keyboard.press('b');
    await barFits(page);
    expect(errors).toEqual([]);
  });
}

test('the minimap’s profession buttons: none, then one per craft, each opening the Fabrication window on its craft', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  const btns = page.locator('#tbtns .tbtn');
  await expect(btns).toHaveCount(0);
  await miniShot(page, '31-minimap-0');

  // A gatherer has no Fabrication page: no button (Herboristerie, Dépeçage).
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.professions.herbalism = { skill: 20, max: 75 };
    g.player.professions.skinning = { skill: 10, max: 75 };
    g.touch('hud', 'save');
  });
  await expect(btns).toHaveCount(0);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    delete g.player.professions.herbalism;
    delete g.player.professions.skinning;
    g.player.crafts.tailoring = { skill: 31, max: 75, spec: null };
    g.touch('hud', 'save');
  });
  await expect(btns).toHaveCount(1);
  await expect(btns.first()).toHaveAttribute('data-stip', 'Couture : compétence 31 sur 75 (T)');
  await miniShot(page, '31-minimap-1');

  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.crafts.alchemy = { skill: 12, max: 75, spec: null };
    g.touch('hud', 'save');
  });
  await expect(btns).toHaveCount(2);
  await expect(btns.nth(1)).toHaveAttribute('data-stip', 'Alchimie : compétence 12 sur 75 (T)');
  // On the rim, clear of the zone's name, the clock, the sun and the queue's eye.
  const [mini, a, b, loc, clock, tod] = await Promise.all(['.mini', '#tbtns .tbtn:nth-child(1)', '#tbtns .tbtn:nth-child(2)', '#loc', '#clock', '#tod'].map(async (s) => (await page.locator(s).boundingBox())!));
  const apart = (p: typeof a, q: typeof a) => p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y;
  for (const [name, other] of [['name', loc], ['clock', clock], ['sun', tod]] as const) expect(apart(a, other) && apart(b, other), name).toBe(true);
  // The rings (32 of their 36-pixel boxes) touch at most: their centres are a ring's width apart.
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.width * 0.85);
  expect(a.x).toBeGreaterThanOrEqual(0);
  expect(a.x + a.width).toBeLessThanOrEqual(mini.x + mini.width);
  await btns.nth(1).hover();
  await expect(page.locator('#tip')).toContainText('Alchimie : compétence 12 sur 75');
  await page.mouse.move(5, 5);
  await miniShot(page, '31-minimap-2');

  // A click opens the window on that craft; the other button switches it; the same one closes it; T keeps working.
  const trade = page.locator('#wTrade');
  await btns.nth(1).click();
  await expect(trade).toBeVisible();
  await expect(trade.locator('.ftab.on')).toHaveText('Alchimie');
  await expect(btns.nth(1)).toHaveClass(/\bon\b/);
  await btns.first().click();
  await expect(trade).toBeVisible();
  await expect(trade.locator('.ftab.on')).toHaveText('Couture');
  await expect(btns.first()).toHaveClass(/\bon\b/);
  await expect(btns.nth(1)).not.toHaveClass(/\bon\b/);
  await btns.first().click();
  await expect(trade).toBeHidden();
  await page.keyboard.press('t');
  await expect(trade).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trade).toBeHidden();

  // Dropping a craft drops its button; Mining brings the Fonderie, its Smelting page.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    delete g.player.crafts.tailoring;
    delete g.player.crafts.alchemy;
    g.player.professions.mining = { skill: 40, max: 75 };
    g.touch('hud', 'save');
  });
  await expect(btns).toHaveCount(1);
  await expect(btns.first()).toHaveAttribute('data-stip', 'Fonderie : compétence 40 sur 75 (T)');
  await btns.first().click();
  await expect(trade.locator('.ftab.on')).toHaveText('Fonderie');
  expect(errors).toEqual([]);
});

// The spellbook on « Général » (a mage) and « Totems » (a shaman) at both ends of the screen's width: the band of tabs fits its
// frame, the cells and the foot stay inside it, no text of the foot runs under its buttons.
for (const { w, tag } of WIDTHS) {
  for (const [cls, tab] of [['Mage', 'general'], ['Chaman', 'totems']] as const) {
    test(`the spellbook, ${cls} on « ${tab} », at ${tag}`, async ({ page }) => {
      test.setTimeout(240_000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewportSize({ width: w, height: 720 });
      await enter(page, cls, 30);
      await page.keyboard.press('k');
      const book = page.locator('#wSpell');
      await expect(book).toBeVisible();
      await book.locator(`.ftab[data-tab="${tab}"]`).click();
      await expect(book.locator('.bcell').first()).toBeVisible();
      const box = (await book.boundingBox())!;
      const inside = async (sel: string): Promise<void> => {
        for (const el of await book.locator(sel).all()) {
          const b = (await el.boundingBox())!;
          expect(b.x).toBeGreaterThanOrEqual(box.x - 1);
          expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
          expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 1);
        }
      };
      await inside('.ftab');
      await inside('.bcell');
      await inside('.bfoot, .bfoot-b');
      const tabs = (await book.locator('.bhead').boundingBox())!;
      const band = (await book.locator('.ftabs').boundingBox())!;
      expect(band.x + band.width).toBeLessThanOrEqual(tabs.x + tabs.width + 1);
      const l = await book.locator('.bfoot').boundingBox();
      const r = (await book.locator('.bfoot-b').count()) ? await book.locator('.bfoot-b').boundingBox() : null;
      if (l && r) expect(l.x + l.width).toBeLessThanOrEqual(r.x + 1);
      await page.mouse.move(5, 5);
      await page.screenshot({ path: `${SHOTS}/31-spellbook-${cls}-${tag}.png` });
      expect(errors).toEqual([]);
    });
  }
}
