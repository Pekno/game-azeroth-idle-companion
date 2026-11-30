import { expect } from '@playwright/test';
import { SHOTS, closeOpen, onStage, setSpeed, type Ctx, need } from '../fixture.ts';

export async function hearthstoneForgeAndDeath(ctx: Ctx): Promise<void> {
  const { page, trip, steps, bag, stone, chat, shop, tab, tabPage } = need(ctx, 'trip', 'steps', 'bag', 'stone', 'chat', 'shop', 'tab', 'tabPage');
  // A longer outing: every step is on the road, a quest's pin standing for its giver and its objective.
  const shown = await trip.evaluate((t) => t.querySelectorAll('.td, .tk').length + t.querySelectorAll('.tk.q').length);
  expect(shown).toBe(steps + 5);
  await trip.screenshot({ path: `${SHOTS}/10-trip-long.png` });

  // The hearthstone in mid-outing, by a right click as in the game: home once the current fight is over, from
  // the step the group is at. Clicked during a fight (between two steps it would leave at once, unlit).
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.zone.phase), { timeout: 10_000 }).toMatch(/^(come|fight)$/);
  await page.evaluate(() => {
    const w = (window as any).__ga.game.player.equipment.weapon;
    w.dur = Math.round(w.maxDur * 0.25);
  });
  // (The Hearthstone has its hour's cooldown, Classic's: an earlier outing's cast leaves it on, which would send the group home on foot, and the right click is refused.)
  await page.evaluate(() => ((window as any).__ga.game.player.hearthCd = 0));
  await page.keyboard.press('b');
  await expect(bag.locator('.rdet')).toHaveCount(0);
  await stone.click({ button: 'right' });
  await expect(stone).toHaveClass(/\blit\b/);
  await closeOpen(page);
  // (A loot window left open at that moment holds the cast until its time runs out: more than the 20 s of a hero who had cleared it.)
  await expect(chat).toContainText(new RegExp(`Tu utilises ta pierre de foyer pour rentrer à l’auberge \\(étape \\d+/${steps + 5}\\)`), { timeout: 45_000 });
  await expect(shop).toBeVisible({ timeout: 10_000 });
  // No repair by itself this time: the blacksmith's tab lists the worn staff, its durability and price, and « Réparer tout ».
  await expect(tab('forge')).toHaveAttribute('title', /^\d+ objets? usés? · \d+ p[co]/);
  await tab('forge').click();
  const staff = tabPage.locator('.frow[data-slot="weapon"]');
  await expect(staff).toContainText('Bent Staff');
  await expect(staff).toContainText(/Durabilité \d+ \/ \d+/);
  await expect(tabPage.locator('[data-act="repair"]')).toBeEnabled();
  await page.mouse.move(5, 5);
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/10-forge.png` });
  await tabPage.locator('[data-act="repair"]').click();
  await expect(chat).toContainText(/Le forgeron répare ton équipement( : |\.)/);
  await expect(tabPage.locator('.frow[data-slot="weapon"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__ga.game.player.equipment.weapon.dur ?? 1)).toBe(1);
  // The × leaves (no « Repartir » on the client's frame).
  await shop.locator('.qx[data-act="closeShop"]').click();
  await expect(shop).toBeHidden();
  await expect(trip.locator('.tn')).toHaveText(`0/${steps + 5}`, { timeout: 10_000 });

  // A death deep in the outing: the ghost runs the whole road back from the inn, at the walk's pace, and it is a long way.
  // The run is the inn's walk out (CONFIG.zone.inn.walkMs, 2500) plus the road walked out this outing (`walked`: six
  // walks to a step of CONFIG.zone.pace.waitMs, 5714 each), a human on foot with no mount.
  const RUN = 2500 + 6 * 5714;
  await setSpeed(page, 8);
  await page.evaluate((walked) => {
    const g = (window as any).__ga.game;
    Object.assign(g.zone, { phase: 'dead', t: 0, outing: 6, walked });
    for (const m of g.group) m.hp = 0;
  }, 6 * 5714);
  await expect(trip).toHaveClass(/\bdead\b/);
  // About 30 % of the run: the ghost walks, no body in view yet.
  await page.waitForFunction((run) => (window as any).__ga.game.zone.t >= run * 0.3, RUN, { timeout: 15_000 });
  await expect(trip).toHaveClass(/\bdead\b/);
  await expect(page.locator('#trip .tct')).toHaveText(/^· \d:\d\d$/);
  await page.screenshot({ path: `${SHOTS}/01-ghost.png` });
  // About 90 %: the bodies scroll in under the ghost.
  await page.waitForFunction((run) => (window as any).__ga.game.zone.t >= run * 0.85, RUN, { timeout: 15_000 });
  await page.screenshot({ path: `${SHOTS}/01b-ghost-arrives.png` });
  // The run lasts until the whole road is walked: the class holds while the clock is short of it.
  expect(await page.evaluate(() => (window as any).__ga.game.zone.phase)).toBe('dead');
  await expect(trip).not.toHaveClass(/\bdead\b/, { timeout: 15_000 });
  await setSpeed(page, 1);

  // Worn-out gear: the client's durability figure in red by the micro menu (its tooltip says where to go), the broken
  // robe red on the paper doll.
  const dura = page.locator('#dura');
  await expect(dura).toBeHidden();
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.equipment.chest.dur = 0;
    g.player.equipment.weapon.dur = Math.round(g.player.equipment.weapon.maxDur * 0.1);
    g.touch('hud', 'inventory');
  });
  await expect(dura).toBeVisible();
  await expect(dura.locator('img')).toHaveAttribute('src', /^data:image\/png/);
  await dura.hover();
  await expect(page.locator('#tip')).toContainText('Ton équipement est abîmé : répare-le à la forge');
  await expect(page.locator('#tip')).toContainText("Apprentice's Robe");
  await page.screenshot({ path: `${SHOTS}/01-durability.png` });
  await page.mouse.move(5, 5);

  // Every window opens with its shortcut, on the client's frame (the loot history in the dialog's border), and closes
  // with Escape.
  const wins: Array<[string, string, string]> = [
    ['c', '#wChar', 'cframed'], ['b', '#wBag', ''], ['l', '#wQuest', 'qframed'], ['o', '#wGuild', 'gframed'],
    ['i', '#wLfg', 'lframed'], ['y', '#wAch', ''], ['m', '#wMap', 'mframed'], ['a', '#wAdv', ''],
    ['k', '#wSpell', 'sframed'],
  ];
  for (const [key, id, framed] of wins) {
    await page.keyboard.press(key);
    await expect(page.locator(id)).toBeVisible();
    if (framed) {
      await expect(page.locator(id)).toHaveClass(/\bfwin\b/);
      await expect(page.locator(id)).toHaveClass(new RegExp(`\\b${framed}\\b`));
    }
    // The role line at the model's foot: the spec's role, its tree and the points in each tree.
    if (id === '#wChar') await expect(page.locator(id)).toContainText(/DPS · \S+ \d+ \/ \d+ \/ \d+/);
    await page.screenshot({ path: `${SHOTS}/02-window-${id.slice(2).toLowerCase()}.png` });
    await closeOpen(page);
    await expect(page.locator(id)).toBeHidden();
  }
  ctx.dura = dura;
}
