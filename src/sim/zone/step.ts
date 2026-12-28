import { tr } from '../../i18n/index.ts';
import { CONFIG } from '../config.ts';
import { craftStep } from '../crafting.ts';
import { dummyStep, stopDummy } from '../dummy.ts';
import { exploreStep } from '../explore.ts';
import { stat } from '../stats.ts';
import { cannibalizeHp, restK } from '../racial-world.ts';
import { pullRecords } from '../combat-log.ts';
import type { Game } from '../game.ts';
import { clearPower, reshiftMate, syncMates } from '../combat-party.ts';
import { otherSide } from '../hero.ts';
import { deSide } from '../pvp.ts';
import { walkRegen } from '../regen.ts';
import { groupedFor } from '../quest-group.ts';
import { dressCommission, wearWaiting } from '../player.ts';
import { anyBelow, petFull, petHeal, petsFull, petsSet, queueMateCast } from '../pet.ts';
import { approachK } from '../posture.ts';
import { rareUp } from '../rares.ts';
import { eatSupplies, mateBite, mateEats, mealBite, noMeal } from '../road.ts';
import { rezName } from '../rez.ts';
import { stepWaitMs, roadK } from '../mount.ts';
import type { MealKind } from '../types.ts';
import type { ZonePhase, ZoneState, ZoneTask } from './types.ts';
import { nextLine, deliverOnly, objectiveText, giveUp, putOffTask } from './quests.ts';
import { endOuting, finishObjective, hubStart, logExpire, logWork } from './log.ts';
import { ensureLeg, finishLeg, heroAt, realWalks, tallyTime, vendorStop } from './walk.ts';
import type { Mate } from '../types.ts';
import { homeMs, ghostRunMs, rezzer, fallenMs, zoneRez, forgetRez, type ZoneRez } from './trip.ts';
import { questTargets, skullFoe, skullBlock } from './mobs.ts';
import { xpTotal } from './summary.ts';
import { newOuting, zoneGroupInit } from './track.ts';
import { checkStuck, goalMet, refreshRoute } from './stops.ts';
import { fightStart, revealPvp, frontTarget, pvpFlee, fightEnd, groupFell } from './fight.ts';
import { startInn, closeShop, innStep, openShop } from './inn.ts';
import { restOrWait, queueShift, queueArrival, dropShift, beginCast, finishCast, startNode, startMeal } from './cast.ts';
import { lootDone } from './loot.ts';
import { retreatCheck, retreatLines, retreatEnd } from './retreat.ts';
import { held, resumeTrip } from './tripfight.ts';
import { releaseSpirit, startMourn } from './mourn.ts';
import { momentStep, raiseMoment, shunPack } from './moments.ts';
import { startEvent, eventEnd, meetAdventurer } from './events.ts';
import { zoneLeave, partnerQuest, declineInvite } from './invite.ts';
import { applyOrder, endOrder, orderDone, orderStarted, orderStartedAt, orderTask } from './order.ts';
import { learnAlong } from './discover.ts';
import { setOff, travelStep, autoTravel, poorLine, homeFull, homeWorn } from './travel.ts';

const Z = CONFIG.zone;

/** The current step is done: on to the next one, or back to the inn after the last (its night replaces the meal). */
export function stepDone(g: Game): void {
  markStep(g);
  afterStep(g);
}

/** The zones whose town order opened its window on the step it was: `afterStep` waits for the window to close (runtime). */
const afterShop = new WeakSet<ZoneState>();

/** The zones whose hero went home for a full bag or worn gear and has played no step since: a night that could not help (no way to a town that buys or repairs) is not asked again at dawn (#630; runtime). */
const wentHome = new WeakSet<ZoneState>();

