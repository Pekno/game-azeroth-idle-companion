import { bit, WALK_CELL } from '../walk-grids.ts';
import { isObj, isNum, whole } from './context.ts';
import type { Validator } from './context.ts';

/*
 * The walk grids (issue #286): when the content carries any, every zone with a picture's extent has its grid, which covers the extent's box and holds only what the
 * sim reads (planes of the right length, water inside the passable cells, links between passable cells). Content with none walks straight lines and is not checked here.
 */
export const walkGrids: Validator = (ctx) => {
  const { err, p } = ctx;
  const grids = p.walkGrids;
  if (grids === undefined) return;
  if (!isObj(grids)) return err('walkGrids', 'expected an object keyed by zone id');
  const zones = Array.isArray(p.zones) ? p.zones.filter(isObj) : [];
  for (const id of Object.keys(grids)) if (!ctx.zoneIds.has(id)) err(`walkGrids.${id}`, 'no such zone');
  for (const z of zones) {
    const id = z.id as string;
    const extent = isObj(z.extent) ? z.extent : null;
    if (!extent) continue;
    const g = grids[id];
    if (!isObj(g)) {
      err(`walkGrids.${id}`, 'the zone has a picture and no walk grid');
      continue;
    }
    const at = `walkGrids.${id}`;
    const { rows, cols, x0, y0, pass, water, links } = g as Record<string, unknown>;
    if (!(whole(rows) && rows > 0 && whole(cols) && cols > 0 && isNum(x0) && isNum(y0))) {
      err(at, 'expected rows, cols and the corner');
      continue;
    }
    const need = (rows * cols + 7) >> 3;
    if (!(pass instanceof Uint8Array && pass.length === need && water instanceof Uint8Array && water.length === need)) {
      err(at, `expected two planes of ${need} bytes`);
      continue;
    }
    const box = extent.box as number[];
    if (x0 < box[2] - WALK_CELL || y0 < box[3] - WALK_CELL || x0 - rows * WALK_CELL > box[0] + WALK_CELL || y0 - cols * WALK_CELL > box[1] + WALK_CELL) err(at, 'the grid does not cover the zone’s box');
    for (let i = 0; i < need; i++) if (water[i] & ~pass[i]) {
      err(at, 'a water cell is not passable');
      break;
    }
    if (!Array.isArray(links)) {
      err(`${at}.links`, 'expected a list');
      continue;
    }
    links.forEach((l, i) => {
      const k = isObj(l) ? l : {};
      const ok = (c: unknown): boolean => whole(c) && c >= 0 && c < rows * cols && bit(pass, c) === 1;
      if (!(ok(k.a) && ok(k.b) && whole(k.ms) && k.ms >= 0)) err(`${at}.links[${i}]`, 'expected two passable cells and a ride in ms');
    });
  }
};
