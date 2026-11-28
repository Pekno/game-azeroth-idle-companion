import type { BossDef, DungeonDef, FloorPoint, LayoutFloor, LayoutNode, PackDef } from '../content/types.ts';
import { LAYOUT_H, LAYOUT_W } from '../content/types.ts';

/*
 * A run's dungeon map on a 300×200 frame per floor: the dungeon's stored layout, placed by the importer from the real
 * spawn positions on the client's floor pictures (a route of nodes through its packs and bosses to the chest, each on
 * its floor, a graveyard). Pure geometry: the drawing of the map lives in render/dungeon-map.ts.
 */

export const MAP_W = LAYOUT_W;
export const MAP_H = LAYOUT_H;

export interface Point {
  x: number;
  y: number;
}

/** A point on one of the map's floors (`f` indexes `MapLayout.floors`). */
export type Spot = FloorPoint;

export type NodeType = 'start' | 'pack' | 'boss' | 'chest';

/** A route node; nodes without a type are corridor corners. */
export interface RouteNode extends LayoutNode {
  name?: string;
  cleared?: boolean;
  /** A raid's pack node once a pull of it has been won: its monsters still standing, by kind of `def.mobs` (run.ts, CONFIG.raid.pull). */
  left?: number[];
  /** The pack or boss fought there (its loot table, body and level). */
  def?: PackDef | BossDef;
}

export interface MapLayout {
  seed: number;
  floors: LayoutFloor[];
  route: RouteNode[];
  graveyard: Spot;
}

/**
 * The run's map: the dungeon's stored layout (a copy: the run marks its nodes cleared), its pack and boss nodes
 * carrying their PackDef or BossDef and its name. `seed` paints the map's cosmetic noise.
 */
export function layoutOf(dj: Pick<DungeonDef, 'layout' | 'packs' | 'bosses'>, seed: number): MapLayout {
  const L = dj.layout;
  const route = L.route.map((n): RouteNode => {
    const def = n.t === 'pack' ? dj.packs[n.ref ?? -1] : n.t === 'boss' ? dj.bosses[n.ref ?? -1] : undefined;
    return def ? { ...n, name: def.name, def } : { ...n };
  });
  return { seed, floors: L.floors.map((f) => ({ ...f })), route, graveyard: { ...L.graveyard } };
}
