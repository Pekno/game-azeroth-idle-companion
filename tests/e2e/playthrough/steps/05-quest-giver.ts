import { expect } from '@playwright/test';
import { SHOTS, destroyByDrop, type Ctx, need } from '../fixture.ts';

export async function questGiver(ctx: Ctx): Promise<void> {
  const { page, chat } = need(ctx, 'chat');
  // A quest giver walks up, and their frame opens (sim zone.ts, the `offer` event): the quest in its own words (Classic's),
  // what it asks, its rewards, « Accepter » (« Refuser » greyed); the game holds while the pointer is over it. The next
  // step is its objective, shown in the tracker: a real quest of the world (Durotar's Sarkoth: one Sarkoth's Mangled Claw, dropped
  // by Sarkoth alone), put on the track in place of the one rolled; the reward frame comes after the kill.
  const quest = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    const i = z.track.findIndex((n: { kind: string }) => n.kind === 'quest');
    const zd = g.zoneDef();
    const def = zd.quests.find((q: { name: string; goals?: Array<{ kind: string; count: number }> }) => q.name === 'Sarkoth' && q.goals?.[0]?.kind === 'loot');
    const goal = def.goals[0];
    // The plan the sim makes from a def (zone.ts planQuest), by hand: the dump's goals, the names the lines show.
    const plan = {
      name: def.name, quest: Number(def.id.slice(6)), reward: def.reward ?? {}, level: def.level, def, goals: def.goals,
      names: [g.content.items[goal.item].name], ender: def.ender ?? def.giver, xp: def.xp, money: def.money, rep: def.rep,
    };
    // (Sarkoth is a skull for a level-1 hero: the quest would be put off, « il faudrait un groupe » (zone.ts skullBlock). From the
    // second level he is fair, so the hero is raised to the third, which the night's step below sets them back to anyway.)
    if (g.player.level < 3) { g.player.level = 3; g.player.xp = 0; g.touch('hud', 'party', 'inventory', 'shop'); }
    z.track[i].plan = plan;
    z.track[i + 1].plan = plan;
    Object.assign(z, { outing: i, phase: 'wait', t: 0, fight: null, task: null, event: null });
    // A run of the quest's turn-in text with nothing for the hero to fill in ($N, $C…), to find on the reward frame.
    const raw: string = def.text?.reward ?? '';
    const words = raw.split(/\$[A-Za-z][^;$]*;?|[<>\n]/).map((s) => s.trim()).sort((a, b) => b.length - a.length)[0] ?? '';
    return { name: plan.name as string, giver: (def.giver ?? 'Donneur de quête') as string, thanks: words.slice(0, 30), item: g.content.items[goal.item].name as string };
  });
  const giver = quest.name;
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'event' && z.event.kind === 'quest' && z.t > z.event.dur * 0.6;
  }), { timeout: 10_000, intervals: [20] }).toBe(true);
  await page.screenshot({ path: `${SHOTS}/01-quest-giver.png` });
  // Its time stretched for the checks, as the loot window's above (the hold is checked on its own).
  const frameOpen = (kind: string) =>
    expect.poll(() => page.evaluate((k) => {
      const z = (window as any).__ga.game.zone;
      if (z.phase !== 'event' || z.event?.kind !== k) return false;
      z.event.dur = 600_000;
      return true;
    }, kind), { timeout: 60_000, intervals: [20] }).toBe(true);
  await frameOpen('offer');
  const gv = page.locator('#wGiver');
  await expect(gv).toBeVisible();
  await expect(gv).toHaveClass(/\bgvframed\b/);
  // The giver's name on the title, the quest on the parchment.
  await expect(gv.locator('.ftitle')).toHaveText(quest.giver);
  await expect(gv.locator('.gvtext .qt')).toHaveText(giver);
  await expect(gv).toContainText('Objectifs de la quête');
  await expect(gv).toContainText(`Rapporter 1 × ${quest.item}.`);
  // The objective's line, counted from the bag, with where the item drops (« — sur Sarkoth »); no full-bag warning yet.
  await expect(gv.locator('.qline')).toContainText(`◆ ${quest.item} : 0/1`);
  await expect(gv.locator('.qline .qwhere')).toContainText('— sur ');
  await expect(gv.locator('.qwarn')).toHaveCount(0);
  await expect(gv).toContainText('Récompenses');
  await expect(gv.getByRole('button', { name: 'Refuser' })).toHaveAttribute('aria-disabled', 'true');
  await expect(gv.getByRole('button', { name: 'Refuser' })).toHaveClass(/\boff\b/);
  await expect(gv.locator('#gvbar')).toBeAttached();
  // The bar sits in the middle well, on the wells' row like « Accepter » (centred on its own well), not below it.
  const barBox = (await gv.locator('.gvbar').boundingBox())!;
  const okBox = (await gv.getByRole('button', { name: 'Accepter', exact: true }).boundingBox())!;
  expect(Math.abs(barBox.y + barBox.height / 2 - (okBox.y + okBox.height / 2))).toBeLessThanOrEqual(2);
  // The pointer over the frame: the player reads, the game holds (« lecture » on the speed line).
  await gv.hover();
  await expect(page.locator('#reading')).toBeVisible();
  const heldAt = await page.evaluate(() => (window as any).__ga.game.time as number);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__ga.game.time as number)).toBe(heldAt);
  await page.screenshot({ path: `${SHOTS}/07-quest-offer.png` });
  // A full bag: the frame says so, « Accepter » is greyed and a « Sac » button opens the bag, where an item dropped on the world and the
  // client's « Détruire [objet] ? » make room (the destroyItem command): « Accepter » lights up again, live.
  // (The free slots, as the client writes them on the backpack's button: « (4) ».)
  const room = /^\((\d+)\)$/.exec((await page.locator('#bagbar .bagpack .bfree').textContent())!)!;
  const held = await page.evaluate((free) => {
    const g = (window as any).__ga.game;
    for (let i = 0; i < free; i++) g.player.bag.push({ name: `Anneau du futur ${i}`, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 30, req: 30, price: 1, stats: [{ stat: 'Force', v: 5 }] });
    g.touch('inventory', 'tracker');
    return g.player.bag.length as number;
  }, Number(room[1]));
  const accept = gv.getByRole('button', { name: 'Accepter', exact: true });
  await expect(gv.locator('.qwarn')).toContainText('Ton sac est plein : il faut 1 place pour cette quête. Sinon, elle attendra une autre fois.');
  await expect(accept).toHaveAttribute('aria-disabled', 'true');
  await accept.click({ force: true });
  await expect(gv).toBeVisible();
  await gv.getByRole('button', { name: 'Sac', exact: true }).click();
  await expect(page.locator('#wBag')).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/07-quest-offer-full-bag.png` });
  await destroyByDrop(page, page.locator(`#wBag .bslot[data-bi="${held - 1}"]`), '07-quest-offer-destroy.png');
  await expect(gv.locator('.qwarn')).toHaveCount(0);
  await expect(accept).not.toHaveAttribute('aria-disabled', 'true');
  expect(await page.evaluate(() => (window as any).__ga.game.player.bag.length as number)).toBe(held - 1);
  // The rings stay out of the rest of the tour.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.bag = g.player.bag.filter((it: { name: string }) => !it.name.startsWith('Anneau du futur'));
    g.touch('inventory', 'tracker');
  });
  await page.keyboard.press('b');
  await expect(page.locator('#wBag')).toBeHidden();
  await gv.getByRole('button', { name: 'Accepter', exact: true }).click();
  await page.mouse.move(4, 4);
  await expect(gv).toBeHidden();
  await expect(page.locator('#reading')).toBeHidden();
  await expect(chat).toContainText(`Nouvelle quête : « ${giver} »`);
  await expect(page.locator('#tracker')).toContainText(giver);
  ctx.quest = quest;
  ctx.giver = giver;
  ctx.frameOpen = frameOpen;
  ctx.gv = gv;
}
