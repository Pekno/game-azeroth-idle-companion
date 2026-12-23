import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import type { Mate } from '../sim/types.ts';
import { roadK, stepWaitMs } from '../sim/mount.ts';
import { APPROACH_PX, arriveSteps, departSteps, type TowerStep } from './dock-tower.ts';
import { APPROACH_PX as PIER_APPROACH_PX, arriveSteps as pierArrive, departSteps as pierDepart, GLIDE_PX, type PierStep } from './dock-pier.ts';
import { approachK, ghostRoadMs, ghostRunMs, heroDock, heroGhost, heroRide, legOf, nightTown, routeNow, travelLegOf, heroRideAhead, heroSeg, heroWaterAhead, objectiveEvent, walkHome, walkSkipped, type DockView, type OutingNode, type ZoneEvent, type ZoneFight, type ZoneState } from '../sim/zone.ts';
import { POSE_FRAMES, type Pose } from './body.ts';
import type { FoeAct } from './combat.ts';
import { lyingFrame, type ActorSpec } from './actor.ts';
import { CORPSE_FADE_MS, CORPSE_MS, type FoeSpec } from './monsters.ts';
import { frameByDistance, frameByTime } from './clock.ts';
import { MONSTER_FRAMES, sheetClip, type SheetRef } from './sheet.ts';
import { liftOf, noLift, type LiftView } from './lift-ride.ts';
import { stopReach } from './road-water.ts';
import { mergeWater, type WaterSpan } from './road-shore.ts';
import { W } from './stage.ts';
import type { Sighted } from './road-ahead.ts';
import type { RoadPack } from './road-pack.ts';

/*
 * The group's walk along the road, for the zone scene and the outing bar: how far it has walked
 * (px on the path, which the scene's layers scroll by), how fast it goes, the step it has reached,
 * and what it left behind. View state only: it follows game time, touches no sim stream and is
 * never saved.
 *
 * The road goes by at the incoming monster's own speed, so a monster walking in (the sim's mobX)
 * stands still on the ground while the group walks up to it; the group stops at HALT_X, and the
 * monster covers the rest: its charge.
 */

const Z = CONFIG.zone;
const P = Z.pace;
/** The road's speed while the group walks (px per game ms): the monster's, see above. */
export const ROAD_SPEED = P.mobSpeed;
/** A stranger's stroll over the ground (px per game ms): half the road's pace. */
export const STROLL_SPEED = ROAD_SPEED / 2;
/** The monster's x on screen where the group stops walking and the monster charges. */
export const HALT_X = P.mobStopX + 50;
/** Of an event, the share during which a quest giver or a stranger walks up and the group goes to meet them. */
export const MEET = 0.3;
/**
 * Px walked per walk frame of the painted characters (the NPCs, a pair Classic lacks). A baked sheet has its own, the
 * clip's: `strideOf` for a character, `monsterClip(display, 'walk').px` for a creature (assets/sheets/timing.json).
 */
export const STRIDE_PX = 5;
/** Half the widest sprite left behind on the ground (a giver, the chest, a node, a stranger): it is dropped once this far past the left edge. A body fades by time (monsters.ts corpseAlpha). */
export const BEHIND_HALF_PX = 32;
/** A body this far off the left edge (px) is out of sight for good, whatever its clock. */
const OFF_LEFT = -100;
/** The speed's easing (game ms), and the longest game time a frame may walk (×8 at 50 ms frames); longer is a jump. */
export const EASE_MS = 100;
export const MAX_DT = 500;

/**
 * Something left lying or standing by the road, drawn at a fixed spot on the ground. A body keeps the game time it fell
 * at (its fall plays on, then it fades out: monsters.ts) and the fight it fell in (its loot sparkles while that pile is open).
 */
