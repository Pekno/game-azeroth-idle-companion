import { tr } from '../../i18n/index.ts';
import { zoneById } from '../../content/index.ts';
import { type ZoneDef } from '../../content/types.ts';
import type { TravelRoute, TripMeet } from './types.ts';
import { meetAlong, packOf } from './spawns.ts';
import { fightStart, wouldPull } from './fight.ts';
import { held } from './tripfight.ts';
import { CONFIG } from '../config.ts';
import { stat } from '../stats.ts';
import type { Game } from '../game.ts';
import { repairBill } from '../forge.ts';
import { bandMid } from '../levels.ts';
import { questsOpen, questsWaitFor, questsWaitRep, questsLeft, zoneProgress } from '../quests.ts';
import { basePace, planWork } from './plan.ts';
import { flyerName, homeWalkMs } from '../mount.ts';
import { goHome, homeWalk, townNameOf } from './walk.ts';
import { money } from '../text.ts';
import { bagFull, isJunk } from '../player.ts';
import { broken, durOf, hasDurability } from '../scale.ts';
import { petHeal } from '../pet.ts';
import { heroKeyPinned, noMeal } from '../road.ts';
import { SLOTS } from '../types.ts';
import { cap, purse } from './quests.ts';
import { hearthLeftMs, flightMarks, flightMarksOf, homeMs, landed, travelRoute } from './trip.ts';
import { learnNode, payFare } from './discover.ts';
import { noteDecision, noteGuard, noteTravel } from './walk.ts';
import { suggestZone, newOuting } from './track.ts';
import { dropShift } from './cast.ts';
import { zoneLeave } from './invite.ts';
import { applyOrder, endOrder } from './order.ts';
import { stonesText, openShop, closeShop } from './inn.ts';
import { TOWN_PAGES, type TownPage } from './types.ts';

const Z = CONFIG.zone;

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
  // Held for a fight on the way: the trip is not changed until it goes on.
  if (held(g)) return false;
  if (z.phase === 'travel') {
    if (landed(g)) {
      // Already here; else the Town window shuts and the group goes back to the flight master's perch.
      if (zoneId === g.player.zone) return false;
      closeShop(g);
      z.t = flightMarksOf(g).town;
      z.travel = { to: zoneId };
      // The route is planned from here, the Town the hero stands in, for the clock of now.
      travelRoute(g);
      z.shopDone = false;
      g.say(tr`Tu repars : direction ${zd.name}.`, 'dim');
      g.touch('tracker', 'inventory', 'save');
      return true;
    }
    if (zoneId === z.travel?.to) return false;
    // The hearthstones are cast: the flight goes somewhere, and `to` the hero's own zone would read as landed.
    if (zoneId === g.player.zone) {
      g.say(tr`Tu es déjà en route pour ${zoneById(g.content, z.travel!.to)!.name} : attends d’atterrir.`, 'dim');
      return false;
    }
    // In the air (or on the road, or at sea) the way is flown: the hero can change it only before he takes off.
    if (z.t >= flightMarksOf(g).fly) {
      g.say(tr`Tu es déjà en route pour ${zoneById(g.content, z.travel!.to)!.name} : attends d’arriver.`, 'dim');
      return false;
    }
    z.travel = { to: zoneId };
    travelRoute(g);
    g.say(tr`Tu changes de route : direction ${zd.name}.`, 'dim');
    g.touch('tracker', 'save');
    return true;
  }
  if (zoneId === g.player.zone) {
    if (!z.travel) return false;
    z.travel = null;
    // The trip an order for another zone waited on is cancelled: the order goes with it.
    if (g.player.mapOrder && g.player.mapOrder.zone !== g.player.zone) endOrder(g, 'cancel');
    g.say(tr('Tu restes où tu es.'), 'dim');
    g.touch('tracker', 'save');
    return true;
  }
  // Saved at once, like the flight as it sets off (setOff): a page closed without its last save still comes back with
  // the trip, not on the road it left.
  z.travel = { to: zoneId };
  if (z.phase !== 'wait') g.say(tr`Tu prendras le vol pour ${zd.name} dès que possible.`, 'dim');
  g.touch('tracker', 'save');
  return true;
}

