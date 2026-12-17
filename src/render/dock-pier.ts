/*
 * A ship's docks in the scene (issue #489), from the sim's `heroDock` (how long the group has waited, when the ship docks, how much of the crossing is left). Pure: no
 * picture, no canvas. The zeppelin's towers are render/dock-tower.ts.
 *
 * Leaving: the group walks up the road to the shore and out along the pier (the client's dock sections, laid end to end) to its end, where it waits with only the sea in
 * sight. The ship sails by small on the horizon, bow left, behind the group and out of the view's left edge, turns about out of sight and comes back near, bow right, to lie
 * alongside the pier with its bow to the sea, the way it leaves. The group steps up onto its deck and stands behind its bulwark; the crossing goes on as before.
 * Arriving: the far pier comes in from the right as the ship slows down alongside it; the group steps down onto it as the crossing ends, then walks off it onto the land
 * (the next leg's walk), the ship and the pier left behind on the road.
 * The steps fit in the time there is: a short wait or crossing plays them faster, never slower.
 */

import { CONFIG } from '../sim/config.ts';

/** The walk's pace (px per game ms): the walk to the dock goes on at the road's. */
const V = CONFIG.zone.pace.mobSpeed;
/**
 * The road walked from where the shore comes in sight to the pier's end (px): the land, then the pier (`PIER_PX`, from the shore to the group's middle), long enough
 * that at its end nothing but the sea is in sight, the coast at its farthest (the owner, 2026-12-17: « have the player stand on the deck with only water in view »).
 */
export const PIER_PX = 900;
export const APPROACH_PX = 1200;
/** The pier goes on past the group this far (px), and at the far dock it reaches the shore this far right of the group (the ship's bow over the sea, not the land). */
export const PIER_PAST_PX = 60;
export const FAR_PIER_PX = 420;
/** The walk's last ms, slowing down to the pier's end. */
const SLOW_MS = 1600;
const CRUISE_MS = (APPROACH_PX - (V * SLOW_MS) / 2) / V;
export const APPROACH_MS = CRUISE_MS + SLOW_MS;
/** The ship's way in from the horizon to the pier (game ms) and the group's step up onto its deck, or down onto the far pier. */
export const SHIP_IN_MS = 16000;
export const BOARD_MS = 1400;
/** The far pier comes in over this road (px), the ship slowing down to it over `GLIDE_SLOW_MS`. */
export const GLIDE_PX = 640;
const GLIDE_SLOW_MS = 3000;
/** The steps never take less than this, however soon the ship docks or lands. */
const MIN_MS = 2500;

export interface PierStep {
  /** How far the road to the pier's end is walked, 0 to 1 (at the walk's pace, slowing down to it); 1 on the crossing. */
  walk: number;
  /** How far the ship has come on its way in from the horizon, 0 (out of sight) to 1 (alongside the pier). */
  ship: number;
  /** How far the group has stepped onto the deck, 0 (on the pier) to 1 (on the deck). */
  aboard: number;
  /** At the far dock: how far the far pier has come in, 0 to 1 (null before the arrival begins, and leaving). */
  glide: number | null;
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));

/** The road covered `t` ms into a walk at `v` px/ms that keeps its pace `cruise` ms and then slows down to a stop over `slow` ms. */
function walked(t: number, v: number, cruise: number, slow: number): number {
  if (t < cruise) return v * t;
  const s = Math.min(slow, t - cruise);
  return v * cruise + v * s - (v * s * s) / (2 * slow);
}

/**
 * The dock's steps `into` ms into a wait of `total` ms whose ship docks at `dockAt` ms of it: the walk to the pier's end (done before the group must board), the ship's
 * way in (ending as it docks; from wherever it is when the wait begins short), the step aboard (once the ship is in and the walk done, over before the wait ends).
 */
export function departSteps(into: number, dockAt: number, total: number): PierStep {
  const walkMs = Math.max(Math.min(MIN_MS, total / 2), Math.min(APPROACH_MS, total - BOARD_MS));
  const walk = walked(Math.min(into * (APPROACH_MS / walkMs), APPROACH_MS), V, CRUISE_MS, SLOW_MS) / APPROACH_PX;
  const span = Math.max(Math.min(MIN_MS, dockAt), Math.min(SHIP_IN_MS, dockAt));
  const ship = dockAt <= 0 ? 1 : clamp(1 - (dockAt - into) / span);
  const boardAt = Math.max(dockAt, walkMs);
  const boardMs = Math.max(1, Math.min(BOARD_MS, total - boardAt));
  return { walk: Math.min(1, walk), ship, aboard: clamp((into - boardAt) / boardMs), glide: null };
}