export type BehindWhat =
  | { kind: 'corpse'; spec: FoeSpec; fell: number; of: ZoneFight }
  /** An enemy player killed (lying, fading: no loot) or fled (`fled`: off to the right, fading, on their mount, as their beast or on foot; a pet in its own shape): `fell` is when. `leaving`: one of those who won a wipe, who walks off as the monsters do, without fading. */
  | { kind: 'body'; spec: ActorSpec; form?: FoeSpec; steed?: number; fell: number; fled?: boolean; leaving?: boolean }
  /** A monster still standing after a wipe: it walks off to the right from `from` (game ms). `i` offsets the pack's frames. */
  | { kind: 'leaver'; spec: FoeSpec; from: number; i: number }
  | { kind: 'giver'; spec: ActorSpec } | { kind: 'chest' } | { kind: 'node'; display: number }
  /** A stranger nobody followed, strolling off to the right on the ground from `from` (game ms), at `STROLL_SPEED`, until they are out of view. */
  | { kind: 'stranger'; spec: ActorSpec; from: number };

/**
 * A resource node on the road ahead, or the one being gathered, on its spot on the ground (render/road-nodes.ts): it
 * comes into view with the road, as a monster standing there does, and the group stops by it.
 */
export interface RoadNode extends Sighted {
  step: OutingNode;
  track: OutingNode[];
  display: number;
  /** Someone gathered it (or is gathering it): it vanishes once done, else it stays on the road. */
  gathered: boolean;
}

export interface Behind {
  what: BehindWhat;
  /** Its x on screen when it was left, and the road walked then. */
  x: number;
  at: number;
  feet: number;
}

export interface WalkView {
  /** Px walked on the path since the page opened. */
  x: number;
  /** Px walked by the last frame (≥ 0 on the way out; render/road-ahead.ts `sight`). */
  moved: number;
  /** The game ms of the last frame (0 on a jump). */
  dt: number;
  /** Current speed (px per game ms). */
  v: number;
  /** The game time of the last frame (-1: none yet). */
  at: number;
  /** The last step the group arrived at (its fight began, its visitor came, it died there). */
  reached: { track: OutingNode[]; k: number } | null;
  /**
   * The road walked when the current step began (the step before was done), and the walk to it skipped for the time
   * the group stood at a loot window (`skip`, px: sim zone.ts lootDone).
   */
  from: { track: OutingNode[]; k: number; x: number; skip: number } | null;
  /** The fight being walked into, and whether the group walked into it (a pull) or it came at them (an ambush). */
  fight: ZoneFight | null;
  pull: boolean;
  /** The group just stood at a loot window (and has not set off yet): its next fight is a pull all the same. */
  looted: boolean;
  /** Px the incoming monster has walked on the ground: its legs. */
  foe: number;
  behind: Behind[];
  /** The fight whose bodies are left behind already, and the event seen last frame. */
  left: ZoneFight | null;
  event: ZoneEvent | null;
  /** Where the quest giver stood last frame (render/events.ts giverX): they stay there once their frame closes. */
  giver: number;
  /** Who the quest giver was last frame (render/events.ts giverSpec): the one they leave behind. */
  giverSpec: ActorSpec | null;
  /** The resource nodes on the road ahead (and the one being gathered), and the one just emptied, vanishing on its spot since `at`. */
  nodes: RoadNode[];
  vanish: { display: number; gx: number; at: number } | null;
  /** The pack the walk leads to, on the road ahead (render/road-pack.ts). */
  pack: RoadPack | null;
  /** The road walked at which the group stands by the node it will gather (render/road-nodes.ts) or by the visitor it meets; null: the sim's pace alone. */
  stop: number | null;
  /** The visitor of the event under way, or the one the walk leads to (a quest giver, the ender, a stranger): where they stand on the ground (`gx`, their middle in the road's coordinates), placed on the road ahead (render/events.ts trackVisit). */
  visit: Visit | null;
  /** How far into the water the group is, 0 (on land) to 1 (swimming): eased, so that it sinks in and climbs out rather than pops (`SWIM_EASE_MS`). */
  swim: number;
  /** The road walked with the water held still under a pier (`x`: render/water.ts `held`) and the road of the last frame (NaN: none yet). */
  held: { x: number; road: number };
  /** The water's stretches along the road in road px (`x` units), kept by the view so that a shore scrolls in and out and stands still with the road (render/road-shore.ts). */
  water: WaterSpan[];
  /** The lift's stops and car on the road and the ride's phase (render/lift-ride.ts): the stop up the road before the ride, the car's way on it, the stop left behind after it. */
  lift: LiftView;
  /**
   * The dock and the crossing (#307): how present the sea is (a ship's: 0 to 1, eased), how far the group is on the deck (0 to 1, eased), the kind of the transport last at the dock and the sim's view of it now.
   * A zeppelin's tower (render/dock-tower.ts): the road walked at which it stands (`towerAt`, the group at its door; null: no tower), the dock it is, and its steps now
   * (null on the crossing, and off a zeppelin's dock). A ship's pier (render/dock-pier.ts, #489): the road walked at which the group stands at its end (`pierAt`; null: no pier),
   * whether it is the far one (`pierFar`: the group lands on it) and the dock's steps now (`pier`: null off a ship's dock).
   */
  dock: { deck: number; kind: 'ship' | 'zeppelin'; view: DockView | null; towerAt: number | null; tower: string; steps: TowerStep | null; pierAt: number | null; pierFar: boolean; pier: PierStep | null };
}