/**
 * The flight sets off: by hearthstone to the Town, then to the flight master; `fromTown`, a trip asked during the
 * night, from the inn's door at dawn (the Town leg at flight.fromTownAt, past the landing flash).
 */
export function setOff(g: Game, fromTown = false): void {
  const z = g.zone;
  dropShift(g);
  const F = Z.flight;
  const auto = !!z.travel!.auto;
  const to = zoneById(g.content, z.travel!.to)!;
  if (z.invite) {
    g.say(tr`Tu déclines l’invitation de ${z.invite.mate.name} : tu pars.`, 'faint');
    z.invite = null;
  }
  g.group.filter((m) => m.temp).forEach((m) => zoneLeave(g, m, tr('reste ici. « Bonne route ! »')));
  stat(g, 'flights');
  z.phase = 'travel';
  // From the Town's door (a night asked): no stone, no walk. Else the Hearthstone takes the group to the Town and its hour starts; on its
  // cooldown the group walks home along the road first (the inn's way home on foot: the road walked out, homeWalkMs).
  const walked = !fromTown && hearthLeftMs(g) > 0;
  z.walk = walked ? homeWalk(g, homeWalkMs(g)) : 0;
  goHome(g, walked ? 'flight' : 'flight-stone');
  if (!fromTown && !walked) g.player.hearthCd = g.content.hearthstone.cooldownMs;
  z.t = fromTown ? flightMarks(0, 0, homeMs(z)).town + F.fromTownAt * F.townMs : 0;
  // The way between the two Towns, priced now for the clock it will be flown at (issue #339, step 2): the legs, their time and the fare, saved with the trip.
  delete z.travel!.route;
  const route = travelRoute(g);
  if (route) noteTravel(g, route);
  // What the walks will meet (nothing is played yet): runtime, rebuilt lazily by `meetsOf` after a load.
  z.travel!.meets = route ? tripMeets(g, route) : null;
  z.hearth = false;
  z.rezzed = false;
  // The quests of the log stay in it (they come back next time here); none is being worked.
  z.task = null;
  // The destination's errands are still to come.
  z.shopDone = false;
  z.meal = noMeal();
  const band = tr`niveau ${to.minLevel} à ${to.maxLevel}`;
  const stones = walked ? tr`${g.group.length > 1 ? tr('le groupe rentre') : tr('tu rentres')} à pied (pierre de foyer prête dans ${Math.ceil(hearthLeftMs(g) / 60_000)} min)` : stonesText(g);
  // What the planner said (`go`: a zone pays more; `leave`: no work left here, « trop facile » only when its monsters pay nothing any more, #631) and the way the route takes first (a flight master, the boat's or the zeppelin's dock).
  const left = basePace(g, g.zoneDef()) > 0 ? tr`Plus de quête pour toi à ${g.zoneDef().name}` : tr`${g.zoneDef().name} est trop facile pour toi`;
  const why = g.zone.lastPlan?.why === 'leave' ? left : tr`Une meilleure zone t’attend ailleurs que ${g.zoneDef().name}`;
  const first = route?.legs.find((l) => l.kind !== 'walk' && l.kind !== 'wait');
  // No route is the flat flight (`takeOff`); only a route that has no ride and no flight leg is a walk.
  const gate = route && !first ? tr('partir à pied') : tr`rejoindre ${first?.kind === 'ride' ? (first.by === 'zeppelin' ? tr('le zeppelin') : tr('le bateau')) : tr('le maître de vol')}`;
  g.say(
    fromTown ? tr`Bien reposé, ${g.group.length > 1 ? tr('le groupe rejoint') : tr('tu rejoins')} le maître de vol : direction ${to.name} (${band}).`
    : auto ? tr`${why} : ${stones} pour ${gate}, direction ${to.name} (${band}).`
    : tr`${cap(stones)} pour ${gate} : direction ${to.name} (${band}).`,
    'gold',
  );
  // A zone change with no route (a world with no flights) is still a change: the event carries the route's counts only when there is one.
  g.emit({
    type: 'travel',
    to: to.id,
    ...(route ? { route: { ms: route.ms, flights: route.legs.filter((l) => l.kind === 'fly').length, boats: route.legs.filter((l) => l.kind === 'ride').length, walkedFor: !!route.walkedFor } } : {}),
  });
  g.touch('party', 'pops', 'tracker', 'inventory', 'save');
}

