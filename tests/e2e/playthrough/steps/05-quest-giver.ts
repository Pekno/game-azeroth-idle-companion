import { expect } from '@playwright/test';
import { SHOTS, destroyByDrop, type Ctx, need } from '../fixture.ts';

export async function questGiver(ctx: Ctx): Promise<void> {
  const { page, chat } = need(ctx, 'chat');
  // A quest giver walks up, and their frame opens (sim zone.ts, the `offer` event): the quest in its own words (Classic's),
  // what it asks, its rewards, « Accepter » and « Refuser »; the game holds while the pointer is over it. A giver's step is a hub (sim
  // zone/log.ts): one frame for each open quest of the zone the log lacks. The zone's quests are passed by hand but three, so that the hub
  // offers three frames: Sarkoth (Durotar: one Sarkoth's Mangled Claw, dropped by Sarkoth alone), put on the track in place of the one rolled,
  // which is taken; « Vile Familiars », which is refused; « A Peon's Burden », which is taken. The reward frame comes after the kill.
  const quest = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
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
    // Every other quest of the zone is passed by hand (what « Refuser » does, `questChoice`): the hub offers just the three.
    const names = ['Les vils quasits', 'A Peon\u2019s Burden', "Un fardeau de péon"];
    const keep = new Set([Number(def.id.slice(6)), ...zd.quests.filter((q: { name: string }) => names.includes(q.name)).map((q: { id: string }) => Number(q.id.slice(6)))]);
    // (What the valley's givers gave on the way to the first monster leaves the log first, as « Abandonner » does, and what was turned in there is forgotten: the
    // hub's three start from an empty log, and its « Terminées » is step 6's to fill.)
    for (const t of [...z.log]) g.dispatch({ type: 'skipQuest', quest: t.plan.quest });
    g.player.questsDone = [];
    for (const q of zd.quests) {
      const id = Number(q.id.slice(6));
      if (keep.has(id)) delete g.player.questChoice[id];
      else g.player.questChoice[id] = 'skip';
    }
    // The road set by hand, off the outing's route: the giver and its objective next, then plain fights.
    z.track.splice(0, z.track.length, { kind: 'quest', plan }, { kind: 'objective', plan }, ...Array.from({ length: 8 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, outing: 0, phase: 'wait', t: 0, fight: null, task: null, event: null, leg: null });
    // (The hero stands at Sarkoth's giver, by hand as for the two givers after him below: from where the road left them, the nearest giver is another.)
    const spot = def.at.giver[0].at[0] as number[];
    z.at = [spot[0], spot[1]];
    // A run of the quest's turn-in text with nothing for the hero to fill in ($N, $C…), to find on the reward frame.
    const raw: string = def.text?.reward ?? '';
    const words = raw.split(/\$[A-Za-z][^;$]*;?|[<>\n]/).map((s) => s.trim()).sort((a, b) => b.length - a.length)[0] ?? '';
    return { name: plan.name as string, giver: (def.giver ?? 'Donneur de quête') as string, thanks: words.slice(0, 30), item: g.content.items[goal.item].name as string };
  });
  const giver = quest.name;
  // With the real walks (#285) a giver offers what stands within a hub's reach (60 yards) of the hero, and the zone's three givers stand 260 and 540 yards apart:
  // the story walks the hero to the next one by hand (the place the sim keeps, `zone.at`) where the hub's next frame is looked at, as a second giver step would.
  const standAtGiver = (name: string) => page.evaluate((n) => {
    const g = (window as any).__ga.game;
    const def = g.zoneDef().quests.find((q: { name: string }) => q.name.replace('’', "'") === n.replace('’', "'"));
    const s = def.at.giver[0].at[0] as number[];
    g.zone.at = [s[0], s[1]];
  }, name);
  // A hub's frames follow each other with a few game ms between them: at the story's speed one would run out before the next check, so
  // every giver's frame is held open (its time stretched) until step 6 lets them go.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    (window as any).__holdFrames = setInterval(() => {
      const z = ga.game.zone;
      if (z.phase === 'event' && (z.event?.kind === 'offer' || z.event?.kind === 'turnin')) z.event.dur = Math.max(z.event.dur, 600_000);
    }, 4);
  });
  // (The walk to the giver is the real one of #285, hundreds of yards at 7 a second: hurried at ×8 up to its last seconds, a pause to eat or drink before it
  // included, then back to ×1 for the giver's walk up.)
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase === 'event' || (z.phase === 'wait' && !!z.leg && z.t >= (z.leg.yd / 7) * 1000 - 2_000);
  }), { timeout: 60_000, intervals: [20] }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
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
  // « Refuser » is live (it sends `skipQuest`), « Accepter » too.
  await expect(gv.getByRole('button', { name: 'Refuser' })).not.toHaveAttribute('aria-disabled', 'true');
  await expect(gv.getByRole('button', { name: 'Accepter', exact: true })).not.toHaveAttribute('aria-disabled', 'true');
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
  await standAtGiver('Les vils quasits');
  await gv.getByRole('button', { name: 'Accepter', exact: true }).click();
  await page.mouse.move(4, 4);
  await expect(page.locator('#reading')).toBeHidden();
  await expect(chat).toContainText(`Nouvelle quête : « ${giver} »`);
  await expect(page.locator('#tracker')).toContainText(giver);
  // The hub's next frame: « Vile Familiars », its own title and its own giver, not the quest just taken. « Refuser »: the quest is
  // passed (never offered again by itself), the frame closes, and the giver goes on to the next one.
  await frameOpen('offer');
  await expect(gv.locator('.gvtext .qt')).toHaveText('Les vils quasits');
  await expect(gv.locator('.ftitle')).not.toHaveText(quest.giver);
  await page.mouse.move(4, 4);
  await page.screenshot({ path: `${SHOTS}/07-quest-refuse.png` });
  await standAtGiver('A Peon’s Burden');
  await gv.getByRole('button', { name: 'Refuser' }).click();
  await expect(chat).toContainText('Tu refuses la quête « Les vils quasits »');
  const refusedLog = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const def = g.zoneDef().quests.find((q: { name: string }) => q.name === 'Les vils quasits');
    return { choice: g.player.questChoice[Number(def.id.slice(6))] as string, inLog: g.zone.log.some((t: { plan: { name: string } }) => t.plan.name === 'Les vils quasits') };
  });
  expect(refusedLog).toEqual({ choice: 'skip', inLog: false });
  // The third frame, the last one: taken.
  await frameOpen('offer');
  await expect(gv.locator('.gvtext .qt')).toHaveText(/^A Peon.s Burden$/);
  await gv.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(gv).toBeHidden();
  await expect(chat).toContainText('Nouvelle quête : « A Peon');
  ctx.quest = quest;
  ctx.giver = giver;
  ctx.frameOpen = frameOpen;
  ctx.gv = gv;
}