/** Who comes to the group: a quest giver (their offer too), a quest's ender (who walks onto the road, or comes up to the turn-in), a stranger. */
export type VisitKind = 'quest' | 'deliver' | 'turnin' | 'adventurer';
export type Visit = Sighted & {
  /** Their event: null while the walk to it is under way. */
  ev: ZoneEvent | null;
  step: OutingNode;
  kind: VisitKind;
  /** A stranger: who they are (the forecast, then the event's), and the ground spot where they stand once strolled up with the game time they arrive there (fixed once seen). */
  mate: Mate | null;
  arrive: { gx: number; at: number } | null;
  /** The forecast's memo: what it was made for, and when. */
  key: string;
  keyAt: number;
  /** An ender walking in from the edge to the group's stop: where they started on the ground, when, and for how long (game ms). */
  stroll: { gx0: number; t0: number; tm: number } | null;
  /** Road px added to the guess so that it never starts in sight (the sim's walk to them is shorter than the view is wide): the group walks the rest (`stop`). Null: not set yet. */
  pad: number | null;
};

export const newWalk = (): WalkView => ({ x: 0, moved: 0, dt: 0, v: 0, at: -1, reached: null, from: null, fight: null, pull: false, looted: false, foe: 0, behind: [], left: null, event: null, giver: 0, giverSpec: null, nodes: [], vanish: null, pack: null, stop: null, visit: null, swim: 0, held: { x: 0, road: NaN }, water: [], lift: noLift(), dock: { deck: 0, kind: 'ship', view: null, towerAt: null, tower: '', steps: null, pierAt: null, pierFar: false, pier: null } });

/** The group sinks into the water and climbs out of it in this many game ms. */
export const SWIM_EASE_MS = 220;
/** The group boards and steps off a zeppelin's deck in these game ms; the scenery's pace on a crossing, a share of the road's (#307). */
export const DOCK_EASE_MS = 400;
/** The zeppelin is in sight this long before it docks, sliding in (game ms). */
export const DOCK_ARRIVE_MS = 5000;
export const SAIL_K = { ship: 0.45, zeppelin: 1.1 } as const;
/** A tower or a pier this far behind on the road (px) is out of sight: forgotten. */
const TOWER_GONE_PX = 1000;

const toward = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * The road (px) the hero's ghost still has to run before it reaches the body: the road walked out (`ghostRoadMs`, in ms of
 * a walk on foot) at the road's speed, less the share of the run done (`zone.t` over `ghostRunMs`). The distance is the same
 * with a racial or a mount, only the time shrinks, so the scroll goes faster in the same ratio. 0 when the hero is no ghost.
 */
export function ghostBackPx(g: Game): number {
  if (!heroGhost(g)) return 0;
  return ghostRoadMs(g) * ROAD_SPEED * (1 - clamp01(g.zone.t / ghostRunMs(g)));
}

/**
 * A visitor who walks up to the group (the group goes to meet them). The giver's frame and the reward frame (`offer`,
 * `turnin`) aren't: the group stands, the step reached.
 */
const visitor = (ev: ZoneEvent | null) => !!ev && (ev.kind === 'quest' || ev.kind === 'adventurer' || ev.kind === 'deliver');