/** The current step is counted done (a loot window may still hold the group there: lootDone goes on). */
export function markStep(g: Game): void {
  const z = g.zone;
  const node = z.track[z.outing];
  wentHome.delete(z);
  if (node) node.done = true;
  // A stop the goal made is passed (« Traquer »'s rare, a point of « Récolter »'s: not visited twice).
  if (node?.goal) {
    z.goalPassed = true;
    z.waitSince = null;
    if (node.kind === 'node' && node.point !== undefined) z.nodePts.add(node.point);
  }
  // A road moment's non-default pick is tallied: counted, and paid when it gave XP or a gathering since.
  if (node?.roadPick && z.sum) {
    const gain = xpTotal(g.player.level, g.player.xp) - node.roadPick.xp0;
    z.sum.roads.n++;
    if (gain > 0 || z.sum.gathers > node.roadPick.gathers0) {
      z.sum.roads.good++;
      z.sum.roads.xp += Math.max(0, Math.round(gain));
    }
  }
  // The step's quest is no longer worked (a met quest waits in the log, ready).
  z.task = null;
  z.outing++;
  // An order's step is played: its job done ends it (the route goes on from here), else it is asked again (an objective still open is worked on).
  const ordered = !!node?.order;
  // The first step of an outing is a new one out (the statistics), and the road may show a subzone (explore.ts).
  if (z.outing === 1) stat(g, 'outings');
  exploreStep(g);
  // Partners do their own quests too: one every encounter.questSteps steps together, so a zone whose quests are all done
  // (none to share with the hero) doesn't keep them for good.
  for (const m of g.group.filter((x) => x.temp && x.forQuest == null)) {
    m.questSteps = (m.questSteps ?? 0) + 1;
    if (m.questSteps < Z.encounter.questSteps) continue;
    partnerQuest(m);
    if (m.questsLeft! <= 0) zoneLeave(g, m, g.content.barks.partnerLeaves);
    else {
      g.say(tr`${m.name} termine une de ses quêtes (encore ${m.questsLeft}).`, 'faint');
      g.touch('party');
    }
  }
  if (ordered) {
    if (orderDone(g)) endOrder(g, 'done');
    else if (node!.kind === 'objective' && orderStartedAt(node!) === g.time) endOrder(g, 'stuck');
    else applyOrder(g, 'played');
  }
  // The route is made again from what the log holds now (a stuck one falls back to a grind), then the step reached is saved (sim/resume.ts): a reload goes on from there.
  if (node && !node.failed && (node.goal || node.kind === 'quest' || node.kind === 'objective' || (node.kind === 'fight' && node.grind))) z.lastStopAt = g.time;
  if (!checkStuck(g)) refreshRoute(g);
  g.touch('tracker', 'save');
}

/** After a step: back to the inn after the last one, else a meal or the walk to the next (`stood`: restOrWait). */
export function afterStep(g: Game, stood = 0): void {
  const z = g.zone;
  if (z.outing >= z.track.length || goalMet(g)) endOuting(g);
  else restOrWait(g, stood);
}


