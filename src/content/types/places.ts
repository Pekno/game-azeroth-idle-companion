/*
 * Where things are (issue #284, the second sub-issue of #24): positions from the dump, in the world's own yards, for the quest log to walk
 * on (#285 reads them; nothing in `src/sim` does yet). Every number is the dump's `position_x` / `position_y` rounded to a yard: x runs
 * north, y runs west (a point is `[x, y]`, never `[y, x]`), the continent is the zone's `extent.map`.
 */

/**
 * A cluster of spawn points: `[x, y, r, n]`, the centre in yards, the radius in yards (how far its farthest point lies from the centre,
 * 0 for a lone point) and how many points it holds (a pool's points all count: they are where the creature can stand).
 */
export type Spot = [x: number, y: number, r: number, n: number];

/**
 * The spots of one thing in one zone. `zone` is missing when it is the quest's own zone (the zone whose list holds the quest, or the
 * landmark's zone), a `zone:<AreaTable id>` of the world when it stands in another zone of it; `map` (0 Eastern Kingdoms, 1 Kalimdor) when
 * it stands in none of the world's 39 zones (a capital's street outside every zone's box, a city of the other continent): its coordinates are
 * still real. Never both.
 */
export interface Place {
  zone?: string;
  map?: number;
  at: Spot[];
}

/**
 * Where a zone's picture lies in the world: the client's UiMapAssignment box of its area, in yards (`box` is `[minX, minY, maxX, maxY]`).
 * A point `[x, y]` is at `u = (maxY - y) / (maxY - minY)` across the picture from its left edge and `v = (maxX - x) / (maxX - minX)` down
 * from its top, both 0..1: north is up and west is on the left (y runs west).
 */
export interface ZoneExtent {
  map: number;
  box: [minX: number, minY: number, maxX: number, maxY: number];
}

/** A service NPC at one of its spawn points (a creature of the dump: `entry` its creature_template entry). `side` when only one side's heroes may use it. */
export interface Landmark {
  entry: number;
  name: string;
  at: [x: number, y: number];
  side?: 'alliance' | 'horde';
}

/**
 * The places a zone's heroes walk to: the innkeepers, the flight masters and the vendors that sell food or drink (each at its own spawn points), and the
 * graveyards the dump links to the zone (`game_graveyard_zone`, positions in `world_safe_locs`: a Landmark whose `entry` is the safe location's id, `name`
 * its name, `side` the faction that may use it; one may stand outside the zone's box: it is where a ghost wakes).
 */
export interface ZonePlaces {
  inns: Landmark[];
  flights: Landmark[];
  vendors: Landmark[];
  graveyards: Landmark[];
}

/**
 * Where a quest starts and ends. A list missing means the dump gives no usable spot for it (the importer's `quest-places.txt` says why).
 * `from` says what `giver` is: missing, the giver's own spawn points; `object` a game object (a wanted poster, a book); `drop` the places the item
 * that starts the quest drops (the giver is an item); `escort` where the escortee stands (the giver has no spawn of its own).
 */
export interface QuestAt {
  giver?: Place[];
  from?: 'object' | 'drop' | 'escort';
  ender?: Place[];
}