/**
 * The road's pace between two steps, as a share of ROAD_SPEED (the walk on foot): the mount's or the road spell's `roadK`; in the water the swim's (the group is on foot and
 * swims at Classic's 4.72 yards a second whatever it rides: sim/mount.ts), the scenery slower than the run; on a lift's car nothing (the car carries the group, the road stands).
 */
export function waitK(g: Game): number {
  // At a dock the road stands; on a crossing the scenery slides by, slower under a ship than under a zeppelin (#307).
  const dock = heroDock(g);
  if (dock) return dock.phase === 'sailing' ? SAIL_K[dock.kind] : 0;
  const seg = heroSeg(g);
  if (seg === 'water') return Z.walk.swimYps / P.runYps;
  if (seg === 'ride' && heroRide(g)) return 0;
  return roadK(g);
}

/** How fast the road should go by now. */
export function targetSpeed(g: Game, w: WalkView): number {
  if (g.mode !== 'zone') return 0;
  const z = g.zone;
  switch (z.phase) {
    // On a mount or with a road spell (Travel Form, the Cheetah), the road between two steps goes by faster (and the walk is shorter: mount.ts roadK, stepWaitMs).
    // A cast out of a fight (phase 'cast') stands still, like the other phases. The
    // flight to another zone stands still: the hearthstone is cast on the spot, and the walk into the new zone is
    // drawn from game time (render/zone-scene.ts), like the walk back from the inn.
    case 'wait':
      return ROAD_SPEED * waitK(g);
    case 'come':
      // (A stealthed rogue walks up slower: posture.ts approachK.)
      return w.pull && z.mobX > HALT_X ? ROAD_SPEED * approachK(g) : 0;
    case 'event':
      // The ender of a turn-in walks up to the group, which walks on to meet them.
      return (visitor(z.event) && z.t < z.event!.dur * MEET) || (z.event?.kind === 'turnin' && w.stop !== null && w.stop - w.x > STOP_PX) ? ROAD_SPEED : 0;
    // The hearthstone on its cooldown: the group walks the road back, the same pace as between two steps (negative: the road goes by the other way).
    case 'inn':
      // (The trip to a class trainer's town in the zone, issue #502, walks the road too: the way home's pace.)
      return walkHome(g) || (legOf(g)?.leg === 'train' && nightTown(g)?.zone === g.player.zone) ? -ROAD_SPEED * roadK(g) : 0;
    // A zone change's route (#339, step 2): the road goes by on a walk, at the dock it stands and under a crossing the scenery slides, as for a trip's own walk.
    case 'travel': {
      // The way to the town on foot (the stone on its cooldown, z.walk > 0): the road goes by the other way, as on the way home from the inn (#414).
      if (travelLegOf(g).leg === 'walk') return -ROAD_SPEED * roadK(g);
      const rn = routeNow(g);
      return rn && rn.leg.kind !== 'fly' ? ROAD_SPEED * waitK(g) : 0;
    }
    default:
      return 0;
  }
}

/** Has the group arrived at the current step: fighting there, met its visitor, died there? */
function arrived(z: ZoneState, w: WalkView): boolean {
  switch (z.phase) {
    case 'fight':
    case 'die':
    case 'dead':
    case 'mourn':
      return true;
    case 'come':
      return !w.pull || z.mobX <= HALT_X;
    case 'event':
      return !visitor(z.event) || z.t >= z.event!.dur * MEET;
    default:
      return false;
  }
}

