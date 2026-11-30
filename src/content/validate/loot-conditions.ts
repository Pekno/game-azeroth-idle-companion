import { CRAFTS } from '../types/crafting.ts';
import { PROFESSIONS } from '../types/gathering.ts';
import { isObj, isStr, whole } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * The loot conditions and the items' Unique count (#168, `docs/design/decisions/loot-and-gear.md`): every row's `cond` is a key of the
 * world's `conditions`, every condition is a tree of known nodes whose items, quests, zones and skills exist, and an item's `unique` is a
 * count of 1 or more.
 */

const SKILLS = new Set<string>([...PROFESSIONS, ...CRAFTS.filter((c) => c !== 'smelting')]);
const STATES = new Set(['rewarded', 'taken', 'none']);

export const lootConditions: Validator = (ctx) => {
  const { err, p, items, tables } = ctx;
  const conds: Obj = isObj(p.conditions) ? p.conditions : {};
  if (!isObj(p.conditions)) err('conditions', 'expected an object');
  const quests = new Set<string>();
  const places = new Set<string>();
  for (const z of Array.isArray(p.zones) ? p.zones : []) {
    if (!isObj(z)) continue;
    if (isStr(z.id)) places.add(z.id);
    for (const q of Array.isArray(z.quests) ? z.quests : []) if (isObj(q) && isStr(q.id)) quests.add(q.id);
  }
  for (const k of ['dungeons', 'raids']) for (const d of Array.isArray(p[k]) ? (p[k] as unknown[]) : []) if (isObj(d) && isStr(d.id)) places.add(d.id);

  const node = (at: string, c: unknown, depth: number): void => {
    if (!isObj(c)) return err(at, 'expected one of all, any, not, side, skill, holds, wears, quest, zone');
    if (depth > 8) return err(at, 'nested too deep');
    if ('all' in c || 'any' in c) {
      const list = c.all ?? c.any;
      if (!Array.isArray(list) || list.length < 2) return err(at, 'expected a list of 2 conditions or more');
      list.forEach((x, i) => node(`${at}.${'all' in c ? 'all' : 'any'}[${i}]`, x, depth + 1));
    } else if ('not' in c) node(`${at}.not`, c.not, depth + 1);
    else if ('side' in c) {
      if (c.side !== 'alliance' && c.side !== 'horde') err(`${at}.side`, 'expected alliance or horde');
    } else if ('skill' in c) {
      if (!(typeof c.skill === 'string' && SKILLS.has(c.skill))) err(`${at}.skill`, `unknown profession "${String(c.skill)}"`);
    } else if ('holds' in c) {
      if (!(isStr(c.holds) && c.holds in items)) err(`${at}.holds`, `unknown item "${String(c.holds)}"`);
    } else if ('wears' in c) {
      if (!(isStr(c.wears) && c.wears in items)) err(`${at}.wears`, `unknown item "${String(c.wears)}"`);
    } else if ('quest' in c) {
      if (!(isStr(c.quest) && quests.has(c.quest))) err(`${at}.quest`, `unknown quest "${String(c.quest)}"`);
    } else if ('zone' in c) {
      if (!(isStr(c.zone) && places.has(c.zone))) err(`${at}.zone`, `unknown zone, dungeon or raid "${String(c.zone)}"`);
    } else return err(at, `unknown condition "${Object.keys(c)[0]}"`);
    // The second field of the leaves that carry one.
    if ('skill' in c && !(whole(c.min) && c.min >= 1)) err(`${at}.min`, 'expected a skill of 1 or more');
    if ('holds' in c && !(whole(c.count) && c.count >= 1)) err(`${at}.count`, 'expected a count of 1 or more');
    if ('quest' in c && !STATES.has(c.state as string)) err(`${at}.state`, 'expected rewarded, taken or none');
    const keys = Object.keys(c).length;
    const want = 'skill' in c || 'holds' in c || 'quest' in c ? 2 : 1;
    if (keys !== want) err(at, 'unexpected fields');
  };
  for (const [id, c] of Object.entries(conds)) node(`conditions.${id}`, c, 0);

  const row = (at: string, r: unknown): void => {
    if (isObj(r) && r.cond != null && !(isStr(r.cond) && r.cond in conds)) err(`${at}.cond`, `unknown condition "${String(r.cond)}"`);
  };
  for (const [id, t] of Object.entries(tables)) {
    if (!isObj(t)) continue;
    (Array.isArray(t.rows) ? t.rows : []).forEach((r, i) => row(`lootTables.${id}.rows[${i}]`, r));
    (Array.isArray(t.groups) ? t.groups : []).forEach((g, gi) => (Array.isArray(g) ? g : []).forEach((r, i) => row(`lootTables.${id}.groups[${gi}][${i}]`, r)));
  }
  for (const [id, it] of Object.entries(items)) {
    if (isObj(it) && it.unique != null && !(whole(it.unique) && it.unique >= 1)) err(`items.${id}.unique`, 'expected a count of 1 or more');
  }
};
