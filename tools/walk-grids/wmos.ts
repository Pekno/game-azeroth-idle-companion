import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WALK_CELL } from '../../src/content/walk-grids.ts';

/*
 * The pieces of the zones that are not terrain (issue #302, docs/content/walk-grids.md, « The decks »): the WMOs the client's map tiles place, among them the
 * bridges and docks (a deck over water or a gorge) and the caves and tunnels (a floor through a mountain, Timbermaw Hold's among them). Terrain alone says water
 * or a slope where the client's players walk on a plank or through a hill; the floors of these WMOs, put on the grid, say where they cannot.
 *
 * Two files of local/client/terrain/, written by `npm run walk-grids -- export` through the bake's wow.export (tools/bake-models/wowexport/control.cjs):
 * `wmos.json`, the placements the zones' tiles hold (`{ azeroth: MapWmo[], kalimdor: MapWmo[] }`, as the tiles store them), and `wmo-walkable/<name>.json`, each
 * chosen WMO's triangles that could be stood on, in its own frame. This file turns the two into triangles of the world.
 */

/** A placement, as the client's tile stores it: the position in the tile's axes (x west, y up, z south: `17066.67 - z` is the world's x, `17066.67 - x` its y), the rotation in degrees, the scale over 1024. */
export interface Placement {
  file: string;
  uid: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}

/** A WMO's triangles that could be stood on, group by group: nine floats a triangle, in the WMO's own frame (x, y flat, z up). */
export interface Walkable {
  file: string;
  groups: Array<{ index: number; id?: number; tris?: number[]; error?: string }>;
}

/** Half the map's width in yards: the world's origin sits at the middle of the 64 x 64 tiles. */
export const WORLD_HALF = 32 * (1600 / 3);

/**
 * The WMOs whose floors are put on the grid: the bridges (a deck over a river or a gorge), the docks, platforms, ramps and stairs of the zones' own doodad folders,
 * and the caves, mines and tunnels the client builds as WMOs under the hills (the Timbermaw Hold's tunnel pieces, the dwarven tunnels, the dens). A building's
 * floors stay out: its rooms are not modelled (docs/content/walk-grids.md, « What the grid does not hold »).
 */