/** One frame: the road walked since the last one, the step reached. */
export function stepWalk(w: WalkView, g: Game): void {
  const first = w.at < 0;
  const raw = first ? 0 : g.time - w.at;
  const dt = raw > 0 && raw <= MAX_DT ? raw : 0;
  w.at = g.time;
  w.dt = dt;
  const z = g.zone;
  // A jump (a dungeon, the page hidden a while): what was left on the road is far behind.
  const jumped = first || raw > MAX_DT || raw < 0;
  if (raw > MAX_DT || raw < 0) {
    w.behind.length = 0;
    w.left = z.fight;
    w.event = z.event;
    w.nodes.length = 0;
    w.vanish = null;
    w.pack = null;
    w.stop = null;
  }
  if (z.phase === 'come' && z.fight !== w.fight) {
    w.fight = z.fight;
    w.pull = w.v > ROAD_SPEED / 2 || w.looted;
  }
  // The water and the lift under the group (the sim's stretch of the path now): the views ease into them.
  const seg = g.mode === 'zone' ? heroSeg(g) : null;
  // A first frame or a jump puts the swim straight at its target: a hero loaded mid-swim is in full water, with no shore sliding in.
  if (jumped) w.water.length = 0;
  w.swim = jumped ? (seg === 'water' ? 1 : 0) : toward(w.swim, seg === 'water' ? 1 : 0, dt / SWIM_EASE_MS);
  w.water = mergeWater(w.water, g.mode === 'zone' ? heroWaterAhead(g) : null, w.x);
  const ride = g.mode === 'zone' ? heroRide(g) : null;
  // The ride's phase is the sim's ride progress (the car leaves its stop, the stops change out of sight, the car comes to the other one), the road standing still.
  // Before a ride its stop comes up the road to the group (the landing going up, the top's walkway going down): the car is reached as the ride starts. After it the stop it came
  // to is left behind, scrolling with the road, until it is out of the scene.
  const ahead = g.mode === 'zone' && !ride ? heroRideAhead(g) : null;
  if (ride) w.lift = { ...liftOf(ride.p, ride.down), x0: w.x, ahead: 0 };
  else if (ahead) w.lift = { ...noLift(), down: ahead.down, stop: ahead.down ? 'top' : 'landing', cover: ahead.down ? 1 : 0, x0: w.x, ahead: ahead.lead * ROAD_SPEED * waitK(g) };
  else {
    const was = w.lift;
    // (A stop that stood up the road with no ride after it, a walk cut short, stays where it stood and goes by.)
    const x0 = was.ride ? w.x : was.x0 + was.ahead;
    const stop = was.ride ? (was.down ? 'landing' : 'top') : was.stop;
    const kept = stop !== null && w.x - x0 < W + stopReach(stop) ? stop : null;
    w.lift = { ...was, ride: false, phase: null, out: 0, alpha: 1, ahead: 0, x0, stop: kept, cover: kept === 'top' ? 1 : 0 };
  }
  // The dock (#307): the sea under a ship's pier and crossing, and the group aboard from the arrival of the transport to the end of the crossing.
  const dk = g.mode === 'zone' ? heroDock(g) : null;
  if (dk) w.dock.kind = dk.kind;
  w.dock.view = dk;
  // A zeppelin's towers: the near one stands APPROACH_PX up the road as the wait begins, the far one as the arrival begins (less what was walked of it, for a hero loaded
  // mid-way); each stays where it stands and goes by behind, on the crossing or the walk after it.
  const zep = dk?.kind === 'zeppelin' ? dk : null;
  const steps = !zep ? null : zep.phase !== 'sailing' ? departSteps(zep.into, zep.dockAt) : arriveSteps(zep.leftMs, zep.p < 1 ? zep.leftMs / (1 - zep.p) : zep.leftMs, ROAD_SPEED * SAIL_K.zeppelin);
  w.dock.steps = steps;
  const towerDock = zep ? (zep.phase === 'sailing' ? zep.dock : zep.from) : '';
  if (steps && (w.dock.towerAt === null || w.dock.tower !== towerDock)) [w.dock.towerAt, w.dock.tower] = [w.x + APPROACH_PX * (1 - steps.walk), towerDock];
  else if (!zep && w.dock.towerAt !== null && w.x - w.dock.towerAt > TOWER_GONE_PX) w.dock.towerAt = null;
  // A ship's piers (#489): the near one stands at the walk's end up the road as the wait begins, the far one as the arrival begins; each stays where it stands and goes by
  // behind, on the crossing or the walk after it.
  const ship = dk?.kind === 'ship' ? dk : null;
  const pier = !ship ? null : ship.phase !== 'sailing' ? pierDepart(ship.into, ship.dockAt, ship.into + ship.leavesIn) : pierArrive(ship.leftMs, ship.p < 1 ? ship.leftMs / (1 - ship.p) : ship.leftMs, ROAD_SPEED * SAIL_K.ship);
  w.dock.pier = pier;
  if (pier && ship!.phase !== 'sailing' && (w.dock.pierAt === null || w.dock.pierFar)) [w.dock.pierAt, w.dock.pierFar] = [w.x + PIER_APPROACH_PX * (1 - pier.walk), false];
  else if (pier?.glide != null && (w.dock.pierAt === null || !w.dock.pierFar)) [w.dock.pierAt, w.dock.pierFar] = [w.x + GLIDE_PX * (1 - pier.glide), true];
  else if (pier?.glide == null && w.dock.pierAt !== null && w.x - w.dock.pierAt > TOWER_GONE_PX) w.dock.pierAt = null;
  // At a zeppelin's tower the group is aboard while it stands on the platform or the deck, out of a doorway.
  const aboard = !!dk && dk.phase !== 'away' && (!steps || (steps.top && !steps.gate));
  // On a ship the group steps aboard and off as the dock's steps say; on a zeppelin it eases.
  w.dock.deck = pier ? pier.aboard : ship ? 0 : toward(w.dock.deck, aboard ? 1 : 0, dt / DOCK_EASE_MS);
  let target = targetSpeed(g, w);
  // Up to a node to gather, the group stops by it: the walk slows down to stand there, or goes on into the cast while
  // the road there is longer than the sim's walk.
  const stop = g.mode === 'zone' ? w.stop : null;
  if (stop !== null) {
    const left = stop - w.x;
    target = left > STOP_PX ? Math.min(Math.max(target, ROAD_SPEED * waitK(g)), left / EASE_MS) : 0;
  }
  // Just done looting, the group sets off at once toward the next step (the walk before it was skipped): no easing in.
  if (w.looted && (z.phase === 'come' || z.phase === 'event') && target > w.v) w.v = target;
  const v0 = w.v;
  w.v += (target - w.v) * (1 - Math.exp(-dt / EASE_MS));
  if (Math.abs(w.v - target) < 1e-4) w.v = target;
  const x0 = w.x;
  w.x += ((v0 + w.v) / 2) * dt;
  // On a lift's ride the road stands.
  if (ride) {
    w.x = x0;
    w.v = 0;
  }
  // Up to a zeppelin's tower the road goes by with the walk to its door (or the zeppelin's glide to its platform), which ends there to the pixel.
  if (steps && w.dock.towerAt !== null) {
    w.x = w.dock.towerAt - APPROACH_PX * (1 - steps.walk);
    if (dt > 0) w.v = (w.x - x0) / dt;
  }
  // Up to a ship's pier's end the road goes by with the walk out along it, and at the far one with the ship's glide alongside it, to the pixel.
  if (pier && w.dock.pierAt !== null && (ship!.phase !== 'sailing' || pier.glide !== null)) {
    w.x = w.dock.pierAt - (w.dock.pierFar ? GLIDE_PX * (1 - (pier.glide ?? 0)) : PIER_APPROACH_PX * (1 - pier.walk));
    if (dt > 0) w.v = (w.x - x0) / dt;
  }
  // Standing by it: exactly on the stop (a visitor or a node is where the group stops, to the pixel).
  if (stop !== null && ((x0 <= stop && w.x > stop) || (target === 0 && stop - w.x >= 0 && stop - w.x <= STOP_PX))) {
    w.x = stop;
    w.v = 0;
  }
  w.moved = Math.max(0, w.x - x0);
  if (z.phase === 'come') w.foe += Math.max(0, ROAD_SPEED - w.v) * dt;
  if (g.mode === 'zone') {
    if (w.from?.track !== z.track || w.from.k !== z.outing) w.from = { track: z.track, k: z.outing, x: w.x, skip: 0 };
    // Standing at a loot window, the group stays on the step it just did (the face too: approach 0), and the walk to the
    // next one is shorter by the time it stands there (the sim skips that much of it: zone.ts walkSkipped). Skipped
    // whole, it sets off at once toward the next step (above): the whole walk is off the road.
    if (z.phase === 'loot') {
      const k = walkSkipped(g, z.t) / stepWaitMs(g);
      w.from.x = w.x;
      w.from.skip = k < 1 ? k * footMs(g) * ROAD_SPEED : waitPx(g);
    }
    if (arrived(z, w)) w.reached = { track: z.track, k: z.outing };
  }
  // Just done looting, the group walks up to the next monster (a pull), though it stood still.
  w.looted = z.phase === 'loot' || (w.looted && z.phase === 'wait');
  w.behind = w.behind.filter((b) => {
    const it = b.what;
    const gone = (since: number) => behindX(w, b) + leaverPx(since) >= W + LEAVER_HALF_PX;
    if (it.kind === 'body' && it.fled) return it.leaving ? !gone(g.time - it.fell) : g.time - it.fell < FLED_MS;
    if (it.kind === 'leaver') return !gone(g.time - it.from);
    if (it.kind === 'stranger') {
      const x = behindX(w, b);
      return x > -STRANGER_HALF_PX && x < W + STRANGER_HALF_PX;
    }
    return it.kind === 'corpse' || it.kind === 'body' ? g.time - it.fell < CORPSE_MS + CORPSE_FADE_MS && behindX(w, b) > OFF_LEFT : behindX(w, b) > -BEHIND_HALF_PX;
  });
}

