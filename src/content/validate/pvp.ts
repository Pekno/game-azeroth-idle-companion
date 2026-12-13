import { isNum, isObj, isStr, nonNeg, whole } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * Classic's PvP (the world's `pvp`, issue #237; optional until the import has run): the two battlegrounds, the rank gear and the creatures that
 * sell it, the battleground factions and their supply officers' goods, and the quests that take Marks of Honor. The sim reads it only through `sim/reputation.ts` (the factions' standing, #243).
 * A battleground faction must not be in `reputations` (or `factionGoods`, `turnIns`): the sim plays those, and would hand out an emissary
 * for a standing nothing earns yet.
 */
const SIDES = ['alliance', 'horde'];
const isSide = (v: unknown): boolean => typeof v === 'string' && SIDES.includes(v);
const unit = (v: unknown): boolean => isNum(v) && v >= 0 && v <= 1;
const pair = (v: unknown, ok: (n: unknown) => boolean): boolean => Array.isArray(v) && v.length === 2 && v.every(ok);

export const pvp: Validator = (ctx) => {
  const { err, p, items, reps, creatures } = ctx;
  const w = p.pvp;
  if (w == null) return;
  if (!isObj(w) || !Array.isArray(w.battlegrounds) || !isObj(w.vendors) || !Array.isArray(w.rankGoods) || !isObj(w.factions) || !Array.isArray(w.turnIns)) {
    return err('pvp', 'expected { battlegrounds, vendors, rankGoods, factions, turnIns }');
  }
  const vendors = w.vendors;
  const factions = w.factions;
  const spot = (at: string, s: unknown): void => {
    if (!isObj(s) || !pair(s.at, isNum) || !pair(s.map, unit)) err(at, 'expected { at: [x, y], map: [0..1, 0..1] }');
  };

  const npc = (at: string, v: unknown): void => {
    if (!isStr(v) || !/^npc:\d+$/.test(v) || !isObj(creatures[v])) err(at, `expected a creature of the world (a key of creatures, got ${String(v)})`);
  };
  const withNpc = (at: string, s: unknown): void => {
    spot(at, s);
    if (isObj(s)) npc(`${at}.npc`, s.npc);
  };

  /** Alterac Valley's parts (`bg:1`): eight towers (four a side), the seven graveyards that change hands, each side's captain and general, every creature one of the world's. */
  const av = (at: string, b: Obj): void => {
    const a = b.av;
    if (!isObj(a)) return err(`${at}.av`, 'expected { towers, graveyards, captains, generals }');
    const yards = new Set((Array.isArray(b.graveyards) ? b.graveyards : []).filter(isObj).map((g) => g.id));
    if (!Array.isArray(a.towers)) err(`${at}.av.towers`, 'expected a list');
    else {
      const count: Record<string, number> = { alliance: 0, horde: 0 };
      const ids = new Set<unknown>();
      a.towers.forEach((t, k) => {
        const tt = `${at}.av.towers[${k}]`;
        spot(tt, t);
        if (!isObj(t)) return;
        if (!whole(t.id)) err(`${tt}.id`, 'expected the dump\'s event id');
        else if (ids.has(t.id)) err(`${tt}.id`, `duplicate id ${String(t.id)}`);
        ids.add(t.id);
        if (!isStr(t.name)) err(`${tt}.name`, 'expected a name');
        if (!isSide(t.side)) err(`${tt}.side`, 'expected alliance or horde');
        else count[t.side as string]++;
        npc(`${tt}.marshal`, t.marshal);
        if (!Array.isArray(t.guards) || !t.guards.length) err(`${tt}.guards`, 'expected at least one kind of guard');
        else t.guards.forEach((g, i) => {
          if (!isObj(g)) return err(`${tt}.guards[${i}]`, 'expected { npc, n }');
          npc(`${tt}.guards[${i}].npc`, g.npc);
          if (!whole(g.n) || g.n < 1) err(`${tt}.guards[${i}].n`, 'expected a whole count of 1 or more');
        });
      });
      if (a.towers.length !== 8 || count.alliance !== 4 || count.horde !== 4) err(`${at}.av.towers`, `expected 8 towers, 4 a side (got ${a.towers.length}: ${count.alliance} Alliance, ${count.horde} Horde)`);
    }
    if (!Array.isArray(a.graveyards)) err(`${at}.av.graveyards`, 'expected a list');
    else {
      const seen = new Set<unknown>();
      a.graveyards.forEach((g, k) => {
        const gt = `${at}.av.graveyards[${k}]`;
        if (!isObj(g)) return err(gt, 'expected { id, holder }');
        if (!yards.has(g.id)) err(`${gt}.id`, `expected an id of the battleground's graveyards (got ${String(g.id)})`);
        else if (seen.has(g.id)) err(`${gt}.id`, `duplicate id ${String(g.id)}`);
        seen.add(g.id);
        if (g.holder !== null && !isSide(g.holder)) err(`${gt}.holder`, 'expected alliance, horde or null');
      });
      if (a.graveyards.length !== 7) err(`${at}.av.graveyards`, `expected the 7 graveyards that change hands (got ${a.graveyards.length})`);
    }
    for (const key of ['captains', 'generals'] as const) {
      const rec = a[key];
      if (!isObj(rec)) err(`${at}.av.${key}`, 'expected a creature for each side');
      else for (const s of SIDES) withNpc(`${at}.av.${key}.${s}`, rec[s]);
    }
  };

  /* --- the battlegrounds --- */
  const bgs = new Map<string, Obj>();
  const marks = new Set<string>();
  w.battlegrounds.forEach((b, i) => {
    const at = `pvp.battlegrounds[${i}]`;
    if (!isObj(b)) return err(at, 'expected a battleground');
    if (!whole(b.bg) || b.id !== `bg:${String(b.bg)}`) err(`${at}.id`, `expected "bg:<bg>" (got ${String(b.id)})`);
    if (bgs.has(String(b.id))) err(`${at}.id`, `duplicate battleground "${String(b.id)}"`);
    bgs.set(String(b.id), b);
    if (!isStr(b.name)) err(`${at}.name`, 'expected a name');
    if (!whole(b.map) || !whole(b.area)) err(at, 'expected a map and an area');
    if (!whole(b.minLevel) || !whole(b.maxLevel) || b.minLevel < 1 || b.minLevel > b.maxLevel) err(`${at}.minLevel`, 'expected 1 <= minLevel <= maxLevel');
    if (!whole(b.minPlayers) || !whole(b.maxPlayers) || b.minPlayers < 1 || b.minPlayers > b.maxPlayers) err(`${at}.minPlayers`, 'expected 1 <= minPlayers <= maxPlayers');
    if (!isStr(b.mark) || !(b.mark in items)) err(`${at}.mark`, `expected an item of the world (got ${String(b.mark)})`);
    else marks.add(b.mark);
    const fs = isObj(b.factions) ? b.factions : {};
    for (const s of SIDES) {
      const f = fs[s];
      const def = isStr(f) ? factions[f] : undefined;
      if (!isObj(def)) err(`${at}.factions.${s}`, `expected a key of pvp.factions (got ${String(f)})`);
      else {
        if (def.side !== s) err(`${at}.factions.${s}`, `expected a faction of the ${s} side`);
        if (def.battleground !== b.id) err(`${at}.factions.${s}`, `expected a faction of ${String(b.id)} (got ${String(def.battleground)})`);
      }
    }
    const start = isObj(b.start) ? b.start : {};
    for (const s of SIDES) spot(`${at}.start.${s}`, start[s]);
    const places = (key: 'graveyards' | 'nodes'): void => {
      const list = b[key];
      if (!Array.isArray(list)) return err(`${at}.${key}`, 'expected a list');
      const ids = new Set<unknown>();
      list.forEach((g, k) => {
        const gt = `${at}.${key}[${k}]`;
        spot(gt, g);
        if (!isObj(g)) return;
        if (!whole(g.id)) err(`${gt}.id`, 'expected the dump\'s id');
        else if (ids.has(g.id)) err(`${gt}.id`, `duplicate id ${String(g.id)}`);
        ids.add(g.id);
        if (!isStr(g.name)) err(`${gt}.name`, 'expected a name');
        if (g.side != null && !isSide(g.side)) err(`${gt}.side`, 'expected alliance or horde');
      });
    };
    places('graveyards');
    places('nodes');
    if (Array.isArray(b.graveyards) && !b.graveyards.length) err(`${at}.graveyards`, 'expected at least one graveyard');
    const hasNodes = Array.isArray(b.nodes) && b.nodes.length > 0;
    if (b.flags != null) {
      if (!isObj(b.flags)) err(`${at}.flags`, 'expected a spot for each side');
      else for (const s of SIDES) spot(`${at}.flags.${s}`, b.flags[s]);
    }
    if (b.av != null && b.id !== 'bg:1') err(`${at}.av`, `Alterac Valley's parts belong to bg:1 alone (got ${String(b.id)})`);
    if (!hasNodes && b.flags == null && b.av == null) err(at, 'expected nodes, flags or av: a battleground with none has nothing to fight for');
    if (b.av != null) av(at, b);
    if (!Array.isArray(b.buffs)) err(`${at}.buffs`, 'expected a list');
    else b.buffs.forEach((u, k) => {
      spot(`${at}.buffs[${k}]`, u);
      if (!isObj(u) || !['speed', 'food', 'berserk'].includes(u.kind as string)) err(`${at}.buffs[${k}].kind`, 'expected speed, food or berserk');
    });
  });

  /* --- the vendors --- */
  for (const [key, v] of Object.entries(vendors)) {
    const at = `pvp.vendors.${key}`;
    if (!isObj(v) || !whole(v.id) || String(v.id) !== key) err(at, 'expected { id (its key), name, side }');
    else {
      if (!isStr(v.name)) err(`${at}.name`, 'expected a name');
      if (!isSide(v.side)) err(`${at}.side`, 'expected alliance or horde');
    }
  }
  const vendorSide = (id: unknown): unknown => (isObj(vendors[String(id)]) ? (vendors[String(id)] as Obj).side : undefined);

  /* --- the rank gear --- */
  const pairs = new Set<string>();
  w.rankGoods.forEach((g, i) => {
    const at = `pvp.rankGoods[${i}]`;
    if (!isObj(g)) return err(at, 'expected { item, rank, side, price, vendor }');
    if (!isStr(g.item) || !(g.item in items)) err(`${at}.item`, `expected an item of the world (got ${String(g.item)})`);
    if (!whole(g.rank) || g.rank < 1 || g.rank > 14) err(`${at}.rank`, 'expected a rank from 1 to 14');
    if (!isSide(g.side)) err(`${at}.side`, 'expected alliance or horde');
    if (!nonNeg(g.price)) err(`${at}.price`, 'expected a price in copper');
    if (vendorSide(g.vendor) === undefined) err(`${at}.vendor`, `expected a key of pvp.vendors (got ${String(g.vendor)})`);
    else if (vendorSide(g.vendor) !== g.side) err(`${at}.vendor`, `a ${String(g.side)} good at a ${String(vendorSide(g.vendor))} vendor`);
    const key = `${String(g.item)}@${String(g.vendor)}`;
    if (pairs.has(key)) err(at, `duplicate ${key}`);
    pairs.add(key);
  });

  /* --- the battleground factions --- */
  for (const [key, f] of Object.entries(factions)) {
    const at = `pvp.factions.${key}`;
    if (!isObj(f) || f.id !== key || !/^faction:\d+$/.test(key)) { err(at, 'expected { id (its key, "faction:<n>"), name, side, battleground, goods }'); continue; }
    if (!isStr(f.name)) err(`${at}.name`, 'expected a name');
    if (!isSide(f.side)) err(`${at}.side`, 'expected alliance or horde');
    if (!isStr(f.battleground) || !bgs.has(f.battleground)) err(`${at}.battleground`, `expected a battleground of pvp (got ${String(f.battleground)})`);
    if (key in reps) err(at, 'is also a key of reputations: the sim would play it (its emissary, its goods) before the battlegrounds exist');
    if (f.vendor != null) {
      if (vendorSide(f.vendor) === undefined) err(`${at}.vendor`, `expected a key of pvp.vendors (got ${String(f.vendor)})`);
      else if (vendorSide(f.vendor) !== f.side) err(`${at}.vendor`, `a ${String(f.side)} faction at a ${String(vendorSide(f.vendor))} vendor`);
    }
    if (f.sellers != null) {
      if (!Array.isArray(f.sellers) || f.sellers.length < 2) err(`${at}.sellers`, 'expected at least two sellers (one seller is `vendor` alone)');
      else {
        f.sellers.forEach((s, i) => {
          if (vendorSide(s) === undefined) err(`${at}.sellers[${i}]`, `expected a key of pvp.vendors (got ${String(s)})`);
          else if (vendorSide(s) !== f.side) err(`${at}.sellers[${i}]`, `a ${String(f.side)} faction at a ${String(vendorSide(s))} vendor`);
        });
        if (new Set(f.sellers).size !== f.sellers.length) err(`${at}.sellers`, 'duplicate seller');
        if (f.vendor == null || f.vendor !== Math.min(...f.sellers.map(Number))) err(`${at}.sellers`, 'expected `vendor` to be the lowest of the sellers');
      }
    }
    if (!Array.isArray(f.goods)) { err(`${at}.goods`, 'expected a list'); continue; }
    if (f.goods.length && f.vendor == null) err(`${at}.goods`, 'a faction with goods needs a vendor');
    const seen = new Set<unknown>();
    f.goods.forEach((g, i) => {
      const gt = `${at}.goods[${i}]`;
      if (!isObj(g)) return err(gt, 'expected { item, rank, price }');
      if (!isStr(g.item) || !(g.item in items)) err(`${gt}.item`, `expected an item of the world (got ${String(g.item)})`);
      if (!whole(g.rank) || g.rank < 4 || g.rank > 7) err(`${gt}.rank`, 'expected a standing from 4 (Friendly) to 7 (Exalted)');
      if (!nonNeg(g.price)) err(`${gt}.price`, 'expected a price in copper');
      if (seen.has(g.item)) err(`${gt}.item`, `duplicate good ${String(g.item)}`);
      seen.add(g.item);
    });
  }

  /* --- the Marks' quests --- */
  const turnIds = new Set<unknown>();
  w.turnIns.forEach((t, i) => {
    const at = `pvp.turnIns[${i}]`;
    if (!isObj(t)) return err(at, 'expected a turn-in');
    if (!whole(t.quest) || t.id !== `pvpturnin:${String(t.quest)}`) err(`${at}.id`, `expected "pvpturnin:<quest>" (got ${String(t.id)})`);
    if (turnIds.has(t.id)) err(`${at}.id`, `duplicate turn-in "${String(t.id)}"`);
    turnIds.add(t.id);
    if (!isStr(t.name)) err(`${at}.name`, 'expected a name');
    if (!isSide(t.side)) err(`${at}.side`, 'expected alliance or horde');
    if (!Array.isArray(t.items) || !t.items.length) err(`${at}.items`, 'expected at least one mark');
    else t.items.forEach((s, k) => {
      const st = `${at}.items[${k}]`;
      if (!isObj(s) || !isStr(s.item) || !marks.has(s.item)) err(st, `expected the Mark of Honor of a battleground (got ${isObj(s) ? String(s.item) : String(s)})`);
      else if (!whole(s.count) || s.count < 1) err(`${st}.count`, 'expected a whole count of 1 or more');
    });
    if (!Array.isArray(t.rep)) err(`${at}.rep`, 'expected a list');
    else t.rep.forEach((r, k) => {
      const rt = `${at}.rep[${k}]`;
      const def = isObj(r) && isStr(r.faction) ? factions[r.faction] : undefined;
      if (!isObj(r) || !isObj(def)) return err(rt, `expected a faction of pvp.factions (got ${isObj(r) ? String(r.faction) : String(r)})`);
      if (def.side !== t.side) err(`${rt}.faction`, `a ${String(t.side)} quest paying a ${String(def.side)} faction`);
      if (!isNum(r.value) || r.value <= 0) err(`${rt}.value`, 'expected a positive value');
    });
    if (t.money != null && !nonNeg(t.money)) err(`${at}.money`, 'expected copper');
    if (!whole(t.minLevel) || t.minLevel < 1) err(`${at}.minLevel`, 'expected a level of 1 or more');
    else if (t.maxLevel != null && (!whole(t.maxLevel) || t.maxLevel < t.minLevel)) err(`${at}.maxLevel`, 'expected a level not under minLevel');
    if (vendorSide(t.ender) === undefined) err(`${at}.ender`, `expected a key of pvp.vendors (got ${String(t.ender)})`);
    else if (vendorSide(t.ender) !== t.side) err(`${at}.ender`, `a ${String(t.side)} quest at a ${String(vendorSide(t.ender))} creature`);
  });
};
