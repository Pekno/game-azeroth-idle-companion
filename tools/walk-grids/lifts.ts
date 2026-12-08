import { dumpFiles } from '../import-cmangos/inputs.ts';
import { readDump } from '../import-cmangos/sql.ts';

/*
 * The lifts of the world, from the CMaNGOS dump: the gameobjects of type 11 (TRANSPORT: the elevators and their platforms) spawned in pairs, a platform at the top
 * and one at the bottom, the same place seen from above (within `PAIR_XY` yards) and more than `PAIR_Z` yards apart in height. Where a lift is, which zone it is in
 * and what it links is the build's (build.ts); the dump has no ride time, so a ride is the distance at the walk's speed.
 */

export interface Lift {
  map: number;
  /** The upper and the lower platform: x, y, z. */
  top: [number, number, number];
  bottom: [number, number, number];
  name: string;
}

const PAIR_XY = 60;
const PAIR_Z = 40;

export async function readLifts(dir: string): Promise<Lift[]> {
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
  const spawns: Array<{ map: number; p: [number, number, number]; name: string }> = [];
  for (const r of go.t.rows) {
    const name = lifts.get(Number(r[go.m.id]));
    if (name !== undefined) spawns.push({ map: Number(r[go.m.map]), p: [Number(r[go.m.position_x]), Number(r[go.m.position_y]), Number(r[go.m.position_z])], name });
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
      out.push({ map: a.map, top: top.p, bottom: bottom.p, name: top.name });
      break;
    }
  });
  return out;
}
