import { CONFIG } from './config.ts';
import { craftStep } from './crafting.ts';
import { dummyStep, stopDummy } from './dummy.ts';
import { exploreStep } from './explore.ts';
import { stat } from './stats.ts';
import { cannibalizeHp, restK } from './racial-world.ts';
import { pullRecords } from './combat-log.ts';
import type { Game } from './game.ts';
import { clearPower, reshiftMate, syncMates } from './combat-party.ts';
import { otherSide } from './hero.ts';
import { deSide } from './pvp.ts';
import { walkRegen } from './regen.ts';
import { currentQuest, questsFor, questsLeft, questsOpen, questsReady, questsWaitFor, questsWaitRep, repOpen, zoneProgress } from './quests.ts';
import { groupedFor } from './quest-group.ts';
import { dressCommission, wearWaiting } from './player.ts';
import { anyBelow, petFull, petHeal, petsFull, petsSet, queueMateCast } from './pet.ts';
import { approachK } from './posture.ts';
import { rareUp } from './rares.ts';
import { mealBite, noMeal } from './road.ts';
import { stepWaitMs, roadK } from './mount.ts';
import type { MealKind } from './types.ts';

const Z = CONFIG.zone;

/** The monster's approach speed while someone hides (posture.ts), for the render's walk. */
export { approachK };

export { NODE_KINDS, TOWN_PAGES } from './zone/types.ts';
export type { CastWhy, EatRefusal, EventKind, InnWhy, NodeKind, OutingNode, PackLook, Pickup, QuestPlan, QuestRewards, TownPage, TravelLeg, TripLeg, ZoneCast, ZoneEvent, ZoneFight, ZoneGather, ZoneInvite, ZonePhase, ZoneState, ZoneTask } from './zone/types.ts';
import { type ZoneTask } from './zone/types.ts';
import { nextLine, deliverOnly, objectiveText, giveUp, putOffTask, takePlan, startTurnIn } from './zone/quests.ts';
export { zoneMob, planQuest, questDef, goalNeed, goalGot, lineMet, nextLine, deliverOnly, objectiveText, goalLine, objectiveLines, questXp, questGold, questPick, rewardSupplies, giveUp, objectiveEvent, acceptQuest, completeQuest } from './zone/quests.ts';
import { homeMs, ghostRunMs, rezBody, fallenMs } from './zone/trip.ts';
export { stepSeen, farDamage, HEARTH_JUMP, homeMs, innLeg, hearthLeftMs, walkHome, innLegOf, flightMarks, flightMarksOf, travelLeg, travelLegOf, legOf, riding, landed, ghostRoadMs, ghostRunMs, rezzer, rezBody, fallenMs, waitLeftMs, heroGhost } from './zone/trip.ts';
import { questTargets, skullFoe, skullBlock } from './zone/mobs.ts';
export { eligibleMobs, encounterWeight, typicalFoe, rareMobs, questTargets, skullFoe, skullBlock } from './zone/mobs.ts';
import { newOuting, zoneGroupInit } from './zone/track.ts';
export { suggestZone, rollNodes, nodeShare, rollTrack, stretchRange, stretchOuting, createZone, zoneGroupInit, zoneMate } from './zone/track.ts';

import { fightStart, revealPvp, frontTarget, pvpFlee, fightEnd, groupFell } from './zone/fight.ts';
export { foreseePack, roleOf, frontTarget } from './zone/fight.ts';
import { late } from './zone/late.ts';
import { startInn, closeShop, innStep } from './zone/inn.ts';
export { townErrands, closeShop } from './zone/inn.ts';
import { restOrWait, queueShift, queueArrival, dropShift, beginCast, finishCast, startNode, startMeal } from './zone/cast.ts';
export { walkSkipped, eatBlock, eatRefusal, eatByHand } from './zone/cast.ts';
import { lootDone } from './zone/loot.ts';
export { corpseLoot, coinShare } from './zone/loot.ts';
import { startEvent, eventEnd, meetAdventurer } from './zone/events.ts';
export { foreseeStranger, startEvent, eventEnd } from './zone/events.ts';
import { zoneLeave, partnerQuest, declineInvite } from './zone/invite.ts';
import { setOff, arrive, travelStep, autoTravel, poorLine, homeFull, homeWorn } from './zone/travel.ts';
export { travelTo, setAutoTravel, poor, useHearth, goTown, hearthBlocked, homeFull, homeWorn } from './zone/travel.ts';
export { zoneLeave, partnerQuest, acceptInvite, declineInvite, recruitOffer, dismissOffer } from './zone/invite.ts';
Object.assign(late, { stepDone, afterStep, markStep });
export { currentQuest, questsFor, questsLeft, questsOpen, questsReady, questsWaitFor, questsWaitRep, repOpen, zoneProgress };




