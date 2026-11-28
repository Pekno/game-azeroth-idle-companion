import { isObj, isStr, isNum } from './context.ts';
import type { Obj, Validator } from './context.ts';

/** A loop of table references (a → b → … → a), or null. */
function refCycle(tables: Obj): string[] | null {
  const state = new Map<string, 'open' | 'done'>();
  const path: string[] = [];
  const visit = (id: string): string[] | null => {
    if (state.get(id) === 'done') return null;
    if (state.get(id) === 'open') return [...path.slice(path.indexOf(id)), id];
    state.set(id, 'open');
    path.push(id);
    const t = tables[id];
    const rows = isObj(t) && Array.isArray(t.rows) ? t.rows : [];
    for (const r of rows) {
      if (isObj(r) && isStr(r.ref) && r.ref in tables) {
        const c = visit(r.ref);
        if (c) return c;
      }
    }
    path.pop();
    state.set(id, 'done');
    return null;
  };
  for (const id of Object.keys(tables)) {
    const c = visit(id);
    if (c) return c;
  }
  return null;
}

export const lootTables: Validator = (ctx) => {
  const { err, p } = ctx;
  const tables: Obj = isObj(p.lootTables) ? p.lootTables : {};
  ctx.tables = tables;
  if (!isObj(p.lootTables)) err('lootTables', 'expected an object');
};

export const lootRows: Validator = (ctx) => {
  const { err, items, tables } = ctx;
  function lootRow(path: string, r: unknown, inGroup: boolean, items: Obj, tables: Obj): void {
    if (!isObj(r) || !isNum(r.chance) || r.chance < 0 || r.chance > 100) return err(path, 'expected { chance (0-100), item or ref }');
    if ((r.item != null) === (r.ref != null)) return err(path, 'expected exactly one of item and ref');
    if (r.item != null && !(isStr(r.item) && r.item in items)) err(`${path}.item`, `unknown item "${String(r.item)}"`);
    if (r.ref != null) {
      if (inGroup) err(path, 'a group can’t hold a reference');
      else if (!(isStr(r.ref) && r.ref in tables)) err(`${path}.ref`, `unknown loot table "${String(r.ref)}"`);
    }
    if (!inGroup && r.chance === 0) err(`${path}.chance`, 'a 0 chance only means something inside a group');
    for (const k of ['times', 'group', 'min', 'max']) if (r[k] != null && !(isNum(r[k]) && r[k] >= 1)) err(`${path}.${k}`, 'expected a number ≥ 1');
  }

  function lootTable(id: string, t: unknown, items: Obj, tables: Obj): void {
    const at = `lootTables.${id}`;
    if (!isObj(t)) return err(at, 'expected { rows?, groups? }');
    if (t.rows != null && !Array.isArray(t.rows)) err(`${at}.rows`, 'expected a list');
    else (t.rows ?? []).forEach((r, i) => lootRow(`${at}.rows[${i}]`, r, false, items, tables));
    if (t.groups != null && !Array.isArray(t.groups)) return err(`${at}.groups`, 'expected a list of lists');
    (t.groups ?? []).forEach((g, gi) => {
      if (!Array.isArray(g)) return err(`${at}.groups[${gi}]`, 'expected a list');
      g.forEach((r, i) => lootRow(`${at}.groups[${gi}][${i}]`, r, true, items, tables));
      // CMaNGOS forbids explicit chances over 100 in a group: later rows would silently lose theirs.
      const sum = g.reduce((s: number, r) => s + (isObj(r) && isNum(r.chance) ? r.chance : 0), 0);
      if (sum > 100.001) err(`${at}.groups[${gi}]`, `chances add up to ${sum.toFixed(2)} %, over 100`);
    });
  }

  for (const [id, t] of Object.entries(tables)) lootTable(id, t, items, tables);
  const cycle = refCycle(tables);
  if (cycle) err('lootTables', `reference cycle: ${cycle.join(' → ')}`);
};