/** The next step of the track, when the group is ready: a fight, an objective, or an event. */
export function nextStep(g: Game): void {
  const z = g.zone;
  dropShift(g);
  const node = z.track[z.outing];
  if (!node) return endOuting(g);
  // A quest given up after its deaths: move on.
  if (node.failed) return stepDone(g);
  if (node.kind === 'fight') {
    // A pack on the way that the group would not pull and no moment asked about is gone around (moments.ts shunPack).
    if (shunPack(g, node)) {
      z.leg = null;
      return stepDone(g);
    }
    return startFight(g);
  }
  if (node.kind === 'rare') {
    // « Traquer »: the rare is not up. The hero waits at its spot up to `route.trackWaitMs`, then the goal ends (the stop is passed).
    if (node.goal && node.mob && !rareUp(g.player, node.mob)) {
      if (z.waitSince === null) {
        z.waitSince = g.time;
        g.say(tr`${node.mob.name} n’est pas là : tu l’attends.`, 'faint');
      }
      if (g.time - z.waitSince >= Z.route.trackWaitMs) {
        g.say(tr`${node.mob.name} ne s’est pas montré : tu rentres.`, 'faint');
        return stepDone(g);
      }
      z.phase = 'wait';
      z.t = 0;
      g.touch('tracker');
      return;
    }
    // The group sees it coming: a meal first if anyone is down a bit, as before an objective (not for a rare away since
    // the track was rolled: the step is an ordinary fight).
    if (!node.ready) {
      node.ready = true;
      if (node.mob && rareUp(g.player, node.mob) && (anyBelow(g, Z.rest.prepBelow) || g.group.some((m) => m.mana < Z.rest.prepBelow))) return startMeal(g, Z.rest.prepBelow, tr`Tu te prépares avant d’affronter ${node.mob.name}`);
    }
    return startFight(g);
  }
  if (node.kind === 'pvp') {
    // The group sees them coming: a meal first if anyone is down a bit, once (a PvP step that lost its enemies is a plain fight).
    if (!node.ready) {
      node.ready = true;
      if (node.pvp && (anyBelow(g, Z.rest.prepBelow) || g.group.some((m) => m.mana < Z.rest.prepBelow))) return startMeal(g, Z.rest.prepBelow, tr`Tu te prépares : des joueurs ${deSide(otherSide(g.content, g.player.race))} approchent`);
    }
    return startFight(g);
  }
  if (node.kind === 'node') return startNode(g, node);
  if (node.kind === 'quest') return hubStart(g);
  // An order's town: the hero stands in it. A master within reach is learned (a walk that went flat taught none), and the Town's window opens.
  if (node.kind === 'town') {
    z.town = node.town ?? null;
    if (realWalks(g)) learnAlong(g, [heroAt(g)]);
    openShop(g, true);
    // The window holds the walk: the outing goes on from here once it closes, so the town stays the order's while its page is open (a quartermaster's outpost is no night's town).
    if (z.shop) {
      markStep(g);
      afterShop.add(z);
      return;
    }
    return stepDone(g);
  }
  if (node.kind !== 'objective') return startEvent(g, node.kind);
  // The quest this step works: the easiest of the zone's log not met yet (a log with none leaves the step with nothing to do).
  logExpire(g);
  if (node.order) orderStarted(node, g.time);
  const t = node.order ? orderTask(g, g.player.mapOrder ?? {}) : logWork(g);
  if (!t) {
    z.task = null;
    return stepDone(g);
  }
  z.task = t;
  node.plan = t.plan;
  if (!t.ready) {
    t.ready = true;
    // A meal before the objective, if anyone is down a bit: it may use up supplies too.
    const below = Z.rest.prepBelow;
    if (anyBelow(g, below) || g.group.some((m) => m.mana < below)) {
      const what = objectiveText(t.plan);
      return startMeal(g, below, tr`Tu te prépares avant ${/^[aeéiou]/.test(what) ? 'd’' : tr('de ')}${what}`);
    }
  }
  if (t.turns >= Z.quest.maxTurns) return giveUp(g, t, tr('cela dure trop longtemps'));
  if (t.ambush) return startFight(g);
  const i = nextLine(g, t);
  // Every line met: the ender comes (a quest with nothing else to do), or the quest is ready (the step is over: a giver takes it later).
  if (i < 0) {
    if (deliverOnly(t.plan)) return startEvent(g, 'deliver');
    return finishObjective(g, t);
  }
  const goal = t.plan.goals[i];
  switch (goal.kind) {
    case 'gather': case 'use': return startEvent(g, 'gather', i);
    case 'explore': return startEvent(g, 'explore', i);
    case 'escort': return startFight(g);
    default:
      // kill, loot: its monsters; none up (a rare killed, not back yet): a turn spent, and the quest is given up after `maxTries`.
      if (!questTargets(g, t).length) return noTarget(g, t);
      // What is left of it is all skulls (it was fair when taken, or the gear broke): put off, its progress kept, until the hero can; the step works the log's next.
      if (!groupedFor(g, t.plan.quest) && !questTargets(g, t).some((m) => !skullFoe(g, m))) {
        putOffTask(g, t, skullBlock(g, t.plan.def)!);
        return nextStep(g);
      }
      startFight(g);
  }
}

