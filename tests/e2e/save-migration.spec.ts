import { test, expect } from '@playwright/test';
import { pickDropdown } from './dropdown.ts';
import { watchErrors, boot, hearthTo, inZone, closeOpen, SHOTS, setSpeed, onStage } from './playthrough/fixture.ts';

test('migrates a prototype v2 save', async ({ page }) => {
  const errors = watchErrors(page);
  // The prototype's level-21 druid starts over their zone's band: automatic travel (on by default) would send them away at once, and this test is about the migrated save.
  // Turned off the moment the debug hook is set, before the first frame: set after boot, a trip could already have started (the Town then never opens).
  await page.addInitScript(() => {
    let hook: any;
    Object.defineProperty(window, '__ga', {
      configurable: true,
      get: () => hook,
      set: (v) => { if (v?.game) v.game.settings.autoTravel = false; hook = v; },
    });
  });
  await boot(page, {
    'groupe-aleatoire-v2': {
        lvl: 21,
        xp: 0.5,
        gold: 50000,
        rep: 80,
        runs: 4,
        autoEq: true,
        compName: 'Racinelle',
        desUntil: 0,
        guild: { name: 'Les Tests', members: [{ n: 'Racinelle', cls: 'Druide', col: '#4fc3a1', r: 'heal', lv: 21, loy: 70, on: true, nx: 1000 }] },
        eq: {
          weapon: { n: 'Bâton des Ronces', q: 'blue', k: 'staff', sk: 'weapon', slot: 'Deux mains|Bâton', use: ['Druide'], st: ['44 - 70 Dégâts|Vitesse 3,20', '(17,8 dégâts par seconde)', '+5 Esprit'], lv: 17, pr: 4000 },
        },
        bag: [{ n: 'Lanière usée', q: 'gray', k: 'ring', pr: 300, use: [], slot: '|', st: [], lv: 0 }],
    },
  });
  // An existing save never sees the creation screen: the prototype's druid gets the default hero (a night elf).
  await inZone(page);
  await expect(page.locator('#create')).toHaveCount(0);
  await expect(page.locator('#uname')).toHaveText('Aventurier');
  await expect(page.locator('#ulvl')).toHaveText('21');
  await page.keyboard.press('o');
  await expect(page.locator('#wGuild')).toContainText('Racinelle');
  await expect(page.locator('#gname')).toHaveValue('Les Tests');
  await closeOpen(page);
  await page.keyboard.press('c');
  await expect(page.locator('#wChar .clevel')).toHaveText('Druide elfe de la nuit de niveau 21');
  await page.locator('#wChar [data-slot="weapon"] img[data-tip]').hover();
  await expect(page.locator('#tip')).toContainText('44 - 70 Dégâts');
  await expect(page.locator('#tip')).toContainText('+5 Esprit');
  // No Dungeon Set at 21. At 60, the class's (the prototype's hero has no role, so it starts on the damage role: the world's Cadaverous set, five pieces), none of its blues yet, each with where it drops.
  const set = page.locator('#wChar .cset');
  await expect(set).toHaveCount(0);
  await closeOpen(page);
  const setLevel = (lv: number) => page.evaluate((n) => ((window as any).__ga.game.player.level = n), lv);
  await setLevel(60);
  await page.keyboard.press('c');
  await expect(set).toContainText('Tenue de donjon : Atours cadavériques 0/1');
  await expect(set).toContainText('Compléments : 0/');
  await expect(set).toContainText('remplacée par');
  await expect(set.locator('.csp.own')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/60-char-set-complements.png` });
  await closeOpen(page);
  await setLevel(21);
  // The random dungeon offers « Préférer ma liste de souhaits »; the list is empty, so the finder stars no dungeon.
  await page.keyboard.press('i');
  await expect(page.locator('#wLfg [data-opt="wishFirst"]')).toContainText('Préférer ma liste de souhaits');
  await expect(page.locator('#wLfg')).toContainText('Ta liste de souhaits est vide');
  await pickDropdown(page, '#ftype', 'specific');
  const rows = page.locator('#wLfg .dr[data-i]');
  await expect(rows).toHaveCount(await page.evaluate(() => (window as any).__ga.game.content.dungeons.length as number));
  const stars = page.locator('#wLfg .dr[data-i] > span[style*="width:12px"] img');
  await expect(stars).toHaveCount(0);
  // A piece of the set wished: the dungeons that drop it get their star.
  const wished = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const s = Object.values(g.content.sets as Record<string, { name: string; pieces: Array<{ item: string; from: Array<{ dungeon: string }> }> }>).find((x) => x.name === 'Atours cadavériques')!;
    const pc = s.pieces.find((p) => p.from.length)!;
    g.dispatch({ type: 'wish', item: pc.item });
    return [...new Set(pc.from.map((f) => f.dungeon))];
  });
  await pickDropdown(page, '#ftype', 'random');
  await pickDropdown(page, '#ftype', 'specific');
  await expect(stars).toHaveCount(wished.length);
  // The raid tab: the world's seven raids, each a card, « Lancer le raid » greyed with its reason (level 60).
  await page.locator('#wLfg .cat[data-c="raid"]').first().click();
  const cards = page.locator('#wLfg .rcard');
  await expect(cards).toHaveCount(7);
  await expect(page.locator('#wLfg .rcard[data-rcard="raid:409"]')).toContainText('Cœur du Magma');
  await expect(page.locator('#wLfg .dr.lk')).toHaveCount(0);
  const go = page.locator('#wLfg [data-raidgo]');
  await expect(go).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    await expect(go.nth(i)).toBeDisabled();
    await expect(go.nth(i)).toHaveAttribute('title', 'Il faut être niveau 60.');
  }
  await expect(page.locator('#wLfg .rcard .rwhy').first()).toHaveText('Il faut être niveau 60.');
  await page.screenshot({ path: `${SHOTS}/02-window-lfg-raid.png` });
  await page.locator('#wLfg .cat[data-c="dj"]').first().click();
  // The druid's spec is the damage role: ticking Soins too warns, and the score shown is the seat's, lower off-spec.
  await expect(page.locator('#wLfg .foff')).toHaveCount(0);
  await page.locator('#roles [data-r="heal"]').click();
  await expect(page.locator('#wLfg .foff')).toContainText(/^Hors de ta spécialisation \(.+\) : tu joueras moins bien en soigneur\.$/);
  await page.screenshot({ path: `${SHOTS}/02-window-lfg-offspec.png` });
  await page.locator('#roles [data-r="heal"]').click();
  await expect(page.locator('#wLfg .foff')).toHaveCount(0);
  await closeOpen(page);
  // The money only shows in the bag, in coins with the zeros under the gold, and follows the gold while the bag is open.
  await expect(page.locator('#gold')).toHaveCount(0);
  await page.keyboard.press('b');
  await expect(page.locator('#bagMoney .money')).toHaveAttribute('aria-label', '5 po');
  await expect(page.locator('#bagMoney img')).toHaveCount(3);
  await page.evaluate(() => ((window as any).__ga.game.player.gold = 50123));
  await expect(page.locator('#bagMoney .money')).toHaveAttribute('aria-label', '5 po 1 pa 23 pc');
  await page.screenshot({ path: `${SHOTS}/09-bag-money.png` });
  await closeOpen(page);
  // The companion walks with the hero.
  await expect(page.locator('#party')).toContainText('Racinelle');
  // The class trainer, at the Town (the hearthstone brings the group in): a druid has three specs, the current one
  // marked; « Changer » takes the ladder's first gold and says so in the chat.
  await setSpeed(page, 8);
  // No trip is under way (`zone.travel`): automatic travel was off from the first frame, so a trip that did start fails here, clearly.
  expect(await page.evaluate(() => (window as any).__ga.game.zone.travel), 'a trip is under way before the hearthstone').toBeNull();
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.gold = 100000;
    g.dispatch({ type: 'setInnShop', on: true });
  });
  // The training dummy stands in the capitals only (issue #502): the night is spent at Darnassus, the night elf's own.
  await hearthTo(page, 'Darnassus');
  const town = page.locator('#wTown');
  // The window shuts by itself after 8 s of game time without an action (1 s of real time at ×8, which a polled « toBeVisible » can miss): slow the game down the frame it opens.
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    if (!ga.game.zone.shop) return false;
    ga.setSpeed(1);
    return true;
  }, undefined, { polling: 'raf', timeout: 60_000 });
  await expect(town).toBeVisible();
  // The spells to learn first: the hero forgets the second rank of a line (the night's lesson went unpaid), the tab says so.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const line = g.content.classSpells[g.player.cls].lines.find((l: any) => l.ranks.length > 1 && l.ranks[1].level <= g.player.level && g.player.spells.includes(l.ranks[1].id));
    g.player.spells = g.player.spells.filter((id: number) => !line.ranks.slice(1).some((r: any) => r.id === id));
    g.touch('shop');
  });
  await expect(town.locator('.ftabs .ftab[data-tab="trainer"]')).toHaveAttribute('title', /à apprendre/);
  await town.locator('.ftabs .ftab[data-tab="trainer"]').click();
  await expect(town.locator('.qscroll.tbody')).toContainText('Sorts à apprendre');
  const lessonBtns = town.locator('.qscroll.tbody [data-act="train"]');
  expect(await lessonBtns.count()).toBeGreaterThan(0);
  await expect(lessonBtns.first()).toBeEnabled();
  await expect(town.locator('.qscroll.tbody [data-act="autoTrain"]')).toBeVisible();
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-trainer-lessons.png` });
  const known0 = await page.evaluate(() => (window as any).__ga.game.player.spells.length as number);
  await lessonBtns.first().click();
  await expect(page.locator('#chat')).toContainText('Tu apprends');
  expect(await page.evaluate(() => (window as any).__ga.game.player.spells.length as number)).toBe(known0 + 1);
  const respecBtns = town.locator('.qscroll.tbody [data-act="setRole"]');
  await expect(respecBtns).toHaveCount(2);
  await expect(town.locator('.qscroll.tbody')).toContainText('Ta spécialisation');
  await expect(town.locator('.qscroll.tbody')).toContainText('Favorise');
  await expect(respecBtns.first()).toBeEnabled();
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-trainer-druid.png` });
  const spec0 = await page.evaluate(() => (window as any).__ga.game.hero.role);
  await respecBtns.first().click();
  await expect(page.locator('#chat')).toContainText('Te voilà');
  expect(await page.evaluate(() => (window as any).__ga.game.hero.role)).not.toBe(spec0);
  // Changing role is free: no reset counted, the other rows still say « Gratuit »; the talents' reset has none to forget (no trees in the world yet).
  expect(await page.evaluate(() => (window as any).__ga.game.player.respecs)).toBe(0);
  await expect(town.locator('.qscroll.tbody .srow:has([data-act="setRole"]) .sprice').first()).toContainText('Gratuit');
  await expect(town.locator('.qscroll.tbody [data-act="resetTalents"]')).toBeDisabled();
  await page.screenshot({ path: `${SHOTS}/10-trainer-respec.png` });
  // The training dummy (the ninth tab): « Combattre » plays the hero's fight against it on the street (the blows' numbers float, the DPS meter shows,
  // the window's countdown waits), « Arrêter » ends it, « Réinitialiser » puts the try away in the earlier ones.
  await town.locator('.ftabs .ftab[data-tab="dummy"]').click();
  await expect(town.locator('.qscroll.tbody')).toContainText('Niveau du mannequin');
  await expect(town.locator('.ftabs')).toHaveCount(2);
  // (All the tabs sit under the frame, on two rows past seven: #521.)
  const tabsFit = await page.evaluate(() => {
    const w = document.querySelector('#wTown')!.getBoundingClientRect();
    const tabs = [...document.querySelectorAll('#wTown .ftabs .ftab')].map((t) => t.getBoundingClientRect());
    return tabs.length > 7 && tabs.every((t) => t.width > 0 && t.left >= w.left - 1 && t.right <= w.right + 1);
  });
  expect(tabsFit).toBe(true);
  await setSpeed(page, 4);
  await town.locator('[data-act="dummyStart"]').click();
  await expect(town.locator('[data-act="dummyStop"]')).toBeVisible();
  await expect(page.locator('#meter')).toBeVisible();
  await expect(town.locator('.scount')).toHaveText('Entraînement en cours');
  await expect(town.locator('#dmLive .dmtab .dmr:not(.dmh)').first()).toBeVisible({ timeout: 20_000 });
  await onStage(page);
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/10-town-dummy.png` });
  expect(await page.evaluate(() => (window as any).__ga.game.dummy.fight !== null)).toBe(true);
  await town.locator('[data-act="dummyStop"]').click();
  await expect(town.locator('[data-act="dummyStart"]')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__ga.game.dummy.fight)).toBeNull();
  await town.locator('[data-act="dummyReset"]').click();
  await expect(town.locator('#dmLive .dmt')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__ga.game.player.dummyTries.length)).toBe(1);
  await setSpeed(page, 1);
  await page.screenshot({ path: `${SHOTS}/10-town-dummy-reset.png` });
  // The old key is kept for the prototype.
  expect(await page.evaluate(() => localStorage.getItem('groupe-aleatoire-v2'))).not.toBeNull();
  expect(errors).toEqual([]);
});