/** How long enemy players who fled stay in sight, riding off (game ms), and how fast they go (px per ms). */
export const FLED_MS = 1800;
export const FLED_SPEED = 0.05;

/** Over the last stretch of the ghost's run (px of road) the hero's ghost goes from its slot to its body. */
export const GHOST_REACH_PX = 120;

/** The monsters that won stand this long over the body (game ms), then walk off at their charge's pace (px per ms). */
export const LEAVER_WAIT_MS = 600;
export const LEAVER_SPEED = CONFIG.zone.pace.mobSpeed;
/** One walking off is dropped once its middle is this far past the right edge (px). */
export const LEAVER_HALF_PX = 60;
/** How far a monster has walked off `since` ms after the wipe. */
export const leaverPx = (since: number): number => Math.max(0, since - LEAVER_WAIT_MS) * LEAVER_SPEED;

/**
 * An enemy player's pose and frame from what the choreography says: a fall on the sheet's lying row, a blow by their class's
 * kind (strike, shot or cast: a healer's heal is a cast too), the walk by the ground covered, a flinch when struck, else ready.
 * `charging`: the group is walking up and they come on (`walked`: the ground they covered).
 */
export function pvpPose(spec: ActorSpec, fa: FoeAct | undefined, charging: boolean, walked: number, k = 0, now = 0): [Pose, number] {
  const attack = spec.look.attack;
  const pose: Pose = attack === 'melee' ? 'strike' : attack;
  if (fa && !fa.alive) return ['lying', lyingFrame(spec, fa.since)];
  // A spell under way (render/combat.ts): a timed cast holds the cast pose to its landing, a shot draws and looses; a melee class's special is its swing.
  if (fa && (fa.casting >= 0 || fa.shooting >= 0)) {
    if (attack === 'melee') return ['strike', 0];
    if (fa.shooting >= 0) return ['shoot', fa.shooting < 0.5 ? 0 : 1];
    return ['cast', (Math.floor(now / 160) + k) % POSE_FRAMES.cast];
  }
  if (fa?.attacking) return [pose, Math.max(0, Math.min(POSE_FRAMES[pose] - 1, (fa.swing * POSE_FRAMES[pose]) | 0))];
  if (fa?.walking) return ['walk', frameByDistance(fa.trod, strideOf(spec.sheet), k, POSE_FRAMES.walk)];
  if (fa?.hit) return ['hit', 0];
  if (charging) return ['walk', frameByDistance(walked, strideOf(spec.sheet), k, POSE_FRAMES.walk)];
  return ['ready', 0];
}