/** The quest's monsters are all away (a rare killed): the group waits a step, and gives the quest up after CONFIG.zone.quest.maxTries such turns. */
export function noTarget(g: Game, t: ZoneTask): void {
  const z = g.zone;
  t.tries++;
  if (t.tries >= Z.quest.maxTries) return giveUp(g, t, tr('ses cibles restent introuvables'));
  g.say(tr`Aucune cible de « ${t.plan.name} » en vue : le groupe patiente.`, 'faint');
  z.phase = 'wait';
  z.t = 0;
  g.touch('tracker');
}

export function startFight(g: Game): void {
  const z = g.zone;
  z.phase = 'come';
  z.t = 0;
  z.mobX = Z.pace.mobStartX;
  fightStart(g);
}

/**
 * Back from a dungeon: hero and companion only, full health, on the road where the group left it: the step reached, the
 * quest in hand, the hearthstone asked; the step being played when the dungeon called starts over (its fight, its
 * visitor). Called in on the way to the Town, the night is over (its errands were done then: townErrands): a new
 * outing. A trip asked before the run, or a flight under way when it was called in, goes on at the same mark of its
 * route (#499): no free ride through a deadly zone; a pack it held at is met again, and an order on the track stays.
 */
export function zoneReset(g: Game): void {
  const z = g.zone;
  // A fight dropped on the way (a dungeon called in): nobody keeps its rage.
  if (z.fight) clearPower(z.fight.units);
  // A gathering under way is dropped (its step starts over, its corpses are left); a posture's or a utility's cast stays.
  if (z.cast?.gather) z.cast = null;
  zoneGroupInit(g);
  g.group[0].hp = 100;
  g.group[0].mana = 100;
  petFull(g);
  const home = z.phase === 'inn' && z.t < homeMs(z) + z.trainMs + Z.inn.stayMs;
  // A loot window was settled on the way in (queue.ts enterDungeon, run.ts backToZone): none is left open.
  g.loot = null;
  g.craftCast = null;
  stopDummy(g);
  // A trip under way is kept where it stood (a pack it held at included: that meet is not won yet, so it is met again).
  afterShop.delete(z);
  wentHome.delete(z);
  const trip = z.travel ? { t: z.travel.paused ?? z.t, shopDone: z.shopDone } : null;
  Object.assign(z, { phase: 'wait', t: 0, walk: 0, trainMs: 0, fight: null, event: null, moment: null, aroundMs: 0, invite: null, offer: null, shop: null, town: null, shopDone: false, meal: noMeal(), rezzed: false, released: false, shift: null, shiftFor: -1 });
  if (home) newOuting(g);
  if (z.travel && trip) {
    delete z.travel.paused;
    delete z.travel.fight;
    Object.assign(z, { phase: 'travel', t: trip.t, shopDone: trip.shopDone });
  }
  // A pending order is kept across the dungeon: its nodes are still on the track, or a fresh outing put them back (never twice: applyOrder does nothing while one is ahead).
  applyOrder(g);
  g.touch('party', 'pops', 'tracker');
}

/**
 * A pause out of combat that no other rule heals: the loot window, a quest giver or any other event, a cast (a gathering included),
 * the night's legs, a trip to another zone (on top of the rest the road gives: travel.ts), the wait for a resurrection (the fallen get
 * nothing) and an open Town window. The walk (`wait`) regenerates in its own case, a meal (`rest`) has its own rates. A fight met on a
 * trip is in none of these phases (`come`, `fight`, `die`), so it regenerates nothing.
 */
function standsStill(phase: ZonePhase, shopping: boolean): boolean {
  if (phase === 'rest') return false;
  return shopping || phase === 'loot' || phase === 'event' || phase === 'cast' || phase === 'inn' || phase === 'travel' || phase === 'fallen';
}

/** The rezzer whose drink is under way (and said): not saved, a reload drinks again. */
const drinkers = new WeakMap<Game, Mate>();

/**
 * A rezzer short of mana sits and drinks before the cast (#618), `s` seconds of it: one drink from their bag (a partner: from their own stock),
 * then the natural rest, which alone always gets them there.
 */
