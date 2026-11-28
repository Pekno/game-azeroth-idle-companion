import { LAYOUT_H, LAYOUT_W } from '../types.ts';
import { isObj, isStr, isNum } from './context.ts';
import type { Obj } from './context.ts';

/**
 * A stored map: its floors (retail's UiMap id and name), everything on the LAYOUT_W × LAYOUT_H frame of a floor of
 * them, a route from its start through each pack and boss once (by index) to the end chest after the last boss.
 */
export function checkLayout(m: unknown, at: string, packs: number, bosses: number, err: (path: string, message: string) => void): void {
  const inside = (v: unknown, w = 0, h = 0) => isObj(v) && isNum(v.x) && isNum(v.y) && v.x >= 0 && v.y >= 0 && v.x + w <= LAYOUT_W && v.y + h <= LAYOUT_H;
  if (!isObj(m) || !Array.isArray(m.floors) || !Array.isArray(m.route)) return err(at, 'expected { floors, route, graveyard }');
  if (!m.floors.length) err(`${at}.floors`, 'expected at least one floor');
  m.floors.forEach((f, k) => {
    if (!isObj(f) || !Number.isInteger(f.map) || !isStr(f.name)) err(`${at}.floors[${k}]`, 'expected { map: a UiMap id, name }');
  });
  const onFloor = (v: unknown, nt: string) => {
    const f = isObj(v) ? v.f : undefined;
    if (!Number.isInteger(f) || (f as number) < 0 || (f as number) >= (m.floors as unknown[]).length) err(`${nt}.f`, `expected the index of one of its ${(m.floors as unknown[]).length} floors`);
  };
  if (!inside(m.graveyard)) err(`${at}.graveyard`, 'expected a point on the map');
  onFloor(m.graveyard, `${at}.graveyard`);
  const route = m.route as unknown[];
  if (route.length < 3) return err(`${at}.route`, 'expected a start, a boss and the chest at least');
  const seen = { pack: new Set<number>(), boss: new Set<number>() };
  let last = -1;
  route.forEach((n, k) => {
    const nt = `${at}.route[${k}]`;
    if (!inside(n)) return err(nt, 'expected a point on the map');
    onFloor(n, nt);
    const node = n as Obj;
    if (node.t != null && !['start', 'pack', 'boss', 'chest'].includes(node.t as string)) err(`${nt}.t`, `unknown node type "${String(node.t)}"`);
    if ((node.t === 'start') !== (k === 0)) err(`${nt}.t`, 'the route starts at its only start');
    if ((node.t === 'chest') !== (k === route.length - 1)) err(`${nt}.t`, 'the route ends at its only chest');
    if (node.t === 'pack' || node.t === 'boss') {
      const max = node.t === 'pack' ? packs : bosses;
      const ref = node.ref as number;
      if (!Number.isInteger(ref) || ref < 0 || ref >= max) err(`${nt}.ref`, `expected the index of one of its ${max} ${node.t === 'pack' ? 'packs' : 'bosses'}`);
      else if (seen[node.t].has(ref)) err(`${nt}.ref`, `${node.t} ${ref} is met twice`);
      else seen[node.t].add(ref);
    }
    if (node.last) {
      if (node.t !== 'boss' || last >= 0) err(`${nt}.last`, 'only one boss is the last');
      last = k;
    }
  });
  if (seen.pack.size !== packs || seen.boss.size !== bosses) err(`${at}.route`, `expected each of its ${packs} packs and ${bosses} bosses once`);
  if (last < 0 || route.slice(last + 1).some((n) => isObj(n) && n.t != null && n.t !== 'chest')) err(`${at}.route`, 'expected the last boss, then the chest');
}