/** Walking, as the poses see it: fast enough for the legs to move. */
export const walking = (w: WalkView): boolean => Math.abs(w.v) > ROAD_SPEED / 4;

/** Px of ground a walk frame covers for a character: their sheet's walk row, else the painted `painted`. */
export const strideOf = (sheet: SheetRef | undefined, painted = STRIDE_PX): number => (sheet ? sheetClip(sheet, 'walk').px : painted);

/** The walk frame of someone in the group (`seed`: their slot), from the road walked, `px` a frame (`strideOf`): the feet never slide. */
export const walkFrame = (w: WalkView, seed = 0, px = STRIDE_PX): number => frameByDistance(w.x, px, seed, POSE_FRAMES.walk);

/** How fast the incoming monster goes on the ground: nothing while the group walks up to it, then its charge. */
export const foeGround = (w: WalkView): number => Math.max(0, ROAD_SPEED - w.v);

/**
 * Its walk (the sheet's 4 frames), from the ground it covered, a frame per its walk row's `px` (`monsterClip(display,
 * 'walk')`). A creature whose clip has no ground speed in the client (a few stationary models: `px` 0) plays the row
 * by the time its charge has lasted, at the row's `ms`.
 */
export const foeFrame = (w: WalkView, clip: { ms: number; px: number }, seed = 0): number =>
  clip.px > 0 ? frameByDistance(w.foe, clip.px, seed, MONSTER_FRAMES) : frameByTime(w.foe / ROAD_SPEED, clip.ms, seed, MONSTER_FRAMES);

