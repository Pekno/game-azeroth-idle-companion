/**
 * The walkable grids (issue #286, docs/content/walk-grids.md): one per zone, cut out of the client's terrain by `npm run walk-grids -- build` and kept in the
 * pictures' store (`src/assets/walk-grids.bin.gz`), fetched at boot beside the world. A cell is a square of `WALK_CELL` yards (the terrain's own vertex spacing),
 * land, water (swum) or blocked (a terrain hole, magma, a slope over the tool's limit): `pass` says a cell can be stood on (land or water), `water` which of those
 * are swum. Only the zone's main component is kept passable: what the hero cannot reach is blocked.
 */
export interface WalkLink {
  /** The node the link leaves and the node it arrives at, both passable; a link is walked both ways. A node of the ground layer is its cell (row * cols + col), a node of the floors' layer is `rows * cols + cell`. */
  a: number;
  b: number;
  /** The ride, in ms of game time at any speed (a lift's cycle, or the straight distance at the walk's speed for a link the tool made). */
  ms: number;
  /** Where the link comes from: the dump's lifts, the committed `tools/walk-grids/links.json`, or the tool's own join of an island to the main land. */
  kind: 'lift' | 'hand' | 'auto';
}

export interface WalkGrid {
  rows: number;
  cols: number;
  /** The world yards (x north, y west) of the grid's north-west corner: row r covers x from x0 - r * cell down, column c covers y from y0 - c * cell down. */
  x0: number;
  y0: number;
  /** One bit a cell (bit `k & 7` of byte `k >> 3`, k = row * cols + col): the cell can be stood on. */
  pass: Uint8Array;
  /** One bit a cell: the cell is water (always passable too). */
  water: Uint8Array;
  /**
   * The levels (issue #321): the plane above holds the ground (and the floors at its height); a floor that stands high over the ground or has none under it (a mesa's
   * top, a rope bridge's span, a tunnel under a hill) is in a plane of its own, one bit a cell as `pass`, its nodes numbered `layer * rows * cols + cell` (layer 1 is
   * `floors[0]`). Each connected surface has one layer, and two surfaces that overlap or touch in the plan have two. A walker stays on its layer and passes to
   * another only where `steps` says (a floor meeting the ground at its height) or by a link (a lift). Absent: one layer.
   */
  floors?: Uint8Array[];
  /** The floor nodes that meet the ground: `node` is `layer * rows * cols + cell`, bit `d` of `mask` says its neighbour `d` (`STEP_DIRS`) is a ground cell it steps to. */
  steps?: Array<{ node: number; mask: number }>;
  /** A cell with several layers is entered, by a place found there, on the layer that stands at the height of its spawn (the lowest layer when it is not here). */
  prefs?: Array<{ cell: number; layer: number }>;
  links: WalkLink[];
}

/** The grids by zone id (`ZoneDef.id`). Content with none (the synthetic test dump) walks straight lines. */
export type WalkGrids = Record<string, WalkGrid>;
