/**
 * The walkable grids (issue #286, docs/content/walk-grids.md): one per zone, cut out of the client's terrain by `npm run walk-grids -- build` and kept in the
 * pictures' store (`src/assets/walk-grids.bin.gz`), fetched at boot beside the world. A cell is a square of `WALK_CELL` yards (the terrain's own vertex spacing),
 * land, water (swum) or blocked (a terrain hole, magma, a slope over the tool's limit): `pass` says a cell can be stood on (land or water), `water` which of those
 * are swum. Only the zone's main component is kept passable: what the hero cannot reach is blocked.
 */
export interface WalkLink {
  /** The cell the link leaves and the cell it arrives at (row * cols + col), both passable; a link is walked both ways. */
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
  links: WalkLink[];
}

/** The grids by zone id (`ZoneDef.id`). Content with none (the synthetic test dump) walks straight lines. */
export type WalkGrids = Record<string, WalkGrid>;