/* ---------- quests ---------- */




/** The current step is done: on to the next one, or back to the inn after the last (its night replaces the meal). */
function stepDone(g: Game): void {
  markStep(g);
  afterStep(g);
}

/** The current step is counted done (a loot window may still hold the group there: lootDone goes on). */
function markStep(g: Game): void {
  const z = g.zone;
  const node = z.track[z.outing];
  if (node) node.done = true;
  z.outing++;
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
      g.say(`${m.name} termine une de ses quêtes (encore ${m.questsLeft}).`, 'faint');
      g.touch('party');
    }
  }
  // The step reached is saved (sim/resume.ts): a reload goes on from there.
  g.touch('tracker', 'save');
}

/** After a step: back to the inn after the last one, else a meal or the walk to the next (`stood`: restOrWait). */
function afterStep(g: Game, stood = 0): void {
  const z = g.zone;
  if (z.outing >= z.track.length) startInn(g);
  else restOrWait(g, stood);
}

/* ---------- events on the road ---------- */

/** The next step of the track, when the group is ready: a fight, an objective, or an event. */
function nextStep(g: Game): void {
  const z = g.zone;
  dropShift(g);
  const node = z.track[z.outing];
  if (!node) return startInn(g);
  // A quest given up after its deaths: move on.
  if (node.failed) return stepDone(g);
  if (node.kind === 'fight') return startFight(g);
  if (node.kind === 'rare') {
    // The group sees it coming: a meal first if anyone is down a bit, as before an objective (not for a rare away since
    // the track was rolled: the step is an ordinary fight).
    if (!node.ready) {
      node.ready = true;
      if (node.mob && rareUp(g.player, node.mob) && (anyBelow(g, Z.rest.prepBelow) || g.group.some((m) => m.mana < Z.rest.prepBelow))) return startMeal(g, Z.rest.prepBelow, `Tu te prépares avant d’affronter ${node.mob.name}`);
    }
    return startFight(g);
  }
  if (node.kind === 'pvp') {
    // The group sees them coming: a meal first if anyone is down a bit, once (a PvP step that lost its enemies is a plain fight).
    if (!node.ready) {
      node.ready = true;
      if (node.pvp && (anyBelow(g, Z.rest.prepBelow) || g.group.some((m) => m.mana < Z.rest.prepBelow))) return startMeal(g, Z.rest.prepBelow, `Tu te prépares : des joueurs ${deSide(otherSide(g.content, g.player.race))} approchent`);
    }
    return startFight(g);
  }
  if (node.kind === 'node') return startNode(g, node);
  if (node.kind !== 'objective') return startEvent(g, node.kind);
  // Picked up from its giver; a giver skipped (travel, dungeon) leaves the objective to pick it up here (and a quest the bag or the purse can't take is put off).
  const t = z.task ?? takePlan(g, node.plan!);
  if (!t) return stepDone(g);
  // Its objective met before a reload or a dungeon called (the reward frame then open): the turn-in again.
  if (t.done) return startTurnIn(g);
  if (!t.ready) {
    t.ready = true;
    // A meal before the objective, if anyone is down a bit: it may use up supplies too.
    const below = Z.rest.prepBelow;
    if (anyBelow(g, below) || g.group.some((m) => m.mana < below)) {
      const what = objectiveText(t.plan);
      return startMeal(g, below, `Tu te prépares avant ${/^[aeéiou]/.test(what) ? 'd’' : 'de '}${what}`);
    }
  }
  if (t.turns >= Z.quest.maxTurns) return giveUp(g, t, 'cela dure trop longtemps');
  if (t.ambush) return startFight(g);
  const i = nextLine(g, t);
  // Every line met: the ender comes (a quest with nothing else to do), or the reward frame opens where the group stands.
  if (i < 0) {
    if (deliverOnly(t.plan)) return startEvent(g, 'deliver');
    t.done = true;
    return startTurnIn(g);
  }
  const goal = t.plan.goals[i];
  switch (goal.kind) {
    case 'gather': case 'use': return startEvent(g, 'gather', i);
    case 'explore': return startEvent(g, 'explore', i);
    case 'escort': return startFight(g);
    default:
      // kill, loot: its monsters; none up (a rare killed, not back yet): a turn spent, and the quest is given up after `maxTries`.
      if (!questTargets(g, t).length) return noTarget(g, t);
      // What is left of it is all skulls (it was fair when taken, or the gear broke): put off, its progress kept, until the hero can.
      if (!groupedFor(g, t.plan.quest) && !questTargets(g, t).some((m) => !skullFoe(g, m))) return putOffTask(g, t, skullBlock(g, t.plan.def)!);
      startFight(g);
  }
}

