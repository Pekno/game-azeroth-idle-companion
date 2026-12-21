import { isNum, isObj, isStr, whole } from './context.ts';
import type { Validator } from './context.ts';

/*
 * The zones' treasure chests (`ZoneDef.chests`, issue #545, types/gathering.ts; optional): each has an id « chest:<entry>@<zone number> » of its zone, a name, a display and a size,
 * a loot table of the world, its coins when it holds any and, when something stops anybody opening it, a lock (a Pick Lock skill and/or a key item). Where they stand is `spawns.chests` (checked by `spawns`).
 */
export const chests: Validator = (ctx) => {
  const { err, p, tables } = ctx;
  for (const [zi, z] of (Array.isArray(p.zones) ? p.zones : []).entries()) {
    if (!isObj(z) || z.chests === undefined) continue;
    const at = `zones[${zi}].chests`;
    if (!Array.isArray(z.chests) || !z.chests.length) {
      err(at, 'expected a non-empty list of chests, or none');
      continue;
    }
    const zone = String(z.id).replace(/^zone:/, '');
    const seen = new Set<string>();
    z.chests.forEach((c, k) => {
      const a = `${at}[${k}]`;
      if (!isObj(c)) return err(a, 'expected a chest');
      if (!isStr(c.id) || !new RegExp(`^chest:\\d+@${zone}$`).test(c.id)) err(`${a}.id`, `expected « chest:<entry>@${zone} » (got ${String(c.id)})`);
      else if (seen.has(c.id)) err(`${a}.id`, `duplicate chest ${c.id}`);
      else seen.add(c.id);
      if (!isStr(c.name) || !c.name) err(`${a}.name`, 'expected a name');
      if (!whole(c.display) || c.display <= 0) err(`${a}.display`, 'expected a display id (a positive whole number)');
      if (!isNum(c.size) || !(c.size > 0)) err(`${a}.size`, 'expected a size above 0');
      if (!isStr(c.loot) || !(c.loot in tables)) err(`${a}.loot`, `unknown loot table "${String(c.loot)}"`);
      if (c.coins !== undefined && !(Array.isArray(c.coins) && c.coins.length === 2 && whole(c.coins[0]) && whole(c.coins[1]) && c.coins[0] >= 0 && c.coins[1] > 0 && c.coins[0] <= c.coins[1])) err(`${a}.coins`, 'expected [min, max] copper');
      if (c.lock !== undefined) {
        const l = c.lock;
        if (!isObj(l) || !Object.keys(l).length || Object.keys(l).some((x) => x !== 'pick' && x !== 'key') || (l.pick !== undefined && !(whole(l.pick) && l.pick > 0)) || (l.key !== undefined && !(whole(l.key) && l.key > 0))) {
          err(`${a}.lock`, 'expected { pick?: skill, key?: item entry }, at least one');
        }
      }
    });
  }
};
