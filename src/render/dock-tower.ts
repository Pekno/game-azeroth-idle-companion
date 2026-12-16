/*
 * The zeppelin towers in the scene, from the sim's `heroDock` (how long the group has waited, when the zeppelin docks, how much of the crossing is left). Pure: no picture, no canvas.
 *
 * A zeppelin is boarded from the top of its tower (the client's own: Orgrimmar's and Grom'Gol's orc tower, Undercity's stone one, baked in `sheets/transports/`).
 * Leaving: the group walks up the road to the tower's door (`walk`, the road going by), goes in through it as into the inn (each walks to the open door and is gone),
 * the camera rises along the tower (`up`: the whole scene goes down the view) and the group comes out onto the platform through its upper doorway, where it waits.
 * The zeppelin comes in nose first from the left and docks alongside, its deck under the group, which steps aboard.
 * The crossing keeps the platform's height: the camera stays up with the zeppelin.
 * Arriving: the far tower comes up the road as the zeppelin slows down to its platform, the group goes in at the top, the camera comes down along the tower
 * and the group comes out of the door onto the road, where the walk goes on (render/zone-scene.ts).
 * The steps fit in the time there is: a short wait or crossing plays them faster, never slower.
 */

import { CONFIG } from '../sim/config.ts';

/** The road walked to the tower's door (px): the tower (at the Town's scale, up to 220 px right of its door) comes up the road from past the widest view's right edge. */
export const APPROACH_PX = 640;
/** The walk's pace (the walk on foot's: the walk to the dock goes on) and the last ms of it, slowing down to the door. */
const V = CONFIG.zone.pace.mobSpeed;
const SLOW_MS = 1600;
const CRUISE_MS = (APPROACH_PX - (V * SLOW_MS) / 2) / V;
/** The steps' own lengths (game ms): the walk to the door, a doorway gone through, the camera's rise or descent along the tower. */
export const APPROACH_MS = CRUISE_MS + SLOW_MS;
export const GATE_MS = 1300;
export const CLIMB_MS = 2600;
const DEPART_MS = APPROACH_MS + GATE_MS + CLIMB_MS + GATE_MS;
/** The tower's door stops this far ahead of the group's first (px): everyone walks to it, as to the inn's. */
export const DOOR_LEAD_PX = 40;
/** The zeppelin's slowing down to the far tower's platform (game ms). */
const GLIDE_SLOW_MS = 3000;
/** The steps never take less than this, however soon the zeppelin docks or lands. */
const MIN_MS = 2500;
/** Through a doorway: each walks at least the walk's pace, faster when their slot is far from it; out of it, one after the other. */
const GATE_V = V;
const STAGGER_MS = 220;
/** The door stands open while someone is this close to it (px), as the inn's. */
const OPEN_PX = 16;

/** A doorway the group goes through: the tower's door on the ground or its upper doorway onto the platform, in or out, `ms` into it. */
export interface Gate {
  at: 'door' | 'hatch';
  out: boolean;
  ms: number;
}

