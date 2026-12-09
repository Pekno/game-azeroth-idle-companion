import type { ZoneDef } from '../../src/content/types.ts';
import type { Place } from './build.ts';

/** Every place of a zone the walks go to or between: its quests' givers, enders and goals (the zone's own places), the monsters and resource nodes, the inns, flight masters and vendors. */
export function zonePlaces(z: ZoneDef): Place[] {
  const out: Place[] = [];
  const add = (x: number, y: number, kind: Place['kind'], what: string): void => {
    out.push({ x, y, kind, what });
  };
  type At = Array<{ zone?: string; map?: number; at: number[][] }> | undefined;
  const own = (list: At, kind: Place['kind'], what: string): void => {
    for (const p of list ?? []) if (p.zone === undefined && p.map === undefined) for (const s of p.at) add(s[0], s[1], kind, what);
  };
  for (const q of z.quests) {
    own((q as unknown as { at?: { giver?: At } }).at?.giver, 'quest', `${q.name} (giver)`);
    own((q as unknown as { at?: { ender?: At } }).at?.ender, 'quest', `${q.name} (ender)`);
    for (const g of q.goals ?? []) own((g as unknown as { at?: At }).at, 'quest', `${q.name} (${g.kind})`);
  }
  for (const m of z.mobs) for (const s of m.at ?? []) add(s[0], s[1], 'mob', m.name);
  for (const n of z.nodes) for (const s of n.at ?? []) add(s[0], s[1], 'node', n.name);
  for (const k of ['inns', 'flights', 'vendors'] as const) for (const l of z.places?.[k] ?? []) add(l.at[0], l.at[1], 'service', l.name);
  return out;
}
