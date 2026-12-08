import type { ZoneDef } from '../../src/content/types.ts';
import type { Cols } from './cols.ts';

/*
 * Where each race starts (issue #285, 2026-12-08): the dump's `playercreateinfo` (race, class, map, zone, position_x, position_y), written into the world as
 * `hero.startAt` (race id -> [x, y] in yards, x then y as every position of the world) and, only where the classes of a race differ in the dump,
 * `hero.startAtClass` (race id -> class id -> [x, y]). Classic starts every class of a race at one spot (a dwarf in Coldridge Valley, an orc in the Valley of Trials),
 * so the second table is empty in the dump we import; it is written all the same so that a dump that differs is not lost.
 * Pure: called by build.ts once the zones have their extents.
 */

export type Pt = [number, number];

export interface StartsInput {
  /** playercreateinfo. */
  table: Cols;
  /** The base's race id -> the dump's race number (config.json `raceIds`). */
  raceIds: Readonly<Record<string, number>>;
  /** The dump's class number -> the base's class id (config.json `classes`). */
  classes: Readonly<Record<string, string>>;
  /** The zone each race starts in (`hero.startZone`) and the world's zones, with their extents. */
  startZone: Readonly<Record<string, string>>;
  zones: readonly ZoneDef[];
}

export interface StartsResult {
  startAt: Record<string, Pt>;
  startAtClass: Record<string, Record<string, Pt>>;
  /** One line per problem: the importer fails on any. */
  problems: string[];
  /** The diagnostics, one line a race. */
  summary: string[];
}

const same = (a: Pt, b: Pt): boolean => a[0] === b[0] && a[1] === b[1];

export function planStarts(i: StartsInput): StartsResult {
  const problems: string[] = [];
  const summary: string[] = [];
  const startAt: Record<string, Pt> = {};
  const startAtClass: Record<string, Record<string, Pt>> = {};
  for (const [race, num] of Object.entries(i.raceIds).sort((a, b) => a[1] - b[1])) {
    const zone = i.zones.find((z) => z.id === i.startZone[race]);
    if (!zone) {
      problems.push(`starts: the race "${race}" starts in ${i.startZone[race] ?? 'no zone'}, which the world does not keep`);
      continue;
    }
    // The race's rows, one a class: where the dump puts a new hero, on the zone's continent.
    const rows = i.table.rows.filter((r) => i.table.num(r, 'race') === num);
    if (!rows.length) {
      problems.push(`starts: playercreateinfo has no row for the race "${race}" (${num})`);
      continue;
    }
    const byClass = new Map<string, { at: Pt; map: number; area: number }>();
    for (const r of rows) {
      const cls = i.classes[String(i.table.num(r, 'class'))];
      if (!cls) continue;
      byClass.set(cls, { at: [Math.round(i.table.num(r, 'position_x')), Math.round(i.table.num(r, 'position_y'))], map: i.table.num(r, 'map'), area: i.table.num(r, 'zone') });
    }
    if (!byClass.size) {
      problems.push(`starts: the rows of the race "${race}" name no class of the config`);
      continue;
    }
    const all = [...byClass.entries()];
    // The common spot: the one most classes share (the dump's own: all of them).
    const tally = new Map<string, { at: Pt; n: number }>();
    for (const [, v] of all) {
      const k = v.at.join(',');
      const t = tally.get(k) ?? { at: v.at, n: 0 };
      t.n++;
      tally.set(k, t);
    }
    const common = [...tally.values()].sort((a, b) => b.n - a.n)[0].at;
    startAt[race] = common;
    const differing = all.filter(([, v]) => !same(v.at, common));
    if (differing.length) startAtClass[race] = Object.fromEntries(differing.map(([cls, v]) => [cls, v.at]));
    // Every spot lies in the start zone's picture (its continent and box).
    const e = zone.extent;
    if (!e) {
      problems.push(`starts: the zone ${zone.id} of the race "${race}" has no extent: the start has no place to lie in`);
      continue;
    }
    for (const [cls, v] of all) {
      if (v.map !== e.map || v.at[0] < e.box[0] || v.at[0] > e.box[2] || v.at[1] < e.box[1] || v.at[1] > e.box[3]) {
        problems.push(`starts: ${race} ${cls} starts at [${v.at.join(', ')}] on map ${v.map}, outside ${zone.id}'s picture (map ${e.map}, box ${e.box.join(', ')})`);
      }
    }
    summary.push(`${race} (${num}) -> [${common.join(', ')}] in ${zone.id} (area ${all[0][1].area})${differing.length ? `, ${differing.length} class(es) differ` : ''}`);
  }
  return { startAt, startAtClass, problems, summary };
}
