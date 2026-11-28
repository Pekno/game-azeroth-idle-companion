import { expect } from '@playwright/test';
import { SHOTS, setSpeed, BREAD, closeOpen, type Ctx, need } from '../fixture.ts';

export async function trackerAndQuestLog(ctx: Ctx): Promise<void> {
  const { page, quest, trip, giver, frameOpen, gv, chat } = need(ctx, 'quest', 'trip', 'giver', 'frameOpen', 'gv', 'chat');
  // The tracker: the objective's line counted, the zone's progress for the hero's side.
  await expect(page.locator('#tracker')).toContainText(`${quest.item} : 0/1`);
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

  // The quest log, on the client's frame, lists the outing's two quests under the zone, the one in hand picked, its text
  // on the parchment; picking the other one shows its text.
  await page.keyboard.press('l');
  const log = page.locator('#wQuest');
  await expect(log).toHaveClass(/\bqframed\b/);
  await expect(log.locator('.ftitle')).toHaveText('Journal de quêtes');
  await expect(log.locator('.qh')).toContainText('Durotar');
  await expect(log.locator('.qcount')).toContainText('Quêtes de la zone : ');
  await expect(log.locator('.qr')).toHaveCount(2);
  await expect(log.locator('.qr.on')).toContainText(giver);
  await expect(log.locator('.qdet .qt')).toHaveText(giver);
  await expect(log.locator('.qdet')).toContainText('En cours');
  await expect(log.locator('.qdet')).toContainText('Récompenses');
  // Its reward made five of the innkeeper's food (a quest of the world may give some).
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.zone.task.plan.reward = { food: 5 };
    ga.game.touch('tracker');
  });
  await expect(log.locator('.qdet .qsup')).toContainText(`5 × ${BREAD}`);
  await expect(log.locator('.qdet')).toContainText('Comment ça se joue');
  // The wells: « Abandonner » and « Partager » greyed with their reason, « Fermer » live.
  await expect(log.locator('.qpb.off')).toHaveCount(2);
  await expect(log.locator('.qpb:not(.off)')).toHaveText('Fermer');
  const other = log.locator('.qr:not(.on)');
  const next = (await other.locator('.qn').textContent())!;
  await other.click();
  await expect(log.locator('.qdet .qt')).toHaveText(next);
  await expect(log.locator('.qr.on')).toContainText('(À venir)');
  await expect(log.locator('.qdet')).toContainText('Son donneur de quête est dans');
  await page.screenshot({ path: `${SHOTS}/01-quest-log.png` });
  // The zone's quests of earlier outings are listed too (each is done once): the done ones in « Terminées », and one
  // given up « (Échec) »; the count leaves the one given up out. Put back after.
  const was = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const back = { done: [...g.player.questsDone], given: [...g.player.questsGiven] };
    // Two of the hero's quests of the zone the outing doesn't hold: one done, one given up (done by quest entry, v120).
    const planned = new Set(g.zone.track.filter((n: any) => n.plan).map((n: any) => n.plan.quest));
    const mine = g.zoneDef().quests.filter((q: any) => (!q.side || q.side === g.hero.race.faction) && (!q.races || q.races.includes(g.hero.race.id)) && !q.minRep && !q.exclusive && !q.breadcrumbFor);
    const free = mine.map((q: any) => Number(q.id.slice(6))).filter((e: number) => !planned.has(e));
    g.player.questsDone = [...back.done, free[0]].sort((a: number, b: number) => a - b);
    g.player.questsGiven = [free[1]];
    g.touch('tracker');
    return back;
  });
  await expect(log.locator('.qr')).toHaveCount(4);
  await expect(log.locator('.qcount')).toContainText('Quêtes de la zone : 1/');
  await expect(log.locator('.qr', { hasText: '(Échec)' })).toHaveCount(1);
  // The finished ones have their own section, greyed, after those in progress.
  const done = log.locator('.qr.qdone');
  await expect(done).toHaveCount(1);
  await expect(log.locator('.qdonehead')).toHaveText('Terminées (1)');
  await expect(log.locator('.qr').last()).toHaveClass(/\bqdone\b/);
  await done.click();
  await expect(log.locator('.qdet .qst')).toHaveText('Terminée : récompense reçue.');
  await page.screenshot({ path: `${SHOTS}/01-quest-log-done.png` });
  await page.evaluate((w) => {
    const g = (window as any).__ga.game;
    g.player.questsDone = w.done;
    g.player.questsGiven = w.given;
    g.touch('tracker');
  }, was);
  await expect(log.locator('.qr')).toHaveCount(2);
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
  // The claw is in the bag (a quest item: the innkeeper never buys it), the quest is met, and the reward frame (the `turnin` event) comes.
  await expect.poll(() => page.evaluate((id) => (window as any).__ga.game.player.bag.some((it: { name: string }) => it.name === id), quest.item), { timeout: 60_000, intervals: [20] }).toBe(true);
  // The reward frame (the `turnin` event): the giver's thanks in the quest's own words, the
  // rewards, « Terminer la quête ».
  await frameOpen('turnin');
  await setSpeed(page, 1);
  await expect(gv).toBeVisible();
  await expect(gv.locator('.gvtext')).toContainText(quest.thanks || 'Merci ! Voici ta récompense.');
  await expect(gv.locator('.qsup')).toContainText('5 ×');
  await expect(gv.locator('.gvto')).toContainText('Rendre à : ');
  await expect(page.locator('#tracker')).toContainText('Objectif atteint');
  // It opened under the pointer left on the quest log's row: no hold (the pointer must move over it), the game runs on.
  await expect(page.locator('#reading')).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/07-quest-reward.png` });
  await gv.getByRole('button', { name: 'Terminer la quête' }).click();
  await expect(gv).toBeHidden();
  await expect(chat).toContainText(`Quête terminée : ${giver}.`);
  await expect(chat).toContainText(`Récompense : 5 × [${BREAD}].`);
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
