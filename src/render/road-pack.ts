import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import type { PvpEnemy } from '../sim/pvp.ts';
import { foreseePack, type PackLook } from '../sim/zone.ts';
import { sight, sightAlpha, type Sighted } from './road-ahead.ts';
import { prepPx, WALK_PX } from './road-nodes.ts';
import { GZ } from './scene.ts';
import { FOE_NEAR_DX, OX } from './stage.ts';
import { approachPx, HALT_X, ROAD_SPEED, type WalkView } from './walk.ts';
import { roadK, stepWaitMs } from '../sim/mount.ts';

/*
 * The monster pack on the road ahead (the sim's `foreseePack`): the walk that leads to a pull knows which pack it is
 * from its start (the forecast draws nothing: the pull then draws the same numbers), so the pack stands on the ground past the
 * right edge of the widest view, and the road brings it into view at its own pace: nothing fades in inside the view, nobody
 * sprints. When the sim starts the pull the pack is already there: the sim's own stand (OX + mobX) differs from the guess by a
 * few px, which goes away over the approach. View state only.
 */

/** Where a pack's monsters stand from the incoming x (`mobX`): x and feet offsets, a body's width apart. */
const FOE: ReadonlyArray<readonly [number, number]> = [[FOE_NEAR_DX, 0], [26, -5], [48, 2]];

/** Where the monsters of a fight stand: a pack spreads out, an elite stands alone. */
export function foeSpots(mobX: number, f: { elite: boolean; mobs: number }): Array<[number, number]> {
  // An elite alone stands in the middle; its reinforcements (a fleer's, `mobs` > 1) take the pack's spots after it.
  if (f.elite && f.mobs <= 1) return [[mobX + 10, GZ + 20]];
  const spots = Array.from({ length: f.mobs }, (_, i): [number, number] => {
    const [dx, dy] = FOE[i % FOE.length];
    return [mobX + dx + Math.floor(i / FOE.length) * 12, GZ + 20 + dy];
  });
  if (f.elite) spots[0] = [mobX + 10, GZ + 20];
  return spots;
}

/** How long a pack takes to fade in when it is first seen in sight (game ms). */
export const PACK_FADE_MS = 300;
/** A forecast not seen yet is recomputed at most this often when its inputs move (game ms). */
const REFORECAST_MS = 500;
/** The widest a creature of a pack stands (px): a constant, so a sheet still loading changes nothing; wide on purpose, the pack is in sight a little early at worst, never late. */
const PACK_FOE_W = 64;

export type RoadPack = Sighted & {
  step: Game['zone']['track'][number];
  track: Game['zone']['track'];
  look: PackLook;
  key: string;
  at: number;
  /** The pack's screen x less the sim's, on the first `come` frame (NaN: not yet). */
  delta: number;
};

/** The pack's mobX origin on screen, snapped with the ground. */
export const packX = (w: WalkView, p: Sighted): number => Math.round(p.gx) - Math.round(w.x);

const ordered = new WeakMap<readonly PvpEnemy[], PvpEnemy[]>();

/** The enemy players in the order the sim's fight puts them (the healer first: zone.ts pvpFightStart), once per list. */
export function pvpOrder(enemies: readonly PvpEnemy[]): PvpEnemy[] {
  let list = ordered.get(enemies);
  if (!list) ordered.set(enemies, (list = [...enemies].sort((a, b) => Number(b.role === 'heal') - Number(a.role === 'heal'))));
  return list;
}

/** The monsters' count and shape of a forecast, for the spots. */
const shapeOf = (look: PackLook): { elite: boolean; mobs: number } => (look.kind === 'mob' ? look : { elite: false, mobs: look.enemies.length });

/** How far the pack's left edge is from its origin `mobX` (negative: left of it), the widest creature of the pack. */
function leadOf(look: PackLook): number {
  return Math.min(...foeSpots(0, shapeOf(look)).map(([x]) => x)) - PACK_FOE_W / 2;
}

