import { innOf, zoneById } from '../content/index.ts';
import { type ZoneDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { craftStep } from './crafting.ts';
import { dummyStep, stopDummy } from './dummy.ts';
import { exploreStep } from './explore.ts';
import { stat } from './stats.ts';
import { cannibalizeHp, restK } from './racial-world.ts';
import { pullRecords } from './combat-log.ts';
import type { Game } from './game.ts';
import { repairBill } from './forge.ts';
import { clearPower, reshiftMate, syncMates } from './combat-party.ts';
import { otherSide } from './hero.ts';
import { deSide, territory } from './pvp.ts';
import { walkRegen } from './regen.ts';
import { bandMid } from './levels.ts';
import { currentQuest, questsFor, questsLeft, questsAnyReady, questsOpen, questsReady, questsWaitFor, questsWaitRep, repOpen, zoneProgress } from './quests.ts';
import { groupedFor } from './quest-group.ts';
import { memoTravel } from './travel-memo.ts';
import { flyerName, homeWalkMs, roadK, stepWaitMs } from './mount.ts';
import { bagFull, isJunk } from './player.ts';
import { dressCommission, wearWaiting } from './player.ts';
import { broken } from './scale.ts';
import { anyBelow, petFull, petHeal, petsFull, petsSet, queueMateCast } from './pet.ts';
import { approachK } from './posture.ts';
import { rareUp } from './rares.ts';
import { heroKeyPinned, mealBite, noMeal } from './road.ts';
import { durOf, hasDurability } from './scale.ts';
import { SLOTS, type MealKind } from './types.ts';

const Z = CONFIG.zone;

/** The monster's approach speed while someone hides (posture.ts), for the render's walk. */
export { approachK };

export { NODE_KINDS, TOWN_PAGES } from './zone/types.ts';
export type { CastWhy, EatRefusal, EventKind, InnWhy, NodeKind, OutingNode, PackLook, Pickup, QuestPlan, QuestRewards, TownPage, TravelLeg, TripLeg, ZoneCast, ZoneEvent, ZoneFight, ZoneGather, ZoneInvite, ZonePhase, ZoneState, ZoneTask } from './zone/types.ts';
import { TOWN_PAGES, type TownPage, type ZoneTask } from './zone/types.ts';
import { nextLine, deliverOnly, objectiveText, giveUp, putOffTask, takePlan, startTurnIn, cap, purse } from './zone/quests.ts';
export { zoneMob, planQuest, questDef, goalNeed, goalGot, lineMet, nextLine, deliverOnly, objectiveText, goalLine, objectiveLines, questXp, questGold, questPick, rewardSupplies, giveUp, objectiveEvent, acceptQuest, completeQuest } from './zone/quests.ts';
import { homeMs, hearthLeftMs, flightMarksOf, landed, ghostRunMs, rezBody, fallenMs } from './zone/trip.ts';
export { stepSeen, farDamage, HEARTH_JUMP, homeMs, innLeg, hearthLeftMs, walkHome, innLegOf, flightMarks, flightMarksOf, travelLeg, travelLegOf, legOf, riding, landed, ghostRoadMs, ghostRunMs, rezzer, rezBody, fallenMs, waitLeftMs, heroGhost } from './zone/trip.ts';
import { questTargets, skullFoe, skullBlock } from './zone/mobs.ts';
export { eligibleMobs, encounterWeight, typicalFoe, rareMobs, questTargets, skullFoe, skullBlock } from './zone/mobs.ts';
import { suggestZone, newOuting, zoneGroupInit } from './zone/track.ts';
export { suggestZone, rollNodes, nodeShare, rollTrack, stretchRange, stretchOuting, createZone, zoneGroupInit, zoneMate } from './zone/track.ts';

import { fightStart, revealPvp, frontTarget, pvpFlee, fightEnd, groupFell } from './zone/fight.ts';
export { foreseePack, roleOf, frontTarget } from './zone/fight.ts';
import { late } from './zone/late.ts';
import { stonesText, startInn, openShop, closeShop, innStep } from './zone/inn.ts';
export { townErrands, closeShop } from './zone/inn.ts';
import { restOrWait, queueShift, queueArrival, dropShift, beginCast, finishCast, startNode, startMeal } from './zone/cast.ts';
export { walkSkipped, eatBlock, eatRefusal, eatByHand } from './zone/cast.ts';
import { lootDone } from './zone/loot.ts';
export { corpseLoot, coinShare } from './zone/loot.ts';
import { startEvent, eventEnd, meetAdventurer } from './zone/events.ts';
export { foreseeStranger, startEvent, eventEnd } from './zone/events.ts';
import { zoneLeave, partnerQuest, declineInvite } from './zone/invite.ts';
export { zoneLeave, partnerQuest, acceptInvite, declineInvite, recruitOffer, dismissOffer } from './zone/invite.ts';
Object.assign(late, { stepDone, afterStep, markStep, setOff });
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



/* ---------- travel (world map): the flight ---------- */

/*
 * « Voyager ici » is WoW's flight, in phase 'travel', its five legs read from `z.t` alone (travelLeg, flightMarks):
 * `hearth`, the hearthstones home to the Town (inn.hearthMs); `town`, the street to the flight master's perch
 * (flight.townMs); `fly`, the flight on the side's flyer (travelMs / mountK; mount.ts flyerOf); `land`, the destination's
 * Town, where the hero's zone switches (landing) and the Town window opens every time (its errands; the sim waits while
 * it is open); `back`, the walk into the zone (inn.walkMs / mountK). No fee, no errands at the departure, no `inn` event
 * (the offline report counts those as outings). A trip asked during the night leaves from the inn's door at dawn.
 */

/**
 * « Voyager ici » on the world map. The trip starts after the current fight (or rest, or night), as a flight from the
 * Town. Refused in a dungeon, while teleporting, and to the zone the hero is headed for. Once landed (at the
 * destination's Town, or walking into the zone), another zone flies again from this Town; on the way there, the flight
 * changes its destination, but not back to the zone left behind.
 */
export function travelTo(g: Game, zoneId: string): boolean {
  const z = g.zone;
  const zd = zoneById(g.content, zoneId);
  if (!zd || g.mode !== 'zone' || g.queue?.phase === 'go') return false;
  if (z.phase === 'travel') {
    if (landed(g)) {
      // Already here; else the Town window shuts and the group goes back to the flight master's perch.
      if (zoneId === g.player.zone) return false;
      closeShop(g);
      z.travel = { to: zoneId };
      z.t = flightMarksOf(g).town;
      z.shopDone = false;
      g.say(`Tu repars : direction ${zd.name}.`, 'dim');
      g.touch('tracker', 'inventory', 'save');
      return true;
    }
    if (zoneId === z.travel?.to) return false;
    // The hearthstones are cast: the flight goes somewhere, and `to` the hero's own zone would read as landed.
    if (zoneId === g.player.zone) {
      g.say(`Tu es déjà en route pour ${zoneById(g.content, z.travel!.to)!.name} : attends d’atterrir.`, 'dim');
      return false;
    }
    z.travel = { to: zoneId };
    g.say(`Tu changes de route : direction ${zd.name}.`, 'dim');
    g.touch('tracker', 'save');
    return true;
  }
  if (zoneId === g.player.zone) {
    if (!z.travel) return false;
    z.travel = null;
    g.say('Tu restes où tu es.', 'dim');
    g.touch('tracker', 'save');
    return true;
  }
  // Saved at once, like the flight as it sets off (setOff): a page closed without its last save still comes back with
  // the trip, not on the road it left.
  z.travel = { to: zoneId };
  if (z.phase !== 'wait') g.say(`Tu prendras le vol pour ${zd.name} dès que possible.`, 'dim');
  g.touch('tracker', 'save');
  return true;
}

/**
 * The flight sets off: by hearthstone to the Town, then to the flight master; `fromTown`, a trip asked during the
 * night, from the inn's door at dawn (the Town leg at flight.fromTownAt, past the landing flash).
 */
function setOff(g: Game, fromTown = false): void {
  const z = g.zone;
  dropShift(g);
  const F = Z.flight;
  const auto = !!z.travel!.auto;
  const to = zoneById(g.content, z.travel!.to)!;
  if (z.invite) {
    g.say(`Tu déclines l’invitation de ${z.invite.mate.name} : tu pars.`, 'faint');
    z.invite = null;
  }
  g.group.filter((m) => m.temp).forEach((m) => zoneLeave(g, m, 'reste ici. « Bonne route ! »'));
  stat(g, 'flights');
  z.phase = 'travel';
  // From the Town's door (a night asked): no stone, no walk. Else the Hearthstone takes the group to the Town and its hour starts; on its
  // cooldown the group walks home along the road first (the inn's way home on foot: the road walked out, homeWalkMs).
  const walked = !fromTown && hearthLeftMs(g) > 0;
  z.walk = walked ? homeWalkMs(g) : 0;
  if (!fromTown && !walked) g.player.hearthCd = g.content.hearthstone.cooldownMs;
  z.t = fromTown ? flightMarksOf(g).town + F.fromTownAt * F.townMs : 0;
  z.hearth = false;
  z.rezzed = false;
  // A quest in hand stays undone: it comes back next time here.
  z.task = null;
  // The destination's errands are still to come.
  z.shopDone = false;
  z.meal = noMeal();
  const band = `niveau ${to.minLevel} à ${to.maxLevel}`;
  const stones = walked ? `${g.group.length > 1 ? 'le groupe rentre' : 'tu rentres'} à pied (pierre de foyer prête dans ${Math.ceil(hearthLeftMs(g) / 60_000)} min)` : stonesText(g);
  g.say(
    fromTown ? `Bien reposé, ${g.group.length > 1 ? 'le groupe rejoint' : 'tu rejoins'} le maître de vol : direction ${to.name} (${band}).`
    : auto ? `${g.zoneDef().name} est trop facile pour toi : ${stones} pour rejoindre le maître de vol, direction ${to.name} (${band}).`
    : `${cap(stones)} pour rejoindre le maître de vol : direction ${to.name} (${band}).`,
    'gold',
  );
  g.emit({ type: 'travel', to: to.id });
  g.touch('party', 'pops', 'tracker', 'inventory', 'save');
}

/** At the flight master's perch: the flyer takes off (the `fly` leg). */
function takeOff(g: Game): void {
  const to = zoneById(g.content, g.zone.travel!.to)!;
  g.say(`${g.group.length > 1 ? 'Le groupe s’envole' : 'Tu t’envoles'} vers ${to.name} à dos de ${flyerName(g)}.`, 'faint');
  g.touch('tracker');
}

/**
 * The flight lands at the destination's Town (the `land` leg): the hero's zone switches and a new outing is rolled
 * there; `z.travel` stays until the walk into the zone ends (landed).
 */
function landing(g: Game): void {
  const to = g.zone.travel!.to;
  g.player.zone = to;
  newOuting(g);
  const zd = g.zoneDef();
  const [done, all] = zoneProgress(g, zd);
  const wait = questsOpen(g, zd).length ? null : questsWaitFor(g, zd);
  const rep = questsOpen(g, zd).length ? null : questsWaitRep(g, zd);
  const quests = !questsLeft(g, zd).length ? 'Tu as déjà fait toutes ses quêtes.' : wait ? `Ses prochaines quêtes demandent le niveau ${wait}.` : rep ? `Ses prochaines quêtes demandent ${rep}.` : done ? `Quêtes faites ici : ${done}/${all}.` : `${all} quêtes t’attendent.`;
  g.say(`Tu arrives : ${zd.name}. ${quests}`, 'gold');
  g.emit({ type: 'arrivedZone', zone: to });
  g.touch('zone', 'tracker', 'save', 'hud');
}

/** The walk into the zone is over: on the road, the trip done (the hearthstone usable again). */
function travelEnd(g: Game): void {
  const z = g.zone;
  z.travel = null;
  z.walk = 0;
  z.phase = 'wait';
  z.t = 0;
  g.touch('tracker', 'save', 'inventory');
}

/** The trip done at once (back from a dungeon: zoneReset): landed there if the flight hadn't, and on the road. */
function arrive(g: Game): void {
  if (!landed(g)) landing(g);
  travelEnd(g);
}

/** A tick of the flight (phase 'travel', the Town window shut): its legs' marks crossed. */
function travelStep(g: Game, dt: number): void {
  const z = g.zone;
  const F = Z.flight;
  const M = flightMarksOf(g);
  // The road rests you too, and the flight.
  const base = (dt / 1000) * Z.rest.perSecond;
  g.group.forEach((m) => {
    m.hp = Math.min(100, m.hp + base);
    m.mana = Math.min(100, m.mana + base);
  });
  petHeal(g, base);
  if (z.t >= M.fly && z.t - dt < M.fly) takeOff(g);
  // Not on a crossing: a resumed save and the dawn's shortcut start past marks.
  if (!landed(g) && z.t >= M.land) landing(g);
  if (landed(g) && !z.shopDone && z.t >= M.land + F.landMs * F.shopAt) {
    openShop(g, true);
    return;
  }
  if (z.t >= M.end) travelEnd(g);
}

/** « Voyager quand la zone devient trop facile » (the world map). */
export function setAutoTravel(g: Game, on: boolean): void {
  g.settings.autoTravel = on;
  g.touch('save', 'tracker');
}

/**
 * With « Voyager quand la zone devient trop facile », a hero over the zone's band or with no quest left open here, idle on
 * the road (between two steps, no trip asked, not on the way to a dungeon), sets off by themselves for the zone that suits them.
 */
function autoTravel(g: Game): void {
  const z = g.zone;
  if (!g.settings.autoTravel || z.phase !== 'wait' || z.travel || g.mode !== 'zone' || g.queue?.phase === 'go') return;
  // The question changes nothing: the hero's key for the fights' estimates is built once for all of it (road.ts heroKeyPinned).
  const to = memoTravel(g, () => heroKeyPinned(g, () => autoTravelTo(g)));
  if (to) z.travel = { to, auto: true };
}

/** Where autoTravel sends the hero now, or null: a question only, nothing in the game changes. */
function autoTravelTo(g: Game): string | null {
  const zd = g.zoneDef();
  // A broke hero (broken gear, nothing to pay the Forge): the usual rule waits, they go where they can earn it back (poor).
  if (poor(g)) return easierZone(g)?.id ?? null;
  // Over the band: the zone that suits them. Within it, but with no quest open to them left here (the dump's chains and sides
  // leave some zones empty for a hero): a zone of their level that has some, never the other side's.
  const L = g.player.level;
  const over = L > zd.maxLevel;
  // Within the band with a quest ready here, nobody sets off: the zone that suits them isn't asked. It lists the quests of
  // every zone of the band, and this runs every tick of a walk (the balance climb spent 90 % of its time there, issue #170).
  const ready = !over && questsAnyReady(g, zd);
  if (ready) return null;
  // Dry here and within the band: they leave only for another zone of the band, not the other side's, with a quest ready. When
  // there is none, suggestZone's answer can't send them anywhere: it isn't asked.
  if (!over && !g.content.zones.some((z) => z.id !== zd.id && z.minLevel <= L && L <= z.maxLevel && territory(g, z) !== 'enemy' && questsAnyReady(g, z))) return null;
  const next = suggestZone(g);
  if (next.id === g.player.zone) return null;
  const dry = !ready && next.minLevel <= L && L <= next.maxLevel && territory(g, next) !== 'enemy' && questsReady(g, next).length > 0;
  return over || dry ? next.id : null;
}

/**
 * The hero is broke (issue #66): a worn piece is broken (no durability left: it counts for nothing) and their gold plus the junk
 * they carry falls short of the Forge's bill. Read from the state each time, nothing saved: the night's repair, a sale or a
 * quest reward ends it.
 */
export function poor(g: Game): boolean {
  const p = g.player;
  return SLOTS.some((k) => broken(p.equipment[k])) && purse(g) < repairBill(g);
}

/**
 * The zone a broke hero goes to: the one suggestZone picks for a level five lower (never under 1), when it is not the zone they
 * are in and its band lies lower than this one's. Null when there is none.
 */
function easierZone(g: Game): ZoneDef | null {
  const zd = g.zoneDef();
  const next = suggestZone(g, Math.max(1, g.player.level - CONFIG.repair.poorLevels));
  return next.id !== zd.id && bandMid(next) < bandMid(zd) ? next : null;
}

/** The spells of poverty the hero was told of (not saved: a reload says it again, once). */
const poorSaid = new WeakSet<Game>();

/**
 * Without « Voyager quand la zone devient trop facile », a broke hero is told once, per spell of poverty, that an easier zone
 * would help (with it, autoTravel sends them there). The spell ends when they are not broke any more.
 */
function poorLine(g: Game): void {
  if (g.settings.autoTravel) return;
  if (!poor(g)) return void poorSaid.delete(g);
  if (poorSaid.has(g) || g.zone.phase !== 'wait') return;
  const to = easierZone(g);
  if (!to) return;
  poorSaid.add(g);
  g.say(`Ton équipement est cassé et tu n’as pas de quoi le réparer : une zone plus facile (${to.name}) t’aiderait à te refaire.`, 'orange');
}

/* ---------- the hearthstone (the bag) ---------- */

/**
 * The hearthstone: the group goes back to the inn once the current fight (event, resurrection) is
 * over; the outing ends there. Used again before that, it is put away. Refused in a dungeon, on the
 * way to the inn or to another zone.
 */
export function useHearth(g: Game): boolean {
  const no = hearthBlocked(g);
  if (no) {
    g.say(no, 'red');
    return false;
  }
  return askHome(g);
}

/** The group goes home once the current fight is over (or puts the stone away): the hearthstone's own flag, whatever its cooldown (on cooldown the trip is on foot). */
function askHome(g: Game): boolean {
  const z = g.zone;
  z.hearth = !z.hearth;
  g.touch('tracker', 'inventory');
  if (!z.hearth) g.say('Tu ranges ta pierre de foyer.', 'faint');
  else if (z.phase === 'dead' || z.phase === 'fallen') g.say(`Tu utiliseras ta pierre de foyer dès que tu seras ressuscité.`, 'dim');
  else if (z.phase === 'come' || z.phase === 'fight' || z.phase === 'die') g.say(`Tu utiliseras ta pierre de foyer après ce combat.`, 'dim');
  else if (z.phase === 'event' || z.phase === 'loot') g.say(`Tu utiliseras ta pierre de foyer dans un instant.`, 'dim');
  return true;
}

/**
 * « Aller aux écuries » and the like (the `goTown` command, the absence summary's goals, sim/goals.ts): home by hearthstone, and the
 * Town window opens on that tab. With the hearthstone blocked (already at the inn, on a flight), the next night or landing opens it.
 * Refused with the window already open (the UI shows the tab itself) or in a dungeon.
 */
export function goTown(g: Game, tab: TownPage): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.shop || !TOWN_PAGES.includes(tab)) return false;
  z.townAsk = tab;
  if (!z.hearth && !homeBlocked(g)) askHome(g);
  return true;
}