export function isDeck(file: string): boolean {
  const f = file.toLowerCase();
  if (/bridge/.test(f)) return true;
  if (/collidable ?doodads/.test(f) && /(dock|pier|plank|walkway|platform|ramp|stair|causeway|branch)/.test(f)) return true;
  if (/dungeon\/md_(cavetunnels|dwarven tunnels|timbermawhold|mountaincave|caveden|goldmine|spidermine|hordemine)\//.test(f)) return true;
  // The models the islands' evidence names (tools/walk-grids/islands.ts): hives, ogre mounds, the Plaguewood tunnel, Thunder Bluff's mesas, the Dire Maul compound, Blackrock's halls.
  return /(dungeon\/md_(hive|ogremound|stratholme_plaguewood_tunnel)\/|kalimdor\/thunderbluff\/|dungeon\/kl_diremaul\/kl_diremaul\.wmo|dungeon\/az_blackrock\/blackrock\.wmo)/.test(f);
}

/**
 * The placements the places prove are ground (issue #318, tools/walk-grids/ground-wmos.json): a town, a dock or a building whose floors a place of the zone (an
 * inn, a flight master, a vendor, a quest giver or ender) stands on, at the height of its spawn in the dump, while the terrain there is water, blocked, or a pocket
 * of land the road does not reach. `{ "<the placement's uid>": { file, why } }`: one placement, never every copy of the model (the same house stands in a dozen
 * villages); `why` is the evidence for the reader, the build reads the keys. `hand` marks an entry written by hand (a floor the client's data proves another way: Auberdine's inn, whose
 * upper floor is where the pier meets the town), which `towns --write` keeps.
 */
export const GROUND_PLACEMENTS: Record<string, { file: string; why: string; hand?: boolean }> = JSON.parse(readFileSync(new URL('./ground-wmos.json', import.meta.url), 'utf8'));

/** Whether a placement's floors are put on the grid: its model is a deck (`isDeck`), or the places prove this very placement is ground. */
export const isDeckPlacement = (p: Placement): boolean => isDeck(p.file) || String(p.uid) in GROUND_PLACEMENTS;

/** The file name a WMO's triangles are kept under. */
export const walkableName = (file: string): string => file.toLowerCase().replace(/^world\/wmo\//, '').replace(/[^a-z0-9]+/g, '_').replace(/_wmo$/, '') + '.json';

export function readPlacements(dir: string): Record<string, Placement[]> | null {
  const file = join(dir, 'wmos.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Placement[]>) : null;
}

export function writeWalkable(dir: string, w: Walkable): void {
  mkdirSync(join(dir, 'wmo-walkable'), { recursive: true });
  writeFileSync(join(dir, 'wmo-walkable', walkableName(w.file)), JSON.stringify(w));
}

export function readWalkable(dir: string, file: string): Walkable | null {
  const p = join(dir, 'wmo-walkable', walkableName(file));
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Walkable) : null;
}

/**
 * A WMO vertex in the world. The file's vertex (x, y, z up) is put in the tile's axes as the client's loaders do ((x, z, -y)), turned by the placement, the tile's
 * rotation order (about Y by `ry - 90`, then Z by `-rz`, then X by `rx`, in degrees, the scale applied first) and moved to its position; then the tile's axes are
 * the world's (x north = `WORLD_HALF - z`, y west = `WORLD_HALF - x`, the height the tile's y).
 */
export function toWorld(p: Placement, v: readonly [number, number, number]): [number, number, number] {
  const s = p.scale / 1024 || 1;
  let x = v[0] * s;
  let y = v[2] * s;
  let z = -v[1] * s;
  const rad = (d: number): number => (d * Math.PI) / 180;
  // Rx(rx)
  let c = Math.cos(rad(p.rotation[0]));
  let n = Math.sin(rad(p.rotation[0]));
  [y, z] = [y * c - z * n, y * n + z * c];
  // Rz(-rz)
  c = Math.cos(rad(-p.rotation[2]));
  n = Math.sin(rad(-p.rotation[2]));
  [x, y] = [x * c - y * n, x * n + y * c];
  // Ry(ry - 90)
  c = Math.cos(rad(p.rotation[1] - 90));
  n = Math.sin(rad(p.rotation[1] - 90));
  [x, z] = [x * c + z * n, -x * n + z * c];
  return [WORLD_HALF - (p.position[2] + z), WORLD_HALF - (p.position[0] + x), p.position[1] + y];
}

/** A triangle of the world: three (x, y, height) corners. */
export type Tri = [number, number, number, number, number, number, number, number, number];

/** The world triangles of a placed WMO's walkable triangles. */
export function worldTris(p: Placement, w: Walkable): Tri[] {
  const out: Tri[] = [];
  for (const g of w.groups) {
    const t = g.tris ?? [];
    for (let i = 0; i + 8 < t.length; i += 9) {
      const a = toWorld(p, [t[i], t[i + 1], t[i + 2]]);
      const b = toWorld(p, [t[i + 3], t[i + 4], t[i + 5]]);
      const c = toWorld(p, [t[i + 6], t[i + 7], t[i + 8]]);
      out.push([...a, ...b, ...c] as Tri);
    }
  }
  return out;
}

/**
 * The cells a triangle covers, calling `mark(row, col, height)` for each: the triangle is sampled every yard (its footprint on the ground, the cell a sample falls
 * in), so that a plank two yards wide still makes a strip of cells that is joined. `x0`, `y0` are the world yards of the grid's north-west corner, as in a grid.
 */
export function rasterize(t: Tri, x0: number, y0: number, rows: number, cols: number, mark: (r: number, c: number, h: number) => void): void {
  const [ax, ay, ah, bx, by, bh, cx, cy, ch] = t;
  const len = Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - ax, cy - ay), Math.hypot(cx - bx, cy - by));
  const steps = Math.max(1, Math.ceil(len));
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps - i; j++) {
      const u = i / steps;
      const v = j / steps;
      const w = 1 - u - v;
      const x = ax * w + bx * u + cx * v;
      const y = ay * w + by * u + cy * v;
      const r = Math.floor((x0 - x) / WALK_CELL);
      const c = Math.floor((y0 - y) / WALK_CELL);
      if (r >= 0 && c >= 0 && r < rows && c < cols) mark(r, c, ah * w + bh * u + ch * v);
    }
  }
}

/** The world triangles of every deck placed on a map (those whose floors were fetched: a missing one is an error, `export` fetches it); `ground` false leaves out the placements the places prove (the build `towns` reads). */
export function deckTris(dir: string, map: string, ground = true): Tri[] {
  const out: Tri[] = [];
  for (const p of readPlacements(dir)?.[map] ?? []) {
    if (!(ground ? isDeckPlacement(p) : isDeck(p.file))) continue;
    const w = readWalkable(dir, p.file.toLowerCase());
    if (!w) throw new Error(`${p.file}: its floors were not fetched (npm run walk-grids -- export)`);
    for (const t of worldTris(p, w)) out.push(t);
  }
  return out;
}