/**
 * The far dock's steps with `leftMs` of a crossing of `rideMs` to go, the road going by at `v` px/ms: the far pier comes in as the ship slows down to it, and the group
 * steps down onto it in the crossing's last ms. `glide` null until the arrival begins (the crossing's last half at most).
 */
export function arriveSteps(leftMs: number, rideMs: number, v: number): PierStep {
  const cruise = Math.max(0, (GLIDE_PX - (v * GLIDE_SLOW_MS) / 2) / v);
  const glideMs = cruise + GLIDE_SLOW_MS;
  const total = glideMs + BOARD_MS;
  const span = Math.max(MIN_MS, Math.min(total, rideMs / 2));
  if (leftMs > span) return { walk: 1, ship: 1, aboard: 1, glide: null };
  const t = (span - Math.max(0, leftMs)) * (total / span);
  if (t < glideMs) return { walk: 1, ship: 1, aboard: 1, glide: walked(t, v, cruise, GLIDE_SLOW_MS) / GLIDE_PX };
  return { walk: 1, ship: 1, aboard: 1 - clamp((t - glideMs) / BOARD_MS), glide: 1 };
}

/** The ship's two views: bow left far out (`kinds['ship:0']`), bow right alongside (`ship`, the side it docks and sails on). */
export const SHIP_VIEWS = ['ship:0', 'ship'] as const;
export type ShipView = (typeof SHIP_VIEWS)[number];

/** Where the ship is on its way in, `u` of it (0 to 1): its scale (far is small), how far down from the horizon its waterline is (0 to 1), its x from where it docks (px) and its view. */
export interface ShipPath {
  scale: number;
  down: number;
  dx: number;
  view: ShipView;
}

/** A view's picture: its width and its origin's x (sheet px). */
export interface ShipPic {
  w: number;
  ax: number;
}

/** Far out the ship is this share of its size, its waterline this share of the way down from the horizon to the pier's. */
const FAR_SCALE = 0.28;
const FAR_DOWN = 0.12;
/** It sails by behind the group until `PASS_END` of its way, is out of sight (turning about, off the view's left edge) until `BACK_AT`, then comes back alongside. */
const PASS_END = 0.55;
const BACK_AT = 0.62;
/** Coming back, it grows from this share of its size to its own as it nears the pier. */
const NEAR_FROM = 0.85;
/** How far past the view's edge a picture starts and ends out of sight (px). */
const OFF_PX = 8;

/**
 * The ship `u` of its way in (the owner, 2026-12-17: « have the boat come in background past the player to the other side of the screen, and come back facing the
 * other direction bigger near the deck, this way it would look like it turned outside of the view »), `w` the view's width, `x0` where it docks (its origin's x in the
 * view), `far` and `near` its two views' pictures: small on the horizon from past the right edge, bow left, at an even speed, out past the left edge; nothing for a moment;
 * then bow right from past the left edge, near and growing to its full size, slowing down alongside. Null while it is out of sight.
 */
export function shipPath(u: number, w: number, x0: number, far: ShipPic, near: ShipPic): ShipPath | null {
  const t = clamp(u);
  if (t < PASS_END) {
    const f = t / PASS_END;
    const a = w + far.ax * FAR_SCALE + OFF_PX;
    const b = -(far.w - far.ax) * FAR_SCALE - OFF_PX;
    return { scale: FAR_SCALE, down: FAR_DOWN, dx: Math.round(a + (b - a) * f - x0), view: 'ship:0' };
  }
  if (t < BACK_AT) return null;
  const e = 1 - (1 - (t - BACK_AT) / (1 - BACK_AT)) ** 2;
  const scale = NEAR_FROM + (1 - NEAR_FROM) * e;
  const a = -(near.w - near.ax) * scale - OFF_PX;
  return { scale, down: NEAR_FROM + (1 - NEAR_FROM) * e, dx: Math.round(a + (x0 - a) * e - x0), view: 'ship' };
}
