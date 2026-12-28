import { expect } from '@playwright/test';
import { SHOTS, setSpeed, BREAD, closeOpen, type Ctx, need } from '../fixture.ts';

export async function trackerAndQuestLog(ctx: Ctx): Promise<void> {
  const { page, quest, trip, giver, frameOpen, gv, chat } = need(ctx, 'quest', 'trip', 'giver', 'frameOpen', 'gv', 'chat');
  // The tracker: the log's two quests (the giver's hub gave them), a block each, the objective's line counted, the zone's progress for the hero's side.
  await expect(page.locator('#tracker .tkq')).toHaveCount(2);
  await expect(page.locator('#tracker')).toContainText(`${quest.item} : 0/1`);
  await expect(page.locator('#tracker')).toContainText('Un fardeau de péon');
  await expect(page.locator('#tracker')).toContainText(/Durotar · \d+\/\d+ quêtes de la Horde/);
  await expect(trip.locator('.tk.cur')).toHaveAttribute('aria-label', /^[A-ZÉ][^:]+ : /);
  // Hovered, the pin says which step it is and what it holds (the game's tooltip, no native title).
  // (The current pin bobs all the time, so Playwright would wait for it to settle: forced.)
  await trip.locator('.tk.cur').hover({ force: true });
  await expect(page.locator('#tip')).toContainText(/^Étape \d+\/\d+ · /);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/01-quest.png` });

  // A meal on the way leaves the client's food and drink marker on the road, one per meal, with its tooltip (the sim
  // frozen, so that no other meal comes meanwhile).
  await setSpeed(page, 0);
  const meals = await page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    z.track[z.outing].meals = (z.track[z.outing].meals ?? 0) + 2;
    return z.track.reduce((s: number, n: { meals?: number }) => s + (n.meals ?? 0), 0) as number;
  });
  await expect(trip.locator('.tmeal')).toHaveCount(meals);
  await expect(trip.locator('.tmeal img').first()).toHaveAttribute('src', /^data:image\/png/);
  await trip.locator('.tmeal').last().hover();
  await expect(page.locator('#tip')).toContainText('pour manger et boire');
  await expect(page.locator('#tip')).toContainText(`Cette sortie : ${meals} pauses.`);
  await trip.screenshot({ path: `${SHOTS}/01-trip-meals.png` });
  await page.mouse.move(5, 5);
  await setSpeed(page, 1);

  // The quest log, on the client's frame, lists the hero's log under its zone (the quests taken, in the order taken, each tagged), « n/20 » in the
  // corner, the quests passed by hand in their own section; the one in hand (else the first) is picked, its text on the parchment.
  await page.keyboard.press('l');
  const log = page.locator('#wQuest');
  await expect(log).toHaveClass(/\bqframed\b/);
  await expect(log.locator('.ftitle')).toHaveText('Journal de quêtes');
  await expect(log.locator('.qh').first()).toContainText('Durotar');
  await expect(log.locator('.qh').first().locator('.qtag')).toHaveText(/^\d+\/\d+ faites$/);
  await expect(log.locator('.qcount')).toHaveText('Quêtes : 2/20');
  const peon = log.locator('.qr', { hasText: 'Un fardeau de péon' });
  // (A log row's key starts with `l`: another quest of the world has the same name, Sarkoth's, and sits in « Passées ».)
  await expect(log.locator('.qr[data-qsel^="l"]')).toHaveCount(2);
  await expect(log.locator('.qr[data-qsel^="l"]', { hasText: giver })).toHaveCount(1);
  await expect(peon).toHaveCount(1);
  await expect(log.locator('.qr.on')).toContainText(giver);
  await expect(log.locator('.qdet .qt')).toHaveText(giver);
  await expect(log.locator('.qdet .qst')).toContainText(/En cours|Dans ton journal/);
  await expect(log.locator('.qdet')).toContainText('Récompenses');
  // Its reward made five of the innkeeper's food (a quest of the world may give some).
  await page.evaluate((n) => {
    const ga = (window as any).__ga;
    ga.game.zone.log.find((t: { plan: { name: string } }) => t.plan.name === n).plan.reward = { food: 5 };
    ga.game.touch('tracker');
  }, giver);
  await expect(log.locator('.qdet .qsup')).toContainText(`5 × ${BREAD}`);
  await expect(log.locator('.qdet')).toContainText('Comment ça se joue');
  // The wells: « Abandonner » live (it asks first), « Partager » greyed with its reason, « Fermer » live.
  await expect(log.locator('.qpb')).toHaveText(['Abandonner', 'Partager', 'Fermer']);
  await expect(log.locator('.qpb.off')).toHaveCount(1);
  await expect(log.locator('.qpb.off')).toHaveText('Partager');
  // The quest passed at the giver's frame is in « Passées », with the zone's other quests passed by hand.
  await expect(log.locator('.qpasshead')).toHaveText(/^Passées \(\d+\)$/);
  const passed = log.locator('.qr', { hasText: 'Les vils quasits' });
  await expect(passed).toHaveCount(1);
  await peon.click();
  await expect(log.locator('.qdet .qt')).toHaveText('Un fardeau de péon');
  await expect(log.locator('.qdet')).toContainText('Dans ton journal');
  await page.screenshot({ path: `${SHOTS}/01-quest-log.png` });

  // « Abandonner » asks first (the client's popup): « Non » keeps the quest, « Oui » sends it to « Passées ».
  const confirm = page.locator('#confirmPop');
  await log.getByRole('button', { name: 'Abandonner' }).click();
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Abandonner la quête « Un fardeau de péon');
  await page.screenshot({ path: `${SHOTS}/01-quest-log-abandon.png` });
  await confirm.getByRole('button', { name: 'Non' }).click();
  await expect(log.locator('.qcount')).toHaveText('Quêtes : 2/20');
  await log.getByRole('button', { name: 'Abandonner' }).click();
  await confirm.getByRole('button', { name: 'Oui' }).click();
  await expect(log.locator('.qcount')).toHaveText('Quêtes : 1/20');
  await expect(chat).toContainText('Tu abandonnes la quête « Un fardeau de péon');
  const passedBefore = await log.locator('.qpasshead').textContent();
  await expect(log.locator('.qr.on')).toContainText(giver);
  await expect(page.locator('#tracker .tkq')).toHaveCount(1);
  // It is under « Passées », with « Reprendre » in the first well; « Reprendre » asks the next giver to offer it again.
  const gone = log.locator('.qr', { hasText: 'Un fardeau de péon' });
  await expect(gone).toHaveCount(1);
  await gone.click();
  await expect(log.locator('.qdet .qst.passed')).toContainText('Passée : elle ne te sera plus proposée.');
  await expect(log.locator('.qpb').first()).toHaveText('Reprendre');
  await page.screenshot({ path: `${SHOTS}/01-quest-log-passed.png` });
  await log.getByRole('button', { name: 'Reprendre' }).click();
  await expect(chat).toContainText('te sera proposée au prochain donneur de quêtes');
  await expect(log.locator('.qr', { hasText: 'Un fardeau de péon' })).toHaveCount(0);
  await expect(log.locator('.qpasshead')).not.toHaveText(passedBefore!);
  // The zone's quests of earlier outings are listed too (each is done once): the done ones in « Terminées », and one
  // given up « (Échec) »; the log's count leaves them out. Put back after.
  const was = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const back = { done: [...g.player.questsDone], given: [...g.player.questsGiven] };
    // Two of the hero's quests of the zone the log doesn't hold: one done, one given up (done by quest entry, v120).
    const logged = new Set(g.zone.log.map((t: any) => t.plan.quest));
    const mine = g.zoneDef().quests.filter((q: any) => (!q.side || q.side === g.hero.race.faction) && (!q.races || q.races.includes(g.hero.race.id)) && !q.minRep && !q.exclusive && !q.breadcrumbFor);
    const free = mine.map((q: any) => Number(q.id.slice(6))).filter((e: number) => !logged.has(e) && !back.done.includes(e));
    g.player.questsDone = [...back.done, free[0]].sort((a: number, b: number) => a - b);
    g.player.questsGiven = [free[1]];
    const choice = g.player.questChoice[free[1]];
    delete g.player.questChoice[free[1]];
    g.touch('tracker');
    return { ...back, free1: free[1], choice };
  });
  await expect(log.locator('.qh').first().locator('.qtag')).toHaveText(/^1\/\d+ faites$/);
  await expect(log.locator('.qr', { hasText: '(Échec)' })).toHaveCount(1);
  // The finished ones have their own section, greyed.
  const done = log.locator('.qr.qdone');
  await expect(done).toHaveCount(1);
  await expect(log.locator('.qdonehead')).toHaveText('Terminées (1)');
  await done.click();
  await expect(log.locator('.qdet .qst')).toHaveText('Terminée : récompense reçue.');
  await page.screenshot({ path: `${SHOTS}/01-quest-log-done.png` });
  await page.evaluate((w) => {
    const g = (window as any).__ga.game;
    g.player.questsDone = w.done;
    g.player.questsGiven = w.given;
    if (w.choice) g.player.questChoice[w.free1] = w.choice;
    g.touch('tracker');
  }, was);
  await expect(log.locator('.qdonehead')).toHaveCount(0);
  await closeOpen(page);

  // The kill: Sarkoth is pulled (the objective's loot line), his claw drops into the bag, and the tracker counts it.
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => {
    const f = (window as any).__ga.game.zone.fight;
    return !!f && f.obj === 'loot';
  }), { timeout: 60_000, intervals: [10] }).toBe(true);
  await setSpeed(page, 1);
  await page.screenshot({ path: `${SHOTS}/07-quest-fight.png` });
  await setSpeed(page, 8);
  // The claw is in the bag (a quest item: the innkeeper never buys it), and the quest is met: it waits in the log, ready, for the next giver's step
  // (or the outing's end at the inn), the tracker says so.
  await expect.poll(() => page.evaluate((id) => (window as any).__ga.game.player.bag.some((it: { name: string }) => it.name === id), quest.item), { timeout: 60_000, intervals: [20] }).toBe(true);
  // (Met, and its objective step over: the group is on its way to the next step.)
  await expect.poll(() => page.evaluate((n) => {
    const z = (window as any).__ga.game.zone;
    return !!z.log.find((t: { plan: { name: string }; done?: boolean }) => t.plan.name === n)?.done && z.track.some((x: { kind: string; done?: boolean; plan?: { name: string } }) => x.kind === 'objective' && x.done && x.plan?.name === n);
  }, giver), { timeout: 60_000, intervals: [20] }).toBe(true);
  await setSpeed(page, 0);
  await expect(page.locator('#tracker')).toContainText('Objectif atteint');
  await page.screenshot({ path: `${SHOTS}/07-quest-ready.png` });
  // The next step is a giver (put on the track): its hub hands the quest in on the reward frame (the `turnin` event), then offers the quest
  // taken back (« Reprendre ») on its own frame.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.track.splice(z.outing, 0, { kind: 'quest', plan: z.log[0].plan });
    Object.assign(z, { phase: 'wait', t: 0, fight: null, event: null, task: null });
    g.touch('tracker');
  });
  await setSpeed(page, 8);
  // The reward frame: the giver's thanks in the quest's own words, the rewards, « Terminer la quête ».
  await frameOpen('turnin');
  await setSpeed(page, 1);
  await expect(gv).toBeVisible();
  await expect(gv.locator('.gvtext .qt')).toHaveText(giver);
  await expect(gv.locator('.gvtext')).toContainText(quest.thanks || 'Merci ! Voici ta récompense.');
  await expect(gv.locator('.qsup')).toContainText('5 ×');
  await expect(gv.locator('.gvto')).toContainText('Rendre à : ');
  await expect(page.locator('#tracker')).toContainText('Objectif atteint');
  // It opened under the pointer left on the quest log's row: no hold (the pointer must move over it), the game runs on.
  await expect(page.locator('#reading')).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/07-quest-reward.png` });
  // (With the real walks, #285, that giver stands 540 yards from the one just left, outside a hub's reach: the story walks the hero there by hand, as a second giver step would.)
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const def = g.zoneDef().quests.find((q: { name: string }) => q.name === 'Un fardeau de péon');
    g.zone.at = [...def.at.giver[0].at[0].slice(0, 2)];
  });
  await gv.getByRole('button', { name: 'Terminer la quête' }).click();
  await expect(chat).toContainText(`Quête terminée : ${giver}.`);
  await expect(chat).toContainText(`Récompense : 5 × [${BREAD}].`);
  // The hub goes on: the quest taken back is offered again, on its own frame (the title of the one handed in is gone), and taken.
  await frameOpen('offer');
  await expect(gv.locator('.gvtext .qt')).toHaveText('Un fardeau de péon');
  await expect(gv.getByRole('button', { name: 'Refuser' })).not.toHaveAttribute('aria-disabled', 'true');
  await gv.getByRole('button', { name: 'Accepter', exact: true }).click();
  await expect(gv).toBeHidden();
  // The frames run on their own time again.
  await page.evaluate(() => clearInterval((window as any).__holdFrames));
  // (The dump's quest pays Classic's XP for its level, no share on it: a hero who has gone past the third level with it and the first fights is
  // past the level where the innkeeper's tier changes, and the night below is the first levels' one, with the bread of the start: back to the third level.)
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    if (g.player.level <= 3) return;
    g.player.level = 3;
    g.player.xp = 0;
    g.touch('hud', 'party', 'inventory', 'shop');
  });
}