/**
 * The road still to walk to where the pull begins (the pack's origin, `HALT_X` ahead of it on the stage): the walk's rest, the meal
 * before it, the pack's approach (the speed's easing out is not counted: the sim's pull starts where the walk ends, the group's slide on its stop is a few px of its own). Not the fights an objective may hold after this one
 * (road-nodes.ts roadLeft counts them for the nodes beyond: unknown for a kill, so the guess would never end).
 */
function roadToPull(g: Game, w: WalkView): number {
  const z = g.zone;
  const n = z.track[z.outing];
  if (z.phase === 'wait') return Math.max(0, stepWaitMs(g) - z.t) * ROAD_SPEED * roadK(g) + prepPx(g, n) + approachPx(g, n);
  // A loot window has skipped part of the walk already.
  return Math.max(0, prepPx(g, n) + WALK_PX + approachPx(g, n) - (z.phase === 'loot' ? w.from?.skip ?? 0 : 0));
}

/**
 * One frame (after the walk's): the pack the walk leads to takes its spot on the ground, out of sight past the right edge,
 * and the road brings it in. Out of sight the spot follows the guess; once in sight it stays put.
 */
export function trackPack(g: Game, w: WalkView): void {
  const z = g.zone;
  if (g.mode !== 'zone') {
    w.pack = null;
    return;
  }
  const step = z.track[z.outing];
  const walking = z.phase === 'wait' || z.phase === 'loot' || z.phase === 'rest' || z.phase === 'cast';
  let p = w.pack;
  if (p && (p.track !== z.track || p.step !== step)) p = w.pack = null;
  // The pull under way keeps the pack it was walked into (the drawn one), any other fight drops it.
  if (!walking) {
    if (z.phase !== 'come') w.pack = null;
    return;
  }
  // Seen, the forecast is final: a group that changed since is the fade's case, not a pack that changes its look in sight.
  if (!p?.seen) {
    const key = `${z.outing}|${g.rng.zone.state}|${g.group.map((m) => m.name).join(',')}|${g.player.level}`;
    if (!p || (p.key !== key && g.time - p.at >= REFORECAST_MS)) {
      const look = foreseePack(g);
      if (!look) return void (w.pack = null);
      p = w.pack = { gx: 0, seen: false, fade: false, born: g.time, step, track: z.track, look, key, at: g.time, delta: NaN };
    }
  }
  if (!p || p.seen) return;
  const gx = w.x + OX + HALT_X + roadToPull(g, w);
  sight(p, gx, Math.round(gx) - Math.round(w.x), -leadOf(p.look), w.moved, g.time);
}

/** How much of the pack shows, when it fades in (it came into sight without the ground bringing it). */
export const packAlpha = (p: RoadPack, now: number): number => sightAlpha(p, now, PACK_FADE_MS);

/** The sim's pack matches the one seen on the road: the same creature and count (or the same enemy players). */
function matches(p: RoadPack, f: NonNullable<Game['zone']['fight']>): boolean {
  if (p.look.kind === 'mob') return !f.pvp && f.mob?.display === p.look.display && f.mobs === p.look.mobs;
  if (!f.pvp) return false;
  const sorted = pvpOrder(p.look.enemies);
  return sorted.length === f.pvp.length && sorted.every((e, i) => e.name === f.pvp![i].name);
}

/**
 * The incoming pack when the pull begins and the road already holds it: where its origin stands on screen (the sim's `mobX`
 * plus the part of the forecast's difference not yet absorbed: the residual of the guess goes away as the pack approaches, a
 * few px, never a sprint), and how much of it shows. Null: no pack seen, or not the one that came (the pack fades in as it can).
 */
export function comingPack(g: Game, w: WalkView, mobX: number): { mobX: number; alpha: number } | null {
  const z = g.zone;
  const p = w.pack;
  const F = z.fight;
  if (z.phase !== 'come' || !p || !p.seen || !w.pull || !F || !matches(p, F)) return null;
  if (Number.isNaN(p.delta)) p.delta = packX(w, p) - mobX;
  const P = CONFIG.zone.pace;
  const k = Math.max(0, Math.min(1, (z.mobX - HALT_X) / (P.mobStartX - HALT_X)));
  return { mobX: mobX + Math.round(p.delta * k), alpha: packAlpha(p, g.time) };
}