/** At the flight master's perch: the flyer takes off (the `fly` leg). */
export function takeOff(g: Game): void {
  const to = zoneById(g.content, g.zone.travel!.to)!;
  const route = travelRoute(g);
  const many = g.group.length > 1;
  if (!route) g.say(tr`${many ? tr('Le groupe s’envole') : tr('Tu t’envoles')} vers ${to.name} à dos de ${flyerName(g)}.`, 'faint');
  else {
    // The fare is paid as the flyer takes off, once (a reload past it does not pay again); a hero who could not pay it was given a way on foot (`walkedFor`).
    if (!route.paid) {
      route.paid = true;
      payFare(g, route.fare);
    }
    g.say(routeLine(g, route, to), 'faint');
  }
  g.touch('tracker', 'save');
}

/** The minutes of a route, as the chat says them (« 3 min 20 s »). */
const minutes = (ms: number): string => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s >= 60 ? tr`${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`;
};

/** What the hero sets off on, in the chat: the legs in order, the time and the fare (the names of Classic's masters and docks stay English). */
export function routeLine(g: Game, route: TravelRoute, to: ZoneDef): string {
  const say = route.legs.filter((l) => l.kind !== 'wait').map((l) => {
    if (l.kind === 'fly') return tr`vol ${l.from} → ${l.to}`;
    if (l.kind === 'ride') return `${l.by === 'zeppelin' ? tr('zeppelin') : tr('bateau')} ${l.from} → ${l.to}`;
    return tr`à pied jusqu’à ${l.to}`;
  });
  const wait = route.legs.filter((l) => l.kind === 'wait').reduce((s, l) => s + l.ms, 0);
  return tr`${g.group.length > 1 ? tr('Le groupe part') : tr('Tu pars')} pour ${to.name} : ${say.join(', ') || tr('à pied')} (${minutes(route.ms)}${wait >= 5000 ? tr`, dont ${minutes(wait)} d’attente au quai` : ''}${route.fare ? `, ${money(route.fare)}` : ''}).`;
}

/**
 * The flight lands at the destination's Town (the `land` leg): the hero's zone switches and a new outing is rolled
 * there; `z.travel` stays until the walk into the zone ends (landed).
 */
export function landing(g: Game): void {
  const to = g.zone.travel!.to;
  g.player.zone = to;
  newOuting(g);
  // He came for the work that stands here: the planner is asked again when the work asks (a hand-in, a level, the outing's end), not on the quay. Asked there it prices the work left here from where he stands and
  // the work elsewhere from its Town, and two zones with a little work each traded him back and forth across the sea (a trace of seed 3: 1,785 zone changes, 47 hours without a quest).
  if (g.zone.decide) noteGuard(g, 'guardLanding');
  g.zone.decide = false;
  const zd = g.zoneDef();
  // Landing teaches nothing (#494/#500): the masters a walk passed on the way are learned, the zone's own when he walks past them.
  for (const id of g.zone.travel?.route?.legs.flatMap((l) => l.learn ?? []) ?? []) learnNode(g, id);
  const [done, all] = zoneProgress(g, zd);
  const wait = questsOpen(g, zd).length ? null : questsWaitFor(g, zd);
  const rep = questsOpen(g, zd).length ? null : questsWaitRep(g, zd);
  const quests = !questsLeft(g, zd).length ? tr('Tu as déjà fait toutes ses quêtes.') : wait ? tr`Ses prochaines quêtes demandent le niveau ${wait}.` : rep ? tr`Ses prochaines quêtes demandent ${rep}.` : done ? tr`Quêtes faites ici : ${done}/${all}.` : tr`${all} quêtes t’attendent.`;
  g.say(tr`Tu arrives : ${zd.name}. ${quests}`, 'gold');
  g.emit({ type: 'arrivedZone', zone: to });
  applyOrder(g, 'new');
  g.touch('zone', 'tracker', 'save', 'hud');
}

/**
 * What a trip's walks will meet: for each walk leg of the route that carries `pieces` (a walk across a border, `cross.ts`), the packs `meetAlong` finds along each piece in that piece's zone, each with the
 * trip's mark (ms from its start, `ZoneState.t`) where it is met: the leg's start (the flight's mark plus the legs before it) plus the share of the leg's time walked up to the place nearest the pack.
 * Read with the hero's level and the zones' state of now. Never draws, never writes (a trip's fights are not played yet).
 */
