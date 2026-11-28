import { isObj, isStr, isNum } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const itemSets: Validator = (ctx) => {
  const { err, p, knownClass, items } = ctx;
  // Item sets: their pieces are items of the content that say so, each with where it drops in its dungeons.
  const setIds = new Set<string>();
  const inSet = new Map<string, string>();
  {
    if (!isObj(p.sets)) err('sets', 'expected { set id: { id, name, pieces, cls? } }');
    else {
      const djs = new Map<string, Obj>((Array.isArray(p.dungeons) ? p.dungeons : []).filter(isObj).map((d) => [String(d.id), d]));
      for (const [id, st] of Object.entries(p.sets)) {
        const at = `sets.${id}`;
        if (!isObj(st) || st.id !== id || !isStr(st.name) || !Array.isArray(st.pieces) || !st.pieces.length) {
          err(at, 'expected { id (its key), name, pieces: [{ item, from }], cls? }');
          continue;
        }
        setIds.add(id);
        if (st.cls != null) knownClass(`${at}.cls`, st.cls);
        st.pieces.forEach((pc, k) => {
          const pt = `${at}.pieces[${k}]`;
          if (!isObj(pc) || !isStr(pc.item) || !Array.isArray(pc.from)) return err(pt, 'expected { item, from: [] }');
          const it = items[pc.item];
          if (!isObj(it)) err(`${pt}.item`, `unknown item "${pc.item}"`);
          else if (it.set !== id) err(`${pt}.item`, `"${pc.item}" doesn’t say it is a piece of "${id}"`);
          if (inSet.has(pc.item)) err(`${pt}.item`, `"${pc.item}" is already a piece of "${inSet.get(pc.item)}"`);
          inSet.set(pc.item, id);
          pc.from.forEach((src, j) => {
            const sp = `${pt}.from[${j}]`;
            if (!isObj(src) || !isStr(src.dungeon) || !isNum(src.chance) || src.chance <= 0) return err(sp, 'expected { dungeon, boss or pack, chance > 0 }');
            const d = djs.get(src.dungeon);
            if (!d) return err(`${sp}.dungeon`, `unknown dungeon "${src.dungeon}"`);
            if ((src.boss != null) === (src.pack != null)) return err(sp, 'expected exactly one of boss and pack');
            const list = src.boss != null ? d.bosses : d.packs;
            const k2 = (src.boss ?? src.pack) as number;
            if (!Array.isArray(list) || !Number.isInteger(k2) || k2 < 0 || k2 >= list.length) err(sp, `expected the index of one of its ${src.boss != null ? 'bosses' : 'packs'}`);
          });
        });
      }
    }
  }
  for (const [id, it] of Object.entries(items)) {
    if (!isObj(it) || !isStr(it.set)) continue;
    if (!setIds.has(it.set)) err(`items.${id}.set`, `unknown item set "${it.set}"`);
    else if (inSet.get(id) !== it.set) err(`items.${id}.set`, `not among the pieces of "${it.set}"`);
  }
};