/**
 * Why the hearthstone can't be cast by hand right now (in a dungeon, on the way to the inn or to another zone, or still on its
 * hour's cooldown: « Ta pierre de foyer n'est pas prête (23 min). », minutes rounded up), or null.
 */
export function hearthBlocked(g: Game): string | null {
  const no = homeBlocked(g);
  if (no) return no;
  const left = hearthLeftMs(g);
  return left > 0 ? `Ta pierre de foyer n’est pas prête (${Math.ceil(left / 60_000)} min).` : null;
}

/** Why the group can't go home right now (in a dungeon, already at the inn, on a flight), or null: on cooldown it goes on foot. */
function homeBlocked(g: Game): string | null {
  const z = g.zone;
  if (g.mode !== 'zone' || g.queue?.phase === 'go') return 'Ta pierre de foyer ne marche pas ici.';
  if (z.phase === 'inn') return `Tu es déjà à ${innOf(g.zoneDef())}.`;
  if (z.phase === 'travel' || z.travel) return 'Tu es en route pour une autre zone.';
  return null;
}

/**
 * « Rentrer quand le sac est plein »: no slot left, and junk in it for the innkeeper. A bag full of what the
 * hero keeps stays out of it: the inn wouldn't empty it, and the group would go home after every fight.
 */
export function homeFull(g: Game): boolean {
  const p = g.player;
  return p.hearthWhenFull && bagFull(g) && p.bag.some((it) => isJunk(g, it)) && !homeBlocked(g);
}

/**
 * « Réparer automatiquement chaque nuit » also takes worn gear home before it breaks (an item under
 * CONFIG.repair.homeBelow: dungeon after dungeon, the nights at the Town are skipped): by hearthstone, once the gold and
 * the junk for the innkeeper pay the Forge's bill. Short of it, the group hunts on: it would go home after every fight.
 */
export function homeWorn(g: Game): boolean {
  const p = g.player;
  if (!p.autoRepair || homeBlocked(g)) return false;
  if (!SLOTS.some((k) => { const it = p.equipment[k]; return !!it && hasDurability(it) && durOf(it) < CONFIG.repair.homeBelow; })) return false;
  return purse(g) >= repairBill(g);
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