export function tripMeets(g: Game, route: TravelRoute): TripMeet[] {
  const out: TripMeet[] = [];
  let start = flightMarksOf(g).fly;
  for (const leg of route.legs) {
    if (leg.kind === 'walk' && leg.pieces?.length && leg.ms > 0) {
      const lens = leg.pieces.map((pc) => pc.pts.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - pc.pts[i - 1][0], q[1] - pc.pts[i - 1][1]) : 0), 0));
      const total = lens.reduce((s, v) => s + v, 0);
      let before = 0;
      leg.pieces.forEach((pc, k) => {
        for (const m of meetAlong(g, pc.pts, undefined, pc.zone)) {
          const walked = before + m.along;
          out.push({ zone: pc.zone, points: m.pack.map((q) => q.i), at: Math.round(start + (total > 0 ? (walked / total) * leg.ms : 0)) });
        }
        before += lens[k];
      });
    }
    start += leg.ms;
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The trip's meets, built at its start and rebuilt when null (after a load: `z.travel.meets` is runtime). Empty with no trip or no route. */
export function meetsOf(g: Game): TripMeet[] {
  const t = g.zone.travel;
  const route = travelRoute(g);
  if (!t || !route) return [];
  return (t.meets ??= tripMeets(g, route));
}

/** The walk into the zone is over: on the road, the trip done (the hearthstone usable again). */
export function travelEnd(g: Game): void {
  const z = g.zone;
  z.travel = null;
  z.walk = 0;
  z.phase = 'wait';
  z.t = 0;
  g.touch('tracker', 'save', 'inventory');
}

/** A tick of the flight (phase 'travel', the Town window shut): its legs' marks crossed. */
export function travelStep(g: Game, dt: number): void {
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
  if (z.t >= M.end) return travelEnd(g);
  tripFight(g);
}

/**
 * A trip's walks cross ground with monsters on it (`meetsOf`): when `z.t` reaches the mark of a pack still up, the trip holds (`travel.paused`) and the pack is fought where the group stands, by the zone's own
 * phases; `resumeTrip` (tripfight.ts) puts the trip back at the same `z.t` once the fight is over, a death included. The packs are read as they stand now: one killed since the route was priced is not fought.
 * A pack the group would not pull (fight.ts `wouldPull`) and one that killed the hero on this trip (`travel.passed`, runtime) are gone around: the trip goes on.
 */
function tripFight(g: Game): void {
  const z = g.zone;
  const t = z.travel;
  if (!t || t.paused !== undefined) return;
  for (const m of meetsOf(g)) {
    if (m.at > z.t) break;
    const pack = packOf(g, m.zone, m.points);
    if (!pack.length || t.passed?.has(pack[0].point)) continue;
    if (!wouldPull(g, pack)) {
      (t.passed ??= new Set()).add(pack[0].point);
      continue;
    }
    t.paused = z.t;
    t.fight = { kind: 'fight', met: true, point: pack[0].point, pack };
    dropShift(g);
    z.phase = 'come';
    z.t = 0;
    z.mobX = Z.pace.mobStartX;
    fightStart(g);
    g.touch('tracker');
    return;
  }
}

/** « Voyager automatiquement vers la meilleure zone » (the world map). */
export function setAutoTravel(g: Game, on: boolean): void {
  g.settings.autoTravel = on;
  g.touch('save', 'tracker');
}

/**
 * With « Voyager automatiquement vers la meilleure zone », a hero over the zone's band or with no quest left open here, idle on
 * the road (between two steps, no trip asked, not on the way to a dungeon), sets off by themselves for the zone that suits them.
 */
export function autoTravel(g: Game): void {
  const z = g.zone;
  if (!g.settings.autoTravel || z.phase !== 'wait' || z.travel || g.mode !== 'zone' || g.queue?.phase === 'go') return;
  // Asked at a decision point only (`ZoneState.decide`), and never per tick: the planner ranks every zone (plan.ts).
  if (!z.decide) return;
  z.decide = false;
  // An order pending in this zone holds the hero here (the planner's ban does not bind the player: the order is his).
  if (g.player.mapOrder?.zone === g.player.zone) return;
  const to = heroKeyPinned(g, () => autoTravelTo(g));
  if (to) z.travel = { to, auto: true };
}

