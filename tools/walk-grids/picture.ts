import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { BASE, buildContent, type Content } from '../../src/content/index.ts';
import { bit, parseWalkGrids, STEP_DIRS, WALK_CELL } from '../../src/content/walk-grids.ts';
import { routeBetween } from '../../src/sim/zone/path.ts';
import { loadWorld } from '../lib/content.ts';
import { zonePlaces } from './places.ts';

/*
 * A picture of a grid's levels (issue #321, `npm run walk-grids -- picture <zone> <x> <y> <yards> [--grid <file>] [--from x,y --to x,y] [--out <png>]`): the cells within
 * `yards` of (x, y), 4 to 20 pixels a cell. Blocked dark, the ground's layer grey-green, the water blue, the floors' layer orange, a cell with both layers purple, the steps
 * between them white, the links red (a lift's two ends ringed), the zone's places yellow, and the route between two points of the world in black (a ride in red).
 */


export function picture(opts: { gridFile: string; zone: string; x: number; y: number; yards: number; out: string; from?: [number, number]; to?: [number, number] }): void {
  const grids = parseWalkGrids(new Uint8Array(gunzipSync(readFileSync(opts.gridFile))));
  const content = buildContent(BASE, loadWorld(), grids) as Content;
  const g = grids[opts.zone];
  const N = g.rows * g.cols;
  const half = Math.ceil(opts.yards / WALK_CELL);
  const r0 = Math.floor((g.x0 - opts.x) / WALK_CELL) - half;
  const c0 = Math.floor((g.y0 - opts.y) / WALK_CELL) - half;
  const W = 2 * half + 1;
  const SCALE = Math.max(4, Math.floor(700 / W));
  const png = new PNG({ width: W * SCALE, height: W * SCALE });
  const put = (px: number, py: number, c: readonly [number, number, number]): void => {
    if (px < 0 || py < 0 || px >= png.width || py >= png.height) return;
    const o = (py * png.width + px) * 4;
    png.data[o] = c[0];
    png.data[o + 1] = c[1];
    png.data[o + 2] = c[2];
    png.data[o + 3] = 255;
  };
  const cellBox = (k: number): [number, number] => {
    const kp = k % N;
    const r = Math.floor(kp / g.cols);
    return [(kp - r * g.cols - c0) * SCALE, (r - r0) * SCALE];
  };
  const fill = (k: number, c: readonly [number, number, number], inset = 0): void => {
    const [px, py] = cellBox(k);
    for (let i = inset; i < SCALE - inset; i++) for (let j = inset; j < SCALE - inset; j++) put(px + i, py + j, c);
  };
  for (let r = r0; r < r0 + W; r++) {
    for (let c = c0; c < c0 + W; c++) {
      const k = r * g.cols + c;
      if (r < 0 || c < 0 || r >= g.rows || c >= g.cols) {
        fill(Math.max(0, Math.min(N - 1, k)), [0, 0, 0]);
        continue;
      }
      const p0 = bit(g.pass, k);
      const p1 = (g.floors ?? []).some((f) => bit(f, k)) ? 1 : 0;
      const col: [number, number, number] = p0 && p1 ? [170, 90, 200] : p1 ? [235, 150, 40] : p0 ? (bit(g.water, k) ? [60, 100, 190] : [95, 125, 85]) : [30, 30, 30];
      fill(k, col);
    }
  }
  for (const s of g.steps ?? []) {
    const cell = s.node % N;
    const r = Math.floor(cell / g.cols);
    const c = cell - r * g.cols;
    STEP_DIRS.forEach(([dr, dc], d) => {
      if (s.mask & (1 << d)) fill((r + dr) * g.cols + c + dc, [255, 255, 255], 1);
    });
    fill(cell, [255, 235, 160], 1);
  }
  for (const l of g.links) for (const k of [l.a, l.b]) fill(k, [230, 30, 30]);
  const zone = content.zones.find((z) => z.id === opts.zone)!;
  for (const p of zonePlaces(zone as never)) {
    const r = Math.floor((g.x0 - p.x) / WALK_CELL);
    const c = Math.floor((g.y0 - p.y) / WALK_CELL);
    if (r >= 0 && c >= 0 && r < g.rows && c < g.cols) fill(r * g.cols + c, [255, 255, 0], 1);
  }
  if (opts.from && opts.to) {
    const route = routeBetween({ content, player: { zone: opts.zone } } as never, opts.from, opts.to, opts.zone);
    if (route) {
      const toPx = (pt: [number, number]): [number, number] => [((g.y0 - pt[1]) / WALK_CELL - c0) * SCALE, ((g.x0 - pt[0]) / WALK_CELL - r0) * SCALE];
      route.segs.forEach((s, i) => {
        const [ax, ay] = toPx(route.pts[i]);
        const [bx, by] = toPx(route.pts[i + 1]);
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
        for (let t = 0; t <= steps; t++) put(Math.round(ax + ((bx - ax) * t) / steps), Math.round(ay + ((by - ay) * t) / steps), s.kind === 'ride' ? [255, 0, 255] : s.kind === 'water' ? [0, 255, 255] : [0, 0, 0]);
      });
      console.log(`route: ${Math.round(route.yd)} yd (land ${Math.round(route.landYd)}, swum ${Math.round(route.waterYd)}), ${route.segs.filter((s) => s.kind === 'ride').length} rides (${route.rideMs} ms)`);
    } else console.log('no route');
  }
  mkdirSync(dirname(opts.out), { recursive: true });
  writeFileSync(opts.out, PNG.sync.write(png));
  console.log(opts.out);
}