/** Where something left behind is now on screen: snapped with the ground, so it never shivers against it. */
export const behindX = (w: WalkView, b: Behind): number => Math.round(b.x + b.at + (b.what.kind === 'stranger' ? STROLL_SPEED * Math.max(0, w.at - b.what.from) : 0)) - Math.round(w.x);

/** Half a stranger's frame (px): a stranger strolling off is dropped once this far past either edge. */
const STRANGER_HALF_PX = 32;

export function leaveBehind(w: WalkView, what: BehindWhat, x: number, feet: number): void {
  w.behind.push({ what, x, at: w.x, feet });
}

/**
 * The road walked before a monster comes (the speed's easing in takes a little of it: about the same road on a mount,
 * faster and shorter), and while it comes, before the halt.
 */
/** The walk to the step now, in ms on foot (the planned leg's yards at the run speed: sim/mount.ts stepWaitMs; 40 yards for a step with no spot). */
const footMs = (g: Game): number => stepWaitMs(g) * roadK(g);
const waitPx = (g: Game): number => (footMs(g) - EASE_MS * roadK(g)) * ROAD_SPEED;
/** The road a monster's approach takes, from where it comes into view to the halt. */
export const COME_PX = P.mobStartX - HALT_X;
/** Closer than this (px) to where it stops, the group stands. */
const STOP_PX = 0.5;

/** The road of a step after the walk before it: the monster's approach, or the visitor's. */
export function approachPx(g: Game, n: OutingNode | undefined): number {
  // A step given up or put off (its quest not taken) is passed at once: nothing walks up, the group walks on.
  if (!n || n.failed) return 0;
  // A chest, a resource node or a gathering has no approach: the group stops for it.
  if (n.kind === 'chest' || n.kind === 'node') return 0;
  // An objective that plays as an event: a gathering or a place to discover has none; the ender walks up as a quest giver does.
  const ev = objectiveEvent(g, n);
  if (ev) return ev.kind === 'deliver' ? MEET * Z.eventMs.deliver * ROAD_SPEED : 0;
  if (n.kind === 'quest' || n.kind === 'adventurer') return MEET * Z.eventMs[n.kind] * ROAD_SPEED;
  return COME_PX;
}

/** How much road there is to the current step: the walk before it, then the monster's approach or the visitor's. */
const stepRoad = (g: Game): number => waitPx(g) + approachPx(g, g.zone.track[g.zone.outing]);

/**
 * How far the group is on its way to the current step (0..1), for the outing bar: the road walked
 * since the step before was done, out of the road there is. 1 once the step is reached (so waves,
 * ambushes and a retry after a death stay on their step), and a meal on the way doesn't move it.
 */
export function approach(g: Game, w: WalkView): number {
  const z = g.zone;
  if (w.reached?.track === z.track && w.reached.k === z.outing) return 1;
  if (w.from?.track !== z.track || w.from.k !== z.outing) return 0;
  return clamp01((w.x - w.from.x) / Math.max(1, stepRoad(g) - w.from.skip));
}

/** A layer `k` times as far as the path scrolls by this much, in whole px within [0, width). */
export const layerOffset = (road: number, k: number, width: number): number => ((Math.round(road * k) % width) + width) % width;