function rezDrink(g: Game, rez: ZoneRez, s: number): void {
  const z = g.zone;
  const { by } = rez;
  if (drinkers.get(g) !== by) {
    drinkers.set(g, by);
    // (A drink with something left to give is finished before another is opened.)
    if (by.me) {
      if (z.meal.drink.left <= 0) z.meal = eatSupplies(g, { food: false, drink: true }, { food: by.hp, drink: by.mana }).meal;
    } else if (!by.meal || by.meal.drink.left <= 0) mateEats(g, by, 101);
    // (Said only when something is drunk: an empty bag leaves the natural rest alone.)
    if (((by.me ? z.meal : by.meal)?.drink.left ?? 0) > 0) {
      const name = rezName(g, by, rez.spell);
      g.say(by.me ? tr`Tu bois avant de lancer ${name}.` : tr`${by.name} boit avant de lancer ${name}.`, 'faint');
    }
  }
  if (by.me) {
    const perk = restK(g);
    by.mana = Math.min(100, by.mana + mealBite(z.meal, 'drink', perk, s) + s * Z.rest.natural * perk);
  } else {
    const bite = mateBite(g, by, s);
    by.hp = Math.min(100, by.hp + bite.hp);
    by.mana = Math.min(100, by.mana + bite.mana);
  }
  g.touch('party');
}

