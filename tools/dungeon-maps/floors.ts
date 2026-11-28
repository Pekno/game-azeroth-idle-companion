/*
 * The dungeons' and raids' real maps: the Classic Era client's floor pictures (Interface/WorldMap/<Instance>/), placed
 * with retail's UiMap tables (UiMapAssignment: a yard box per floor and the WMO groups it covers), which Classic Era's
 * tables lack (the owner, 2026-11-22, issue #226). Pure: the export (index.ts) writes local/client/dungeon-maps/maps.json
 * with what this reads; the importer (tools/import-cmangos/dungeons.ts) puts each spawn on its floor and in its
 * picture's frame with it.
 */

/** A world box in yards: [minX, minY, minZ, maxX, maxY, maxZ] (UiMapAssignment.Region's order). */
export type Region = [number, number, number, number, number, number];

/** One UiMapAssignment row of a floor: the WMO group it covers (0: the box alone) and its box. */
export interface FloorRow {
  group: number;
  region: Region;
}

/** A floor: one retail UiMap of the instance, its picture and where it lies. */
export interface Floor {
  /** Retail's UiMap id: the floor's id and its picture's name (`<uiMap>.webp`). */
  uiMap: number;
  /** The floor's name in the client's floor menu (UiMapGroupMember), else the map's. */
  name: string;
  /** The floor's number in its pictures' file names (`<Instance><n>_<tile>.blp`; 0 for a single unnumbered map). */
  n: number;
  /** The picture's yard box: the UiMap's rows share it (only their heights differ). */
  region: Region;
  rows: FloorRow[];
  /**
   * The Classic floor retail no longer places (index.ts CLASSIC_FLOORS) that holds the points in a WMO group no floor of
   * the instance names, which `assignFloors` sends to it.
   */
  unplaced?: boolean;
}

/** A WMO group's box in the world, with its MOGP.groupID. */
export interface GroupBox {
  id: number;
  box: Region;
}

/** A boss's entry in retail's Encounter Journal: where the client's map prints it (0..1 across and down the floor's picture). */
export interface JournalBoss {
  name: string;
  /** The floor's retail UiMap id (one of the instance's `floors`). */
  uiMap: number;
  u: number;
  v: number;
}

/** What maps.json holds per instance map id. */
export interface InstanceMaps {
  floors: Floor[];
  groups: GroupBox[];
  /** The Encounter Journal's bosses placed on these floors (retail's JournalEncounter.Map), for the bosses no spawn of the dump holds. */
  encounters?: JournalBoss[];
}

/** maps.json: the retail build read, and each instance map's floors and WMO groups. */
export interface MapsFile {
  build: string | null;
  maps: Record<string, InstanceMaps>;
}

/** The pictures' frame: the visible part of the 4×3 stitched 256-pixel tiles, as the zone maps (WORLD_ART.frame). */
export const FLOOR_FRAME = [1002, 668] as const;

/** Half of the world's span in yards: an ADT placement's x and z are measured from the map's corner. */
const HALF = 17066.666;

/**
 * A WMO group's bounding box (its WMO's own frame: x, y flat, z up) turned into a world box by its placement as an
 * ADT's MODF stores it (position x, y up, z, from the map's corner; rotation in degrees about y). The turn is the yaw
 * plus a half turn, the one that puts every spawn of the Deadmines and Ahn'Qiraj in a group (measured on the export,
 * 2026-11-22). A WDT's global WMO (`global`) is placed from the world's origin: every one of the instances' sits at
 * (0, 0, 0) unturned, which the same half turn makes the world's frame negated (every spawn of Blackrock Spire and
 * Gnomeregan in a group); another placement of one is refused rather than guessed.
 */
export function worldBox(pos: readonly number[], rotY: number, min: readonly number[], max: readonly number[], global = false): Region {
  if (global && pos.some((v) => v !== 0)) throw new Error(`a global WMO placed at ${pos.join(', ')}: only the origin is known`);
  const cx = global ? 0 : HALF - pos[2];
  const cy = global ? 0 : HALF - pos[0];
  const cz = pos[1];
  const th = ((rotY + 180) * Math.PI) / 180;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const lx of [min[0], max[0]])
    for (const ly of [min[1], max[1]]) {
      xs.push(cx + Math.cos(th) * lx - Math.sin(th) * ly);
      ys.push(cy + Math.sin(th) * lx + Math.cos(th) * ly);
    }
  return [Math.min(...xs), Math.min(...ys), cz + min[2], Math.max(...xs), Math.max(...ys), cz + max[2]];
}

