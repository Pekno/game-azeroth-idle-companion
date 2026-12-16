import { expect } from '@playwright/test';
import { savedHero, setSpeed, closeOpen, enterWorld, inZone, SHOTS, skipLogin, type Ctx } from '../fixture.ts';

export async function reloadAndMenu(ctx: Ctx): Promise<void> {
  const { page } = ctx;
  // Some of what the other stories hand their heroes by a save, done here on the hero just made, to read it back after the reload:
  // the innkeeper's window every night (the command the Aventure window sends), the repairs left to the player, a few rares
  // of Durotar killed (the world map's collection).
  const rares = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.dispatch({ type: 'setInnShop', on: true });
    g.player.autoRepair = false;
    const all = g.content.zones.find((x: { id: string }) => x.id === 'zone:14').mobs.filter((m: { rank: string }) => m.rank === 'rare' || m.rank === 'rareElite');
    for (const m of all) g.player.rares[m.id] = 1;
    g.touch('save');
    return all.length as number;
  });
  expect(rares).toBeGreaterThan(0);
  // The game saved in the v5 roster, with the hero and their side.
  await expect.poll(async () => (await savedHero(page))?.autoRepair).toBe(false);
  const saved = await savedHero(page);
  expect(saved).toMatchObject({ name: 'Zéphyrin', race: 'troll', gender: 'f', cls: 'Mage', zone: 'zone:14', autoRepair: false, settings: { innShop: true, autoTravel: false, rollPolicy: 'manual' }, guild: { founded: false, places: 1, members: [] } });
  // The rares killed came along.
  expect(Object.keys(saved.rares).length).toBe(rares);

  // Between two steps of the road, the game paused and the hero hurt: a reload goes on from there (sim/resume.ts).
  // The posture's picks, last (they change the hero's fights): « Aucune » drops the armor at once; picking it again is cast
  // when the group next walks (an instant spell: no cast bar, the cast phase is 0 ms; a warlock's demon has a 10 s bar,
  // tests/unit/posture.test.ts); « Par défaut » goes back to the spec's own choice.
  await page.keyboard.press('k');
  const lastBook = page.locator('#wSpell');
  await expect(lastBook).toBeVisible();
  await lastBook.locator('.ftab', { hasText: 'Général' }).click();
  const armorCell = lastBook.locator('.bcell.posture[data-spell="Frost Armor"]');
  for (let i = 0; i < 3 && !(await armorCell.isVisible()); i++) await lastBook.locator('[data-book="next"]').click();
  await lastBook.locator('[data-book="posture"][data-val="none"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.posture)).toBeNull();
  expect(await page.evaluate(() => (window as any).__ga.game.player.posture)).toBe('none');
  await armorCell.click();
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.posture), { timeout: 60_000 }).toBe('Frost Armor');
  await setSpeed(page, 0);
  await expect(armorCell.locator('.bsub')).toHaveText('Active', { timeout: 10_000 });
  await lastBook.locator('[data-book="posture"][data-val=""]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.posture)).toBeNull();
  await closeOpen(page);
  await expect(lastBook).toBeHidden();
  await setSpeed(page, 8);
  await page.waitForFunction(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'wait' && z.outing >= 1 && z.outing <= z.track.length - 3 && !z.shop;
  }, undefined, { timeout: 120_000 });
  await setSpeed(page, 0);
  await page.evaluate(() => ((window as any).__ga.game.group[0].hp = 37.5));
  const roadNow = () => {
    const g = (window as any).__ga.game;
    return { track: g.zone.track.map((n: { kind: string }) => n.kind).join(), at: g.zone.outing, hp: g.group[0].hp };
  };
  const paused = await page.evaluate(roadNow);

  // Coming back skips the creation screen: the login, the select, and the hero in the world.
  // The game is frozen the moment `__ga` exists (a setter on it, before any frame): on a slow machine (a CI runner) the frames
  // between the world appearing and the test's own `setSpeed(0)` heal the hero (37.5 → 40) and walk the road on.
  await page.evaluate(() => sessionStorage.setItem('e2e-freeze-on-boot', '1'));
  await page.addInitScript(() => {
    let ga: { setSpeed(v: number): void } | undefined;
    Object.defineProperty(window, '__ga', {
      configurable: true,
      get: () => ga,
      set: (v) => {
        ga = v;
        if (sessionStorage.getItem('e2e-freeze-on-boot')) v.setSpeed(0);
      },
    });
  });
  await page.reload();
  await enterWorld(page);
  // The same road, from the step reached, and no free heal (paused as soon as the game is there: the walk to the next step is longer).
  await page.waitForFunction(() => (window as any).__ga?.game);
  await setSpeed(page, 0);
  expect(await page.evaluate(roadNow)).toEqual(paused);
  await page.evaluate(() => sessionStorage.removeItem('e2e-freeze-on-boot'));
  await setSpeed(page, 1);
  await inZone(page);
  await expect(page.locator('#create')).toHaveCount(0);
  await expect(page.locator('#uname')).toHaveText('Zéphyrin');
  await expect(page.locator('#loc')).toHaveText('Durotar');
  // The options came back with the save (the innkeeper's window every night, turned on in the Aventure window).
  expect(await page.evaluate(() => (window as any).__ga.game.settings.innShop)).toBe(true);

  // The Game Menu: Escape with nothing open opens it (the game plays on behind it), Escape or « Retour au jeu » closes it.
  await setSpeed(page, 1);
  const menu = page.locator('#gamemenu');
  const gmTime = () => page.evaluate(() => (window as any).__ga.game.time as number);
  await expect(menu).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await expect(menu).toContainText('Menu du jeu');
  await page.screenshot({ path: `${SHOTS}/16-game-menu.png` });
  const t0 = await gmTime();
  await page.waitForTimeout(600);
  expect(await gmTime()).toBeGreaterThan(t0);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.keyboard.press('Escape');
  await page.locator('#gmResume').click();
  await expect(menu).toBeHidden();
  // A window open: Escape closes it, and only the next one opens the menu.
  await page.evaluate(() => (window as any).__ga.toggleWin('wQuest'));
  await expect(page.locator('#wQuest')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.locator('#wQuest')).toBeHidden();

  // Déconnexion: back to the character select, with no login this time, the hero listed.
  await page.keyboard.press('Escape');
  await page.locator('#gmLogout').click();
  await expect(page.locator('#charselect')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('#login')).toHaveCount(0);
  const selRows = page.locator('.csrow');
  await expect(selRows).toHaveCount(1);
  await expect(selRows.first()).toContainText('Zéphyrin');
  await expect(selRows.first()).toContainText('Niveau');
  await expect(selRows.first()).toContainText('Durotar');
  expect(await savedHero(page).then((h) => h.race as string)).toBe('troll');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/16-charselect-one.png` });
  // « Retour » plays the login again, and the select follows it.
  await page.locator('#csBack').click();
  await expect(page.locator('#login')).toBeVisible();
  await skipLogin(page);
  await expect(page.locator('#charselect')).toBeVisible();

  // « Créer un personnage »: the creation screen with its « Retour »; a name already taken is refused.
  ctx.selRows = selRows;
}