export function zoneStep(g: Game, dt: number): void {
  const z = g.zone;
  // The armor upgrades that came in during a fight are worn once it is over (player.ts wearWaiting).
  wearWaiting(g);
  dressCommission(g);
  const P = Z.pace;
  tallyTime(g, dt);
  if (z.phase !== 'fallen') {
    forgetRez(g);
    drinkers.delete(g);
  }
  // An open « Sur la route » moment holds the walk and the timers (moments.ts), not the regeneration: the pause is for the player (#571).
  if (z.moment) {
    walkRegen(g, dt);
    return momentStep(g, dt);
  }
  // At the innkeeper's, the night waits for the player (or the window's timer).
  const shopping = z.shop !== null;
  if (z.shop) {
    z.shop.t += dt;
    // The Town's crafting plays while the window is open, and the window doesn't time out while a cast runs (a real pause); the player can close it.
    // (So does the training dummy's fight, which can run beside a cast: dummy.ts.)
    const casting = craftStep(g, dt);
    const training = dummyStep(g, dt);
    if (casting || training) z.shop.t = 0;
    else if (z.shop.t >= Z.inn.shopMs) closeShop(g);
  } else {
    z.t += dt;
    // (The window is gone by another road than closeShop: the dummy goes with it.)
    if (g.dummy.fight) stopDummy(g);
  }
  if (z.invite) {
    z.invite.t += dt;
    if (z.invite.t >= z.invite.dur) declineInvite(g, true);
  }
  autoTravel(g);
  poorLine(g);
  revealPvp(g);
  // A trip held for a fight on the way goes on once the group is back on the road (after a death, the meal and the ghost run).
  if (z.phase === 'wait' && held(g)) resumeTrip(g);
  if (z.travel && !held(g) && (z.phase === 'wait' || z.phase === 'rest')) setOff(g);
  else if (z.phase === 'wait' || z.phase === 'rest') {
    if (z.hearth) startInn(g, 'hearth');
    else if (!wentHome.has(z)) {
      const why = homeFull(g) ? 'full' : homeWorn(g) ? 'worn' : null;
      if (why) {
        wentHome.add(z);
        startInn(g, why);
      }
    }
  }
  // The world does not stop while the hero does (#571): the timed pauses regenerate as the walk does.
  if (standsStill(z.phase, shopping)) walkRegen(g, dt);
  switch (z.phase) {
    case 'wait':
      // A town order's window is open: the walk waits for it (the road does not count; the regeneration does, above).
      if (shopping) break;
      // A town order's window closed: the step it was is over, the outing goes on.
      if (afterShop.delete(z)) {
        afterStep(g);
        break;
      }
      // The walk to the next step: where it leads and how long it is (walk.ts).
      ensureLeg(g);
      // A moment the walk just planned raises (moments.ts): the walk waits for the answer.
      if (z.t <= dt + (z.leg?.skipMs ?? 0) && raiseMoment(g)) break;
      // A cast waiting (a posture picked, a partner's posture on joining, a demon to summon again, a utility) begins before the walk goes on (beginCast);
      // then the hero's road shift for the walk, once (queueShift).
      if (z.cast || queueMateCast(g) || queueShift(g)) {
        beginCast(g);
        break;
      }
      // On a mount, the road between two steps goes by faster (mount.ts). The walk regenerates life and mana (regen.ts).
      walkRegen(g, dt);
      // The road walked out, on foot's scale (the way home walks it back: homeWalkMs): this tick's share of the walk, so a whole walk
      // adds exactly zone.pace.waitMs.
      z.walked += Math.max(0, Math.min(z.t, stepWaitMs(g)) - Math.max(0, z.t - dt)) * roadK(g);
      if (z.t > stepWaitMs(g)) {
        // The walk's end: the shift's fight posture is cast again first (queueArrival), then the step begins.
        if (queueArrival(g)) {
          beginCast(g);
          break;
        }
        // The walk's end: the hero stands where it led; it was to hand in, to restock, or to play the step.
        const then = finishLeg(g);
        if (then === 'handin') endOuting(g);
        else if (then === 'vendor') vendorStop(g);
        else nextStep(g);
      }
      break;
    case 'event': {
      const ev = z.event!;
      if (ev.mate && z.t >= ev.dur / 2 && z.t - dt < ev.dur / 2) meetAdventurer(g, ev.mate);
      if (z.t >= ev.dur) eventEnd(g);
      break;
    }
    case 'cast':
      // The hero casts on the cast bar, or a partner summons their demon (the walk stopped); the cast ends at its length, or is gone (a dungeon reset it).
      if (!z.cast) {
        z.phase = 'wait';
        z.t = 0;
      } else if (z.t >= z.cast.ms) finishCast(g);
      break;
    case 'come':
      // A stealthed rogue walks up to the monster slower (posture.ts approachK).
      z.mobX -= dt * P.mobSpeed * approachK(g);
      if (z.mobX <= P.mobStopX) {
        z.mobX = P.mobStopX;
        z.phase = 'fight';
        z.t = 0;
      }
      break;
    case 'fight': {
      const f = z.fight!;
      f.t += dt;
      f.combat.advance(f.t);
      f.seq = pullRecords(g.combat, f.combat, f.seq, (t) => g.say(t, 'dim'));
      // The wipe came (the last fall: death) and put the group in its ghost run.
      if (z.phase !== 'fight') break;
      syncMates(f.units, f.combat);
      retreatLines(g, f);
      // A member whose fight is lost breaks off (retreat.ts).
      if (!f.pvp && !f.combat.over) retreatCheck(g, f);
      // Nobody is left standing and someone got away: no 'die' beat, nothing was killed.
      if (f.combat.over === 'fled') {
        retreatEnd(g, f);
        break;
      }
      f.target = frontTarget(f);
      // The enemy players ride off when the fight drags on (CONFIG.pvp.fleeMs).
      if (f.pvp && !f.combat.over && f.t >= CONFIG.pvp.fleeMs) {
        pvpFlee(g, f);
        break;
      }
      if (f.combat.over === 'win') {
        z.phase = 'die';
        z.t = 0;
      }
      break;
    }
    case 'die':
      if (z.t > P.dieMs) fightEnd(g);
      break;
    case 'loot':
      // The loot window closed (taken, or its time up and the rule applied): on with the step's end.
      if (!g.loot) lootDone(g);
      break;
    case 'rest': {
      // Everyone recovers what the units they ate still have, at their tier's rate, and the natural rest always (the racials
      // speed the hero's, not the points); a partner out of stock recovers at the natural rest alone. The pets heal at `fast`.
      const s = dt / 1000;
      const fast = s * Z.rest.perSecond;
      const perk = restK(g);
      const slow = s * Z.rest.natural * perk;
      const take = (k: MealKind): number => mealBite(z.meal, k, perk, s);
      const food = take('food');
      // The pet's life comes back at the hero's rate: the food and the natural rest.
      petHeal(g, food + slow, fast);
      g.group.forEach((m) => {
        if (m.me) {
          m.hp = Math.min(100, m.hp + food + slow + cannibalizeHp(g, dt, m.hp));
          m.mana = Math.min(100, m.mana + take('drink') + slow);
        } else {
          const bite = mateBite(g, m, s);
          m.hp = Math.min(100, m.hp + bite.hp);
          m.mana = Math.min(100, m.mana + bite.mana);
        }
      });
      if (g.group.every((m) => m.hp >= 99.5 && m.mana >= 99.5) && petsFull(g)) {
        z.phase = 'wait';
        // A meal eaten by hand on the walk: the walk goes on from where it stopped (eatByHand).
        z.t = z.walkFrom;
        z.walkFrom = 0;
        z.meal = noMeal();
        for (const m of g.group) delete m.meal;
        for (const m of g.group) {
          if (!m.drank) continue;
          delete m.drank;
          reshiftMate(g, m);
        }
      }
      break;
    }
    case 'travel':
      // At the destination's Town window, the flight waits for the player (or the window's timer), as the night does.
      if (!shopping) travelStep(g, dt);
      break;
    case 'inn':
      if (!shopping) innStep(g, dt);
      break;
    case 'fallen': {
      // The healer left mid-wait: nobody raises the hero any more, and they get the release's popup.
      if (g.group[0].hp <= 0 && !z.released && !rezzer(g)) {
        startMourn(g);
        z.t = Z.death.lieMs; // the hero already lay dead: the popup opens at once with the full countdown
        break;
      }
      const rez = zoneRez(g);
      if (rez && rez.by.mana < rez.costPct) {
        // The cast waits for the mana.
        z.t = 0;
        rezDrink(g, rez, dt / 1000);
        break;
      }
      // (The cast's first tick.)
      if (rez && z.t <= dt) {
        const what = tr`${rezName(g, rez.by, rez.spell)} sur ${rez.body.me ? tr('toi') : rez.body.name} (${Math.round(rez.ms / 1000)} s)`;
        g.say(rez.by.me ? tr`Tu lances ${what}.` : tr`${rez.by.name} lance ${what}.`, 'faint');
      }
      if (z.t > fallenMs(g)) {
        // A rezzer raises one body a cast, paid as it lands; the next cast starts while someone still lies. Without one, the ghost run raises
        // every dead (an invitation accepted meanwhile adds a mate at full life). A won fight is no wipe: groupFell waits for the group's fall.
        if (rez) {
          rez.by.mana = Math.max(0, rez.by.mana - rez.costPct);
          rez.body.hp = rez.rise.hp;
          rez.body.mana = rez.rise.mana;
          g.say(rez.body.me ? tr('Tu te relèves.') : tr`${rez.body.name} se relève.`, 'faint');
          drinkers.delete(g);
        } else {
          for (const m of g.group.filter((m) => m.hp <= 0)) {
            m.hp = Z.death.rezAt;
            m.mana = Z.death.rezAt;
          }
        }
        g.touch('party');
        if (rez && g.group.some((m) => m.hp <= 0)) {
          z.t = 0;
          break;
        }
        z.meal = noMeal();
        for (const m of g.group) delete m.meal;
        z.rezzed = true;
        z.released = false;
        // The pile waits no more: the loot window opens (or the step goes on without one).
        if (g.loot?.held) {
          g.loot.held = false;
          g.touch('loot');
          z.phase = 'loot';
          z.t = 0;
        } else lootDone(g);
      }
      break;
    }
    case 'mourn':
      if (z.t >= Z.death.lieMs + Z.death.releaseMs) releaseSpirit(g);
      break;
    case 'dead':
      if (z.t > ghostRunMs(g)) {
        z.released = false;
        g.group.forEach((m) => {
          m.hp = Z.death.rezAt;
          m.mana = Z.death.rezAt;
        });
        petsSet(g, Z.death.rezAt);
        groupFell(g);
        // The hearthstone used while a ghost: home at once, the meal waits for the inn.
        if (z.hearth) startInn(g, 'hearth');
        else startMeal(g, Z.rest.eatBelow, tr('Tu ressuscites et te reposes'));
      }
      break;
  }
}
