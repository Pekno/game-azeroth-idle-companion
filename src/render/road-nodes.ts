import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { roadK, stepWaitMs } from '../sim/mount.ts';
import { anyBelow } from '../sim/pet.ts';
import { gathererFor } from '../sim/professions.ts';
import { rareUp } from '../sim/rares.ts';
import { goalNeed, logWork, nextLine, objectiveEvent, type OutingNode, type ZoneTask } from '../sim/zone.ts';
import { CHEST_FEET, CHEST_X } from './events.ts';
import { sight, sightAlpha } from './road-ahead.ts';
import { GLUE_PIC_W } from './stage.ts';
import { approachPx, COME_PX, EASE_MS, HALT_X, leaveBehind, MEET, ROAD_SPEED, targetSpeed, type RoadNode, type WalkView } from './walk.ts';

/*
 * The resource nodes on the road (a vein, an herb bush): each stands on its spot on the ground, placed out of sight past the
 * right edge (the widest view plus its half-width) and brought into view by the road, as a monster waiting on the road does.
 * The spot is where the group will stand by it (the stop, CHEST_X), so many px of road ahead: the road still to walk to the
 * step before it, the walks between, its own. Out of sight, the spot follows that guess; once it comes into view it stays
 * put, and the group steers to stop by it (walk.ts `stop`). Nothing fades inside the view except a node already in sight on
 * its first frame (a page opened, a skipped walk: road-ahead.ts `sight`). View state only.
 */

/** How long a node takes to fade in when it is first seen in sight, and to vanish once gathered (game ms). */
const NODE_FADE_MS = 300;
export const NODE_VANISH_MS = 700;
/** Past this much road beyond the widest view's right edge (px), the nodes further on are not looked for yet. */
const LOOK_PX = 40;
/** Half a node's frame (its sheets' cells are 48 px wide): its middle this far past the right edge, it is out of sight. */
const HALF_PX = 24;

/** A node's middle on screen: snapped with the ground, so it never shivers against it. */
export const nodeX = (w: WalkView, gx: number): number => Math.round(gx) - Math.round(w.x);

/** How much of a node shows (it fades in when first seen in sight). */
export const nodeAlpha = (n: RoadNode, now: number): number => sightAlpha(n, now, NODE_FADE_MS);

/**
 * The walk between two steps, from a stop to the next (its easing in and its slide out make up): the same road on a mount,
 * only faster. A fight's road adds the monster's approach.
 */
const Z = CONFIG.zone;
export const WALK_PX = Z.pace.waitMs * ROAD_SPEED;
const FIGHT_PX = WALK_PX + COME_PX;

/** The quest the current objective step works, or will when it begins (the sim's pick: `logWork`, the road's forecast); null for another step. */
const workedBy = (g: Game, n: OutingNode): ZoneTask | null => (n === g.zone.track[g.zone.outing] ? (g.zone.task ?? logWork(g)) : null);

/**
 * The objective's fights still to come, the one under way included (Infinity: not known yet, a kill or a collection's drops). The
 * current step's counts the escort's ambushes won; an event (a gathering, a place, the ender) has no fight but its ambush, which
 * comes at a group standing still (no road).
 */
function objectiveFights(g: Game, n: OutingNode): number {
  const t = workedBy(g, n);
  const plan = t?.plan ?? n.plan;
  if (t?.done || !plan) return 0;
  if (objectiveEvent(g, n)) return 0;
  const i = t ? nextLine(g, t) : plan.goals.findIndex((x) => x.kind !== 'bring' && x.kind !== 'standing');
  if (i < 0) return 0;
  const goal = plan.goals[i];
  switch (goal.kind) {
    case 'kill':
    case 'loot':
      return Infinity;
    case 'escort':
      return Math.max(0, goalNeed(goal) - (t?.got[i] ?? 0));
    default:
      return 1;
  }
}

/**
 * A meal before a rare or an objective (anyone a bit down: zone.ts nextStep), and a walk again after it. Walking up to it,
 * nobody down now is nobody down then (the walk only heals); further on, a fight comes first: the guess is long, so a node
 * past it stays out of sight until it is sure.
 */
export function prepPx(g: Game, n: OutingNode): number {
  const z = g.zone;
  const next = n === z.track[z.outing] && z.phase === 'wait';
  const below = Z.rest.prepBelow;
  const down = !next || anyBelow(g, below) || g.group.some((m) => m.mana < below);
  if (n.kind === 'rare') return !n.ready && down && (!next || (!!n.mob && rareUp(g.player, n.mob))) ? WALK_PX : 0;
  // The PvP step: a meal before the enemies, once (the sim's nextStep), when anyone is down a bit.
  if (n.kind === 'pvp') return !n.ready && down && !!n.pvp ? WALK_PX : 0;
  if (n.kind !== 'objective') return 0;
  const t = workedBy(g, n);
  return t?.ready || !down ? 0 : WALK_PX;
}

