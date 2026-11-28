import { LAYOUT_H, LAYOUT_W } from '../../src/content/types.ts';
import { assignFloors, onPicture, type InstanceMaps } from '../dungeon-maps/floors.ts';
import { assignWings, wingFloorBy, wingsOf, type DungeonInput } from '../import-cmangos/dungeons.ts';

/*
 * Where an instance's monsters stand on its layout's maps (the workshop's Dungeons tab, « Monsters »): each spawn of
 * the dump projected as the importer places a route point (`spot()` in import-cmangos/dungeons.ts): its floor from
 * `assignFloors`, its place in that floor's picture scaled to the layout's frame and kept EDGE units from the border.
 * Pure: dump.ts reads the dump, api.ts serves the dots.
 */

/** The importer's margin from the frame's border (dungeons.ts EDGE). */
const EDGE = 1;

export interface SpawnPoint {
  guid: number;
  entry: number;
  x: number;
  y: number;
  z: number;
}

export interface CreatureInfo {
  name: string;
  minLevel: number;
  maxLevel: number;
  /** creature_template.Rank: 0 normal, 1 elite, 2 rare elite, 3 boss, 4 rare. */
  rank: number;
}

/** A monster's spawn on a layout floor, in the layout's own frame. */
export interface SpawnDot extends CreatureInfo {
  guid: number;
  entry: number;
  x: number;
  y: number;
  /** An index into the layout's `floors`. */
  f: number;
}

/**
 * The spawns on the layout's floors. `floorBy` (each spawn's index into the instance's floors) places them as a wing
 * whose config names its floors does (one floor, or floors by height). A spawn on a floor the layout doesn't show is dropped, as is one whose
 * creature the dump doesn't know.
 */
export function projectSpawns(spawns: readonly SpawnPoint[], maps: InstanceMaps, layoutFloors: ReadonlyArray<{ map: number }>, creature: (entry: number) => CreatureInfo | undefined, floorBy?: (p: SpawnPoint) => number): SpawnDot[] {
  const floorOf = floorBy === undefined ? assignFloors(spawns, maps) : spawns.map(floorBy);
  const at = (t: number, size: number) => Math.round(Math.max(EDGE, Math.min(size - EDGE, t * size)) * 10) / 10;
  const out: SpawnDot[] = [];
  spawns.forEach((s, i) => {
    const fl = maps.floors[floorOf[i]];
    const f = fl ? layoutFloors.findIndex((x) => x.map === fl.uiMap) : -1;
    const c = creature(s.entry);
    if (f < 0 || !c) return;
    const { u, v } = onPicture(fl, s.x, s.y);
    out.push({ guid: s.guid, entry: s.entry, x: at(u, LAYOUT_W), y: at(v, LAYOUT_H), f, name: c.name, minLevel: c.minLevel, maxLevel: c.maxLevel, rank: c.rank });
  });
  return out;
}

/** The dots of the wing an instance id names (`dungeon:<map>`, `dungeon:<map>:<wing>`, `raid:<map>`), on the layout's floors, from the dungeon pass's input. */
export function wingDots(input: DungeonInput, id: string, layoutFloors: ReadonlyArray<{ map: number }>): SpawnDot[] {
  const m = /^(?:dungeon|raid):(\d+)(?::(\d+))?$/.exec(id);
  const d = m ? input.cfg.dungeons.find((x) => x.map === Number(m[1])) : undefined;
  if (!m || !d) throw new Error(`${id}: no such instance in the importer's config`);
  const map = Number(m[1]);
  const maps = input.maps.maps[String(map)];
  if (!maps) throw new Error(`map ${map} has no floors in the dungeon maps: npm run dungeon-maps -- export`);
  const all = input.spawns.filter((s) => s.map === map).sort((a, b) => a.guid - b.guid);
  const wings = wingsOf(d, input.triggers, all);
  const k = m[2] ? Number(m[2]) - 1 : 0;
  if (!wings[k]) throw new Error(`${id}: map ${map} has ${wings.length} wing${wings.length === 1 ? '' : 's'}`);
  const wingOf = assignWings(wings, all, input.cfg.dungeonMap.link);
  wings.forEach((w, j) => all.forEach((s, i) => w.cfg.bosses?.includes(s.entry) && (wingOf[i] = j)));
  const mine = all.filter((_, i) => wingOf[i] === k);
  return projectSpawns(mine, maps, layoutFloors, input.creature, wingFloorBy(maps, map, wings[k].cfg));
}