/**
 * Where autoTravel sends the hero now, or null (he stays): the planner's answer (`plan.ts`: the zone where the XP an hour is highest, the way there in the cost). A question only, nothing in the game
 * changes (the plan is kept for the trace, `ZoneState.lastPlan`). A broke hero (broken gear, nothing to pay the Forge: `poor`) keeps the old way out, an easier zone to earn it back: the planner's worth is XP,
 * and what he lacks is gold; it is an override ahead of the planner, not one of its inputs.
 */
export function autoTravelTo(g: Game): string | null {
  if (poor(g)) return easierZone(g)?.id ?? null;
  const plan = planWork(g);
  noteDecision(g);
  g.zone.lastPlan = plan;
  return plan.zone.id === g.player.zone ? null : plan.zone.id;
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
export function easierZone(g: Game): ZoneDef | null {
  const zd = g.zoneDef();
  const next = suggestZone(g, Math.max(1, g.player.level - CONFIG.repair.poorLevels));
  return next.id !== zd.id && bandMid(next) < bandMid(zd) ? next : null;
}

/** The spells of poverty the hero was told of (not saved: a reload says it again, once). */
const poorSaid = new WeakSet<Game>();

/**
 * Without « Voyager automatiquement vers la meilleure zone », a broke hero is told once, per spell of poverty, that an easier zone
 * would help (with it, autoTravel sends them there). The spell ends when they are not broke any more.
 */
export function poorLine(g: Game): void {
  if (g.settings.autoTravel) return;
  if (!poor(g)) return void poorSaid.delete(g);
  if (poorSaid.has(g) || g.zone.phase !== 'wait') return;
  const to = easierZone(g);
  if (!to) return;
  poorSaid.add(g);
  g.say(tr`Ton équipement est cassé et tu n’as pas de quoi le réparer : une zone plus facile (${to.name}) t’aiderait à te refaire.`, 'orange');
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
export function askHome(g: Game): boolean {
  const z = g.zone;
  z.hearth = !z.hearth;
  g.touch('tracker', 'inventory');
  if (!z.hearth) g.say(tr('Tu ranges ta pierre de foyer.'), 'faint');
  else if (z.phase === 'dead' || z.phase === 'mourn' || z.phase === 'fallen') g.say(tr`Tu utiliseras ta pierre de foyer dès que tu seras ressuscité.`, 'dim');
  else if (z.phase === 'come' || z.phase === 'fight' || z.phase === 'die') g.say(tr`Tu utiliseras ta pierre de foyer après ce combat.`, 'dim');
  else if (z.phase === 'event' || z.phase === 'loot') g.say(tr`Tu utiliseras ta pierre de foyer dans un instant.`, 'dim');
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
  return left > 0 ? tr`Ta pierre de foyer n’est pas prête (${Math.ceil(left / 60_000)} min).` : null;
}

/** Why the group can't go home right now (in a dungeon, already at the inn, on a flight), or null: on cooldown it goes on foot. */
export function homeBlocked(g: Game): string | null {
  const z = g.zone;
  if (g.mode !== 'zone' || g.queue?.phase === 'go') return tr('Ta pierre de foyer ne marche pas ici.');
  if (z.phase === 'inn') return tr`Tu es déjà à ${townNameOf(g)}.`;
  if (z.phase === 'travel' || z.travel) return tr('Tu es en route pour une autre zone.');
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
 * `Player.wornBelow` (« équipement < », 0 is off; CONFIG.zone.route.wornBelow by default): dungeon after dungeon, the nights at the Town are skipped): by hearthstone, once the gold and
 * the junk for the innkeeper pay the Forge's bill. Short of it, the group hunts on: it would go home after every fight.
 */
export function homeWorn(g: Game): boolean {
  const p = g.player;
  if (!p.autoRepair || p.wornBelow <= 0 || homeBlocked(g)) return false;
  if (!SLOTS.some((k) => { const it = p.equipment[k]; return !!it && hasDurability(it) && durOf(it) < p.wornBelow; })) return false;
  return purse(g) >= repairBill(g);
}
