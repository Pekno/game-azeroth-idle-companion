import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toWorld, worldTris, walkableName, type Placement, type Tri, type Walkable } from './wmos.ts';

/*
 * The M2 doodads the zones' tiles place (issue #312, docs/content/walk-grids.md, « The doodads »): the rope bridges, planks, docks, ramps and stairs a tile places
 * as models, not as WMOs. Two files of local/client/terrain/, written by `npm run walk-grids -- export` through the bake's wow.export (control.cjs):
 * `doodads.json`, every M2 the zones' tiles place (`{ azeroth: MapDoodad[], kalimdor: MapDoodad[] }`, the tile's own MDDF rows), and `m2-walkable/<name>.json`,
 * each chosen model's collision triangles that could be stood on, in its own frame (the file shape of a WMO's, `Walkable`, one group).
 */

/** An M2 placement as the tile stores it: the same fields as a WMO's (`Placement`), toWorld puts it in the world. */
export type Doodad = Placement & { flags?: number };

/**
 * The models whose collision is ground a player walks on: the kinds the client itself places to cross or climb something. **By name**, because the client keeps
 * no flag for it: a bridge, a plank, a dock or its boardwalk, a ramp, stairs and the Thousand Needles' hanging bridges. A fence, a tent, a tree or a rock is
 * left out (a rock's top is the climb of a cliff the cell grid does not model); the models stamped are listed by `npm run walk-grids -- doodads`.
 */
export function isGroundDoodad(file: string): boolean {
  const f = file.toLowerCase();
  if (/(\/bricks\/|jaguarstatue|lantern)/.test(f)) return false;
  return /(bridge|boardwalk|\/docks?\/|\/dockpieces\/.*(boardwalk|plank)|smalldock|dockramp|woodenstairs|steppingstone)/.test(f);
}

/** A ground doodad's triangles are kept within this many degrees of the vertical: the client's own walkable slope (50°), as a WMO deck's are 75° (a plank is flat, a rope bridge sags). */
export const GROUND_DEG = 50;

export function readDoodads(dir: string): Record<string, Doodad[]> | null {
  const file = join(dir, 'doodads.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Doodad[]>) : null;
}

export function writeDoodadWalkable(dir: string, w: Walkable): void {
  mkdirSync(join(dir, 'm2-walkable'), { recursive: true });
  writeFileSync(join(dir, 'm2-walkable', walkableName(w.file)), JSON.stringify(w));
}

export function readDoodadWalkable(dir: string, file: string): Walkable | null {
  const p = join(dir, 'm2-walkable', walkableName(file));
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Walkable) : null;
}

/** The world triangles of every ground doodad placed on a map (`kinds`: the models to stamp, default `isGroundDoodad`); a model whose collision was not fetched is an error. */
export function doodadTris(dir: string, map: string, kinds: (file: string) => boolean = isGroundDoodad): Tri[] {
  const out: Tri[] = [];
  for (const p of readDoodads(dir)?.[map] ?? []) {
    if (!kinds(p.file)) continue;
    const w = readDoodadWalkable(dir, p.file.toLowerCase());
    if (!w) throw new Error(`${p.file}: its collision was not fetched (npm run walk-grids -- export)`);
    out.push(...worldTris(p, w));
  }
  return out;
}

export { toWorld };