/** The road of a step from the stop before it to its own: the walks, the monsters' approaches, the visitor's. */
function stepPx(g: Game, n: OutingNode): number {
  if (n.kind !== 'objective') return prepPx(g, n) + WALK_PX + approachPx(g, n);
  const t = workedBy(g, n);
  // Met: its turn-in, where the group stands.
  if (t?.done) return 0;
  const gather = objectiveEvent(g, n) ? WALK_PX : 0;
  return prepPx(g, n) + gather + objectiveFights(g, n) * FIGHT_PX;
}

/** The road still to walk to the current step's stop (its slide included), or past it when it has not begun (a loot window, a meal). */
export function roadLeft(g: Game, w: WalkView): number {
  const z = g.zone;
  const n = z.track[z.outing];
  const slide = w.v * EASE_MS;
  if (!n) return slide;
  // An objective's fights after the one under way (or walked up to).
  const more = n.kind === 'objective' ? Math.max(0, objectiveFights(g, n) - 1) * FIGHT_PX : 0;
  switch (z.phase) {
    case 'wait': {
      // A gathering's ambush, or its gathering, has no approach.
      const near = approachPx(g, n);
      return Math.max(0, stepWaitMs(g) - z.t) * ROAD_SPEED * roadK(g) + slide + prepPx(g, n) + near + more;
    }
    case 'come':
      return (w.pull ? Math.max(0, z.mobX - HALT_X) : 0) + slide + more;
    case 'event':
      // The turn-in's walk to the ender, where they stroll to the group.
      if (z.event?.kind === 'turnin') return (w.stop !== null ? Math.max(0, w.stop - w.x) : 0) + slide;
      return (targetSpeed(g, w) > 0 && z.event ? Math.max(0, z.event.dur * MEET - z.t) * ROAD_SPEED : 0) + slide;
    case 'fight':
    case 'die':
    case 'dead':
    case 'fallen':
    case 'mourn':
      return slide + more;
    case 'cast':
      return z.cast?.gather?.src === 'node' ? slide : slide + stepPx(g, n);
    case 'loot':
      // The window has skipped part of the walk to the next step already.
      return Math.max(0, slide + stepPx(g, n) - (w.from?.skip ?? 0));
    default:
      return slide + stepPx(g, n);
  }
}

/** The node step being gathered now: while the cast lasts, and while its pile's window is open (its step is counted then). */
function gathering(g: Game): OutingNode | null {
  const z = g.zone;
  if (z.phase === 'cast' && z.cast?.gather?.src === 'node') return z.track[z.outing] ?? null;
  if (z.phase === 'loot' && g.loot?.src === 'node') return z.track[z.outing - 1] ?? null;
  return null;
}

/** The node gathered now, or whose pile's window is open. */
export const gatheredNode = (w: WalkView, g: Game): RoadNode | null => {
  const step = gathering(g);
  return (step && w.nodes.find((n) => n.step === step)) || null;
};

/**
 * One frame (after the walk's): the nodes coming into sight take their spot, the one gathered is held there, then
 * vanishes; one nobody stopped at stays on the road behind, and fades as the group walks on.
 */
export function trackNodes(g: Game, w: WalkView): void {
  const z = g.zone;
  if (g.mode !== 'zone') {
    w.nodes.length = 0;
    w.stop = null;
    return;
  }
  if (w.vanish && g.time - w.vanish.at > NODE_VANISH_MS) w.vanish = null;
  const now = gathering(g);
  w.nodes = w.nodes.filter((n) => {
    if (n.step === now) {
      n.gathered = true;
      return true;
    }
    if (!n.step.done && n.track === z.track) return true;
    if (n.gathered) w.vanish = { display: n.display, gx: n.gx, at: g.time };
    else leaveBehind(w, { kind: 'node', display: n.display }, nodeX(w, n.gx), CHEST_FEET);
    return false;
  });
  // Down the road, step by step, as far as the right edge.
  let ahead = roadLeft(g, w);
  for (let k = z.outing; k < z.track.length; k++) {
    const step = z.track[k];
    if (k > z.outing) ahead += stepPx(g, step);
    if (CHEST_X + ahead > GLUE_PIC_W + HALF_PX + LOOK_PX) break;
    if (step.kind !== 'node' || !step.node || step.done) continue;
    const gx = w.x + CHEST_X + ahead;
    const display = step.node.display;
    let n = w.nodes.find((e) => e.step === step);
    if (!n) {
      n = { step, track: z.track, display, gx, seen: false, fade: false, born: g.time, gathered: false };
      w.nodes.push(n);
    }
    sight(n, gx, nodeX(w, gx), HALF_PX, w.moved, g.time);
  }
  // The group stops by the node it walks up to, when someone will gather it (else it walks past), and while it is gathered.
  const step = z.track[z.outing];
  const at = step?.kind === 'node' && step.node ? w.nodes.find((e) => e.step === step) : undefined;
  const stops = !!at && ((z.phase === 'wait' && !z.cast && !!gathererFor(g, step.node!.prof, step.node!.skill)) || at.step === now);
  w.stop = stops ? at!.gx - CHEST_X : null;
}