export interface TowerStep {
  /** How far the road to the tower is walked (or sailed), 0 to 1 (at the walk's or the crossing's pace, slowing down to it). */
  walk: number;
  /** How far the camera has risen to the platform, 0 to 1. */
  up: number;
  /** The group is on the platform or the deck (else on the ground). */
  top: boolean;
  /** The group is inside the tower: not drawn. */
  inside: boolean;
  /** The group is going through a doorway. */
  gate: Gate | null;
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (u: number): number => u * u * (3 - 2 * u);
const step = (walk: number, up: number, top: boolean, inside: boolean, gate: Gate | null): TowerStep => ({ walk, up, top, inside, gate });

/** The road covered `t` ms into a walk at `v` px/ms that keeps its pace `cruise` ms and then slows down to a stop over `slow` ms. */
function walked(t: number, v: number, cruise: number, slow: number): number {
  if (t < cruise) return v * t;
  const s = Math.min(slow, t - cruise);
  return v * cruise + v * s - (v * s * s) / (2 * slow);
}

/** The tower's steps `into` ms into the wait, the zeppelin docking at `dockAt` ms of it. */
export function departSteps(into: number, dockAt: number): TowerStep {
  // A short wait plays the steps faster: they end as the zeppelin docks (MIN_MS at least).
  const t = into * (DEPART_MS / Math.max(MIN_MS, Math.min(DEPART_MS, dockAt)));
  const a = APPROACH_MS;
  const b = a + GATE_MS;
  const c = b + CLIMB_MS;
  if (t < a) return step(walked(t, V, CRUISE_MS, SLOW_MS) / APPROACH_PX, 0, false, false, null);
  if (t < b) return step(1, 0, false, false, { at: 'door', out: false, ms: t - a });
  if (t < c) return step(1, smooth((t - b) / CLIMB_MS), false, true, null);
  if (t < c + GATE_MS) return step(1, 1, true, false, { at: 'hatch', out: true, ms: t - c });
  return step(1, 1, true, false, null);
}

/**
 * The far tower's steps with `leftMs` of a crossing of `rideMs` to go, the road going by at `v` px/ms: null until the arrival begins (the crossing: the group
 * on the deck, the camera up). They take the crossing's last half at most.
 */
export function arriveSteps(leftMs: number, rideMs: number, v: number): TowerStep | null {
  const cruise = Math.max(0, (APPROACH_PX - (v * GLIDE_SLOW_MS) / 2) / v);
  const glide = cruise + GLIDE_SLOW_MS;
  const total = glide + GATE_MS + CLIMB_MS + GATE_MS;
  const span = Math.max(MIN_MS, Math.min(total, rideMs / 2));
  if (leftMs > span) return null;
  const t = (span - Math.max(0, leftMs)) * (total / span);
  const a = glide;
  const b = a + GATE_MS;
  const c = b + CLIMB_MS;
  if (t < a) return step(walked(t, v, cruise, GLIDE_SLOW_MS) / APPROACH_PX, 1, true, false, null);
  if (t < b) return step(1, 1, true, false, { at: 'hatch', out: false, ms: t - a });
  if (t < c) return step(1, 1 - smooth((t - b) / CLIMB_MS), false, true, null);
  return step(1, 0, false, false, { at: 'door', out: true, ms: Math.min(GATE_MS, t - c) });
}

/** The platform's height over the road on the crossing between two towers' (px), `p` of the way: the far one's comes in the crossing's middle. */
export const crossingRise = (from: number, to: number, p: number): number => from + (to - from) * smooth(clamp((p - 0.25) / 0.5));

/**
 * One of the group through a doorway at `gx`, their slot at `slot` (the `k`th): where they are, how far they walked (for the legs), whether they are drawn,
 * walking and facing left, and whether they hold the door open. In: each walks to the open door and is gone (as into the inn); out: one after the other, from it to their slot.
 */
export function gateWalk(slot: number, gx: number, gate: Gate, k: number): { x: number; s: number; shown: boolean; walking: boolean; left: boolean; open: boolean } {
  if (!gate.out) {
    const d = gx - slot;
    const n = Math.abs(d);
    const s = Math.min(n, Math.max(GATE_V, n / GATE_MS) * gate.ms);
    return { x: slot + Math.sign(d) * s, s, shown: s < n, walking: s < n, left: d < 0, open: s < n && n - s < OPEN_PX };
  }
  const start = Math.min(k * STAGGER_MS, GATE_MS / 2);
  const d = slot - gx;
  const n = Math.abs(d);
  const t = gate.ms - start;
  const s = t <= 0 ? 0 : Math.min(n, Math.max(GATE_V, n / (GATE_MS - start)) * t);
  return { x: gx + Math.sign(d) * s, s, shown: t > 0, walking: t > 0 && s < n, left: d < 0, open: t > 0 && s < OPEN_PX };
}
