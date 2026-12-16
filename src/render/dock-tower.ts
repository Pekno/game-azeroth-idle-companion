/*
 * The zeppelin tower's wait in the scene, from the sim's `heroDock` (how long the group has waited, when the zeppelin docks). Pure: no picture, no canvas.
 *
 * A zeppelin is boarded from the top of its tower (the client's own: Orgrimmar's and Grom'Gol's orc tower, Undercity's stone one, baked in `sheets/transports/`):
 * the group walks up the road to the tower's door (`walk`, the road going by), goes in (fades out), the camera rises along the tower (`up`: the ground goes down the
 * scene) and the group comes out on the platform at the top (fades in), where it waits. The zeppelin then comes in nose first from the left and docks alongside, its deck
 * under the group, which steps aboard;
 * on the crossing the tower goes by behind and the camera comes back down to the zeppelin's cruise (render/zone-scene.ts).
 * The steps fit in the time before the zeppelin docks: a short wait plays them faster, never slower.
 */

import { CONFIG } from '../sim/config.ts';

/** The road walked to the tower's door (px): the tower (at the Town's scale, up to 220 px right of its door) comes up the road from past the widest view's right edge. */
export const APPROACH_PX = 640;
/** The walk's pace (the walk on foot's: the walk to the dock goes on) and the last ms of it, slowing down to the door. */
const V = CONFIG.zone.pace.mobSpeed;
const SLOW_MS = 1600;
const CRUISE_MS = (APPROACH_PX - (V * SLOW_MS) / 2) / V;
/** The steps' own lengths (game ms): the walk to the door, going in, the camera's rise, coming out on the platform. */
export const APPROACH_MS = CRUISE_MS + SLOW_MS;
export const ENTER_MS = 600;
export const CLIMB_MS = 2600;
export const APPEAR_MS = 600;
const TOTAL_MS = APPROACH_MS + ENTER_MS + CLIMB_MS + APPEAR_MS;
/** The steps never take less than this, however soon the zeppelin docks (it waits at the platform for the group). */
const MIN_MS = 2500;
/** The road walked on the crossing (px) while the camera comes back down to the zeppelin's cruise. */
export const DESCEND_PX = 140;

export interface TowerPhase {
  /** How far the walk to the door is, 0 to 1 (at the walk's pace, slowing down to the door). */
  walk: number;
  /** How visible the group is, 0 to 1 (it goes in at the door and comes out on the platform). */
  alpha: number;
  /** How far the camera has risen to the platform, 0 to 1. */
  up: number;
  /** The group stands on the platform (else on the ground at the door). */
  top: boolean;
  /** Every step is played: the group may board. */
  done: boolean;
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (u: number): number => u * u * (3 - 2 * u);

/** The road walked `t` ms into the walk to the door (px). */
function walked(t: number): number {
  if (t < CRUISE_MS) return V * t;
  const s = t - CRUISE_MS;
  return V * CRUISE_MS + V * s - (V * s * s) / (2 * SLOW_MS);
}

/** The tower's steps `into` ms into the wait, the zeppelin docking at `dockAt` ms of it. */
export function towerPhase(into: number, dockAt: number): TowerPhase {
  // A short wait plays the steps faster: they end as the zeppelin docks (MIN_MS at least).
  const t = into * (TOTAL_MS / Math.max(MIN_MS, Math.min(TOTAL_MS, dockAt)));
  const a = APPROACH_MS;
  const b = a + ENTER_MS;
  const c = b + CLIMB_MS;
  if (t < a) return { walk: walked(t) / APPROACH_PX, alpha: 1, up: 0, top: false, done: false };
  if (t < b) return { walk: 1, alpha: 1 - (t - a) / ENTER_MS, up: 0, top: false, done: false };
  if (t < c) return { walk: 1, alpha: 0, up: smooth((t - b) / CLIMB_MS), top: true, done: false };
  return { walk: 1, alpha: clamp((t - c) / APPEAR_MS), up: 1, top: true, done: t >= TOTAL_MS };
}

/** The camera on the crossing: still up as it leaves the tower, back down to the cruise once `sailed` px of road went by. */
export const sailUp = (sailed: number): number => 1 - smooth(clamp(sailed / DESCEND_PX));
