import { readFileSync } from 'node:fs';
import { dumpFiles } from '../import-cmangos/inputs.ts';
import { readDump } from '../import-cmangos/sql.ts';

/*
 * The lifts of the world, from the CMaNGOS dump: the gameobjects of type 11 (TRANSPORT: the elevators and their platforms) spawned in pairs, a platform at the top
 * and one at the bottom, the same place seen from above (within `PAIR_XY` yards) and more than `PAIR_Z` yards apart in height. Where a lift is, which zone it is in
 * and what it links is the build's (build.ts). The dump has no ride time: a ride is one move of the lift's cycle in the client's `TransportAnimation.csv` (#490: every
 * Mesa Elevator waits 5 s at a stop and rides 10 s, whatever its height).
 */

export interface Lift {
  map: number;
  /** The upper and the lower platform: x, y, z. */
  top: [number, number, number];
  bottom: [number, number, number];
  name: string;
  /** The ride's time, ms: the longest move of the two cars' cycles in the client's table. */
  ms: number;
}

const PAIR_XY = 60;
const PAIR_Z = 40;

/** Each transport's longest move, ms: its cycle's keyframes (`TransportAnimation.csv`, the client's table) between two stops (a stop: two keyframes at one place). */
export function liftMoves(csv: string): Map<number, number> {
  const lines = csv.replace(/\r/g, '').split('\n').filter(Boolean);
  const head = lines[0].split(';');
  const [pos, time, id] = ['Pos', 'TimeIndex', 'TransportID'].map((c) => head.indexOf(c));
  if (pos < 0 || time < 0 || id < 0) throw new Error('TransportAnimation.csv: no Pos, TimeIndex or TransportID column');
  const keys = new Map<number, Array<{ t: number; p: number[] }>>();
  for (const l of lines.slice(1)) {
    const c = l.split(';');
    const k = Number(c[id]);
    if (!keys.has(k)) keys.set(k, []);
    keys.get(k)!.push({ t: Number(c[time]), p: c[pos].split(',').map(Number) });
  }
  const out = new Map<number, number>();
  for (const [k, ks] of keys) {
    ks.sort((a, b) => a.t - b.t);
    const same = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.01;
    // A move runs from the last keyframe of one stop to the first of the next.
    let from: number | null = null;
    let best = 0;
    for (let i = 1; i < ks.length; i++) {
      const still = same(ks[i - 1].p, ks[i].p);
      if (!still && from === null) from = ks[i - 1].t;
      if (still && from !== null) {
        best = Math.max(best, ks[i - 1].t - from);
        from = null;
      }
    }
    if (from !== null) best = Math.max(best, ks[ks.length - 1].t - from);
    if (best > 0) out.set(k, best);
  }
  return out;
}

export async function readLifts(dir: string, animations: string): Promise<Lift[]> {
  const moves = liftMoves(readFileSync(animations, 'utf8'));
  const dump = await readDump(dumpFiles(dir), new Set(['gameobject', 'gameobject_template']));
  const col = (name: string) => {
    const t = dump.tables.get(name);
    if (!t) throw new Error(`The dump has no ${name} table`);
    const m = Object.fromEntries(t.columns.map((c, i) => [c.toLowerCase(), i]));
    return { t, m };
  };
  const tpl = col('gameobject_template');
  const lifts = new Map<number, string>();
  for (const r of tpl.t.rows) if (Number(r[tpl.m.type]) === 11) lifts.set(Number(r[tpl.m.entry]), String(r[tpl.m.name]));
  const go = col('gameobject');
  const spawns: Array<{ map: number; p: [number, number, number]; name: string; entry: number }> = [];
  for (const r of go.t.rows) {
    const name = lifts.get(Number(r[go.m.id]));
    if (name !== undefined) spawns.push({ map: Number(r[go.m.map]), p: [Number(r[go.m.position_x]), Number(r[go.m.position_y]), Number(r[go.m.position_z])], name, entry: Number(r[go.m.id]) });
  }
  // Pairs, once each, in the dump's order: a platform pairs with the first not yet used that stands over or under it.
  const out: Lift[] = [];
  const used = new Set<number>();
  spawns.forEach((a, i) => {
    if (used.has(i)) return;
    for (let j = i + 1; j < spawns.length; j++) {
      const b = spawns[j];
      if (used.has(j) || b.map !== a.map) continue;
      const dx = a.p[0] - b.p[0];
      const dy = a.p[1] - b.p[1];
      if (dx * dx + dy * dy >= PAIR_XY * PAIR_XY || Math.abs(a.p[2] - b.p[2]) <= PAIR_Z) continue;
      used.add(i);
      used.add(j);
      const [top, bottom] = a.p[2] > b.p[2] ? [a, b] : [b, a];
      // A lift's ride is the client's (a missing animation is an error, never the walk's pace).
      const ms = Math.max(moves.get(a.entry) ?? 0, moves.get(b.entry) ?? 0);
      if (!ms) throw new Error(`lift ${top.name} (${a.entry}, ${b.entry}): no move in TransportAnimation.csv`);
      out.push({ map: a.map, top: top.p, bottom: bottom.p, name: top.name, ms });
      break;
    }
  });
  return out;
}