/** The quest's monsters are all away (a rare killed): the group waits a step, and gives the quest up after CONFIG.zone.quest.maxTries such turns. */
function noTarget(g: Game, t: ZoneTask): void {
  const z = g.zone;
  t.tries++;
  if (t.tries >= Z.quest.maxTries) return giveUp(g, t, 'ses cibles restent introuvables');
  g.say(`Aucune cible de « ${t.plan.name} » en vue : le groupe patiente.`, 'faint');
  z.phase = 'wait';
  z.t = 0;
  g.touch('tracker');
}

function startFight(g: Game): void {
  const z = g.zone;
  z.phase = 'come';
  z.t = 0;
  z.mobX = Z.pace.mobStartX;
  fightStart(g);
}




/* ---------- invitations (from the adventurers met on the track) ---------- */


/**
 * Back from a dungeon: hero and companion only, full health, on the road where the group left it: the step reached, the
 * quest in hand, the hearthstone asked; the step being played when the dungeon called starts over (its fight, its
 * visitor). Called in on the way to the Town, the night is over (its errands were done then: townErrands): a new
 * outing. A trip asked before the run, or a flight under way when it was called in, is done by now: no flight, the
 * group in the new zone (landed there if it hadn't, its Town's errands done on the way in if it had: townErrands).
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
  const home = z.phase === 'inn' && z.t < homeMs(z) + Z.inn.stayMs;
  // A loot window was settled on the way in (queue.ts enterDungeon, run.ts backToZone): none is left open.
  g.loot = null;
  g.craftCast = null;
  stopDummy(g);
  Object.assign(z, { phase: 'wait', t: 0, walk: 0, fight: null, event: null, invite: null, offer: null, shop: null, shopDone: false, meal: noMeal(), rezzed: false, shift: null, shiftFor: -1 });
  if (home) newOuting(g);
  if (z.travel) arrive(g);
  g.touch('party', 'pops', 'tracker');
}

export function zoneStep(g: Game, dt: number): void {
  const z = g.zone;
  // The armor upgrades that came in during a fight are worn once it is over (player.ts wearWaiting).
  wearWaiting(g);
  dressCommission(g);
  const P = Z.pace;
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
  if (z.travel && (z.phase === 'wait' || z.phase === 'rest')) setOff(g);
  else if (z.phase === 'wait' || z.phase === 'rest') {
    if (z.hearth) startInn(g, 'hearth');
    else if (homeFull(g)) startInn(g, 'full');
    else if (homeWorn(g)) startInn(g, 'worn');
  }
  switch (z.phase) {
    case 'wait':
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
        nextStep(g);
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
      // Partners eat their own; the hero recovers what the units eaten still have, at their rate, and the natural rest
      // always (the racial speeds both, not the points).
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
          m.hp = Math.min(100, m.hp + fast);
          m.mana = Math.min(100, m.mana + fast);
        }
      });
      if (g.group.every((m) => m.hp >= 99.5 && m.mana >= 99.5) && petsFull(g)) {
        z.phase = 'wait';
        // A meal eaten by hand on the walk: the walk goes on from where it stopped (eatByHand).
        z.t = z.walkFrom;
        z.walkFrom = 0;
        z.meal = noMeal();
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
    case 'fallen':
      if (z.t > fallenMs(g)) {
        // A rezzer raises one body a cast; the next cast starts while someone still lies. Without one, the ghost run raises every dead
        // (an invitation accepted meanwhile adds a mate at full life). A won fight is no wipe: groupFell waits for the group's fall.
        const body = rezBody(g);
        for (const m of body ? [body] : g.group.filter((m) => m.hp <= 0)) {
          m.hp = Z.death.rezAt;
          m.mana = Z.death.rezAt;
        }
        g.touch('party');
        if (body && g.group.some((m) => m.hp <= 0)) {
          z.t = 0;
          break;
        }
        z.rezzed = true;
        // The pile waits no more: the loot window opens (or the step goes on without one).
        if (g.loot?.held) {
          g.loot.held = false;
          g.touch('loot');
          z.phase = 'loot';
          z.t = 0;
        } else lootDone(g);
      }
      break;
    case 'dead':
      if (z.t > ghostRunMs(g)) {
        g.group.forEach((m) => {
          m.hp = Z.death.rezAt;
          m.mana = Z.death.rezAt;
        });
        petsSet(g, Z.death.rezAt);
        groupFell(g);
        // The hearthstone used while a ghost: home at once, the meal waits for the inn.
        if (z.hearth) startInn(g, 'hearth');
        else startMeal(g, Z.rest.eatBelow, 'Tu ressuscites et te reposes');
      }
      break;
  }
}