const inBox = (r: Region, x: number, y: number, z: number, dz = 0) => x >= r[0] && x <= r[3] && y >= r[1] && y <= r[4] && z >= r[2] - dz && z <= r[5] + dz;
const volume = (r: Region) => (r[3] - r[0]) * (r[4] - r[1]) * Math.max(1, r[5] - r[2]);

/** How far above or below a group's box a spawn still counts as in it (a creature stands on the floor, its origin just over it). */
const Z_SLACK = 2;

/**
 * Each point's floor (an index into `floors`), as the client finds the player's: the smallest WMO group whose box holds
 * it, then the floor whose row names that group and whose box holds the point (a group no floor names: the instance's
 * `unplaced` floor, else the next smallest group holding the point that a floor names); else a floor whose row is a box alone
 * holding it (an outdoor floor); else the floor of the nearest point placed so far (a group retail names on no floor:
 * a Classic group, or a corridor between two). A single floor takes every point.
 */
export function assignFloors(points: ReadonlyArray<{ x: number; y: number; z: number }>, maps: InstanceMaps): number[] {
  const { floors, groups } = maps;
  if (floors.length === 1) return points.map(() => 0);
  const named = (id: number) => floors.some((fl) => fl.rows.some((r) => r.group === id));
  const unplaced = floors.findIndex((fl) => fl.unplaced);
  const placed = points.map((p) => {
    const holding = groups.filter((b) => inBox(b.box, p.x, p.y, p.z, Z_SLACK)).sort((a, b) => volume(a.box) - volume(b.box));
    // A group no floor names belongs to the floor retail dropped (Upper Blackrock Spire), when the instance has one.
    if (holding.length && unplaced >= 0 && !named(holding[0].id)) return unplaced;
    // Else the smallest group a floor names holding the point: a group retail names on no floor lies inside a larger one
    // a floor names (the Temple of Ahn'Qiraj's Skeram platform, group 20071, inside The Temple Gates' 13627).
    for (const g of holding) {
      const f = floors.findIndex((fl) => fl.rows.some((r) => r.group === g.id && inBox(r.region, p.x, p.y, p.z)));
      if (f >= 0) return f;
    }
    const plain = floors.findIndex((fl) => fl.rows.some((r) => r.group === 0 && inBox(r.region, p.x, p.y, p.z)));
    return plain;
  });
  const known = placed.flatMap((f, i) => (f >= 0 ? [i] : []));
  return placed.map((f, i) => {
    if (f >= 0) return f;
    let best = -1;
    let bd = Infinity;
    for (const j of known) {
      // Height counts double: two floors over each other are a few yards apart in height, far apart along the ground.
      const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y, 2 * (points[i].z - points[j].z));
      if (d < bd) {
        bd = d;
        best = placed[j];
      }
    }
    return best >= 0 ? best : floorHolding(floors, points[i]);
  });
}

/** The first floor whose picture's box holds the point (ignoring height), else the first floor. */
function floorHolding(floors: readonly Floor[], p: { x: number; y: number }): number {
  const f = floors.findIndex((fl) => p.x >= fl.region[0] && p.x <= fl.region[3] && p.y >= fl.region[1] && p.y <= fl.region[4]);
  return Math.max(0, f);
}

/** The inverse of `onPicture`: the world x and y under a picture's fraction. */
export function fromPicture(floor: Pick<Floor, 'region'>, u: number, v: number): { x: number; y: number } {
  const [x0, y0, , x1, y1] = floor.region;
  return { x: x1 - v * (x1 - x0), y: y1 - u * (y1 - y0) };
}

/**
 * A world point in its floor's picture, as a fraction of the frame (0..1 across, 0..1 down): the client's maps face
 * north, so across is the world's y falling and down the world's x falling.
 */
export function onPicture(floor: Pick<Floor, 'region'>, x: number, y: number): { u: number; v: number } {
  const [x0, y0, , x1, y1] = floor.region;
  return { u: (y1 - y) / (y1 - y0), v: (x1 - x) / (x1 - x0) };
}
