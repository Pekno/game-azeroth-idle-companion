import { tr } from '../../i18n/index.ts';
import type { BattlegroundDef, PvpSide } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { BgPlace } from './types.ts';

/*
 * A battleground's map as places and travel times (CONFIG.bg.travel): the bases (`def.nodes`) and the two starts, each carrying the
 * graveyard nearest to it. Distances are the dump's yards; a player walks the straight line.
 */

const B = CONFIG.bg;

export const startId = (side: PvpSide): string => `start:${side}`;
export const nodeId = (id: number): string => `node:${id}`;

const dist = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The seven places of `def` (the bases first, then the alliance's start and the horde's). Every graveyard is on the nearest one; a place keeps only the nearest of two. */
export function placesOf(def: BattlegroundDef): BgPlace[] {
  return withGraveyards([
    ...def.nodes.map((n): BgPlace => ({ id: nodeId(n.id), name: n.name, at: n.at, kind: 'base', graveyard: null, map: n.map })),
    ...startsOf(def),
  ], def);
}

/** The two starts of `def`, the alliance's first. */
export const startsOf = (def: BattlegroundDef): BgPlace[] =>
  (['alliance', 'horde'] as const).map((s): BgPlace => ({ id: startId(s), name: s === 'alliance' ? tr('Départ de l’Alliance') : tr('Départ de la Horde'), at: def.start[s].at, kind: 'start', graveyard: null, map: def.start[s].map }));

/** Puts every graveyard of `def` on the nearest of `places` (a place keeps only the nearest of two); returns `places`. */
export function withGraveyards(places: BgPlace[], def: BattlegroundDef): BgPlace[] {
  const best = new Map<string, number>();
  for (const gy of def.graveyards) {
    let to = places[0]!;
    for (const p of places) if (dist(p.at, gy.at) < dist(to.at, gy.at)) to = p;
    const d = dist(to.at, gy.at);
    if (best.has(to.id) && best.get(to.id)! <= d) continue;
    best.set(to.id, d);
    to.graveyard = { id: gy.id, ...(gy.side ? { side: gy.side } : {}) };
  }
  return places;
}

/** A player's speed in yards a second: on foot, with a mount from the level of each `travel.mount` row. */
export function speedAt(level: number): number {
  let k = 1;
  for (const [from, m] of B.travel.mount) if (level >= from) k = m;
  return B.travel.footYdS * k;
}

/** Ms to walk from `a` to `b` at `level`: the distance × `roadK` ÷ speed (`onFoot`: the foot's, whatever his mount). */
export function travelMs(a: BgPlace, b: BgPlace, level: number, onFoot = false): number {
  return Math.round(((dist(a.at, b.at) * B.travel.roadK) / (onFoot ? B.travel.footYdS : speedAt(level))) * 1000);
}
