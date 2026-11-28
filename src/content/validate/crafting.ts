import { SLOTS } from '../../sim/types.ts';
import { AURA_KINDS, CRAFTS } from '../types.ts';

/*
 * The crafting sections of the world (types.ts CraftingData and its companions), checked as strictly as the rest: every reference
 * resolves, and no kept recipe has a reagent or a tool that nothing gives (the importer's reachability closure, checked again on
 * the data). Run by validateContent after all the others, from its context.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isInt = (v: unknown, min = 0): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

export interface CraftingContext {
  p: Obj;
  items: Obj;
  tables: Obj;
  spells: Obj;
  creatures: Obj;
  reps: Obj;
  err: (path: string, what: string) => void;
}

/** The ids of the items a set of loot tables can drop (non-quest rows), their references followed. */
function dropsOf(tables: Obj, roots: string[]): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  const walk = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const t = tables[id];
    if (!isObj(t)) return;
    const rows = [...(Array.isArray(t.rows) ? t.rows : []), ...(Array.isArray(t.groups) ? t.groups.flat() : [])];
    for (const r of rows) {
      if (!isObj(r)) continue;
      if (isStr(r.ref)) walk(r.ref);
      else if (isStr(r.item) && !r.quest) out.add(r.item);
    }
  };
  for (const id of roots) walk(id);
  return out;
}

export function validateCrafting(c: CraftingContext): void {
  const { p, items, tables, spells, creatures, reps, err } = c;
  const stack = (v: unknown, at: string, range = false): string | null => {
    if (!isObj(v) || !isStr(v.item) || !(v.item in items)) {
      err(at, `expected { item, count } with an item of the world (got ${isObj(v) ? String(v.item) : String(v)})`);
      return null;
    }
    if (!isInt(v.count, 1)) err(`${at}.count`, 'expected a whole count of 1 or more');
    if (v.max != null && !(range && isInt(v.max, 1))) err(`${at}.max`, 'expected a whole count');
    return v.item;
  };

  /* --- the professions --- */
  const cr = p.crafting;
  if (!isObj(cr) || !Array.isArray(cr.professions) || !Array.isArray(cr.recipes) || !isObj(cr.enchants)) return err('crafting', 'expected { professions, recipes, enchants }');
  const profs = new Map<string, Obj>();
  cr.professions.forEach((pr, i) => {
    const at = `crafting.professions[${i}]`;
    if (!isObj(pr) || !(CRAFTS as readonly unknown[]).includes(pr.id)) return err(at, `expected a craft (${CRAFTS.join(', ')})`);
    if (profs.has(pr.id as string)) return err(`${at}.id`, `duplicate craft "${String(pr.id)}"`);
    profs.set(pr.id as string, pr);
    if (!isStr(pr.name)) err(`${at}.name`, 'expected a name');
    if (!isStr(pr.icon)) err(`${at}.icon`, 'expected an icon name');
    if (!isInt(pr.skill, 1)) err(`${at}.skill`, 'expected a SkillLine id');
    const ranks = pr.ranks;
    if (!Array.isArray(ranks) || ranks.length !== (pr.with ? 0 : 4)) err(`${at}.ranks`, `expected ${pr.with ? 'no ranks (it rides the skill of ' + String(pr.with) + ')' : '4 ranks'}`);
    else {
      let prev = 0;
      ranks.forEach((r, k) => {
        const rt = `${at}.ranks[${k}]`;
        if (!isObj(r) || !isInt(r.spell, 1) || !isInt(r.cost) || !isInt(r.level) || !isInt(r.reqSkill, prev)) return err(rt, 'expected { spell, cost, reqSkill (not under the rank before), level }');
        prev = r.reqSkill as number;
      });
    }
    if (!Array.isArray(pr.caps) || pr.caps.length !== 4 || !pr.caps.every((n) => isInt(n, 1))) err(`${at}.caps`, 'expected 4 skill caps');
    if (!Array.isArray(pr.specs)) err(`${at}.specs`, 'expected a list');
    else pr.specs.forEach((s, k) => { if (!isObj(s) || !isInt(s.spell, 1) || !isStr(s.name)) err(`${at}.specs[${k}]`, 'expected { spell, name }'); });
  });
  if (profs.size && profs.size !== CRAFTS.length) err('crafting.professions', `expected the ${CRAFTS.length} crafts, got ${profs.size}`);
  if (!profs.size && cr.recipes.length) err('crafting.professions', 'recipes without professions');

  /* --- the enchantments --- */
  for (const [id, e] of Object.entries(cr.enchants)) {
    const at = `crafting.enchants.${id}`;
    if (!isObj(e) || e.id !== id || !/^enchant:\d+$/.test(id) || !isStr(e.name)) {
      err(at, 'expected { id (its key, « enchant:<id> »), name, slots, lines }');
      continue;
    }
    if (!Array.isArray(e.slots) || !e.slots.every((s) => (SLOTS as readonly unknown[]).includes(s))) err(`${at}.slots`, 'expected a list of slots');
    if (e.weapon != null && !['one', 'two', 'any'].includes(e.weapon as string)) err(`${at}.weapon`, 'expected one, two or any');
    if (!Array.isArray(e.lines)) err(`${at}.lines`, 'expected a list of lines');
    if (e.unsupported != null && !isStr(e.unsupported)) err(`${at}.unsupported`, 'expected the reason');
    for (const s of Array.isArray(e.stats) ? e.stats : []) if (!isObj(s) || !isStr(s.stat) || typeof s.v !== 'number') err(`${at}.stats`, 'expected [{ stat, v }]');
  }

  /* --- what the world gives without crafting --- */
  const gives = dropsOf(tables, Object.keys(tables).filter((k) => /^(creature|gobject|skin):/.test(k)));
  const merchant = isObj(p.merchant) ? p.merchant : {};
  const reagentGoods = Array.isArray(merchant.reagents) ? merchant.reagents : (err('merchant.reagents', 'expected a list'), []);
  reagentGoods.forEach((g, i) => {
    const at = `merchant.reagents[${i}]`;
    if (!isObj(g) || !isStr(g.item) || !(g.item in items)) return err(at, 'expected { item, price } with an item of the world');
    if (!isInt(g.price, 1)) err(`${at}.price`, 'expected copper (a whole number above 0)');
    if (g.count != null && !isInt(g.count, 2)) err(`${at}.count`, 'expected a count of 2 or more');
    gives.add(g.item);
  });
  const disenchant = isObj(p.disenchant) ? p.disenchant : (err('disenchant', 'expected { item: { table, skill } }'), {});
  const deTables = new Set<string>();
  for (const [id, d] of Object.entries(disenchant)) {
    const at = `disenchant.${id}`;
    if (!(id in items)) err(at, 'expected an item of the world');
    if (!isObj(d) || !isStr(d.table) || !(d.table in tables) || !isInt(d.skill)) err(at, 'expected { table (a loot table), skill }');
    else deTables.add(d.table);
  }
  for (const i of dropsOf(tables, [...deTables])) gives.add(i);
  const openables = isObj(p.openables) ? p.openables : (err('openables', 'expected { item: loot table }'), {});
  for (const [id, t] of Object.entries(openables)) {
    if (!(id in items)) err(`openables.${id}`, 'expected an item of the world');
    else if (!isStr(t) || !(t in tables)) err(`openables.${id}`, `unknown loot table "${String(t)}"`);
    else for (const i of dropsOf(tables, [t])) gives.add(i);
  }

  /* --- the recipes --- */
  const byId = new Map<string, Obj>();
  const recipeItems = new Set<string>();
  cr.recipes.forEach((r, i) => {
    const at = `crafting.recipes[${i}]`;
    if (!isObj(r) || !isInt(r.spell, 1) || r.id !== `recipe:${String(r.spell)}`) return err(at, 'expected { id (« recipe:<spell> »), spell, … }');
    if (byId.has(r.id as string)) return err(`${at}.id`, `duplicate recipe "${String(r.id)}"`);
    byId.set(r.id as string, r);
    if (!isStr(r.name)) err(`${at}.name`, 'expected a name');
    if (!(CRAFTS as readonly unknown[]).includes(r.craft) || !profs.has(r.craft as string)) err(`${at}.craft`, `unknown craft "${String(r.craft)}"`);
    if ((r.product == null) === (r.enchant == null)) err(at, 'expected a product or an enchant, one of them');
    if (r.product != null) stack(r.product, `${at}.product`, true);
    if (r.enchant != null && !(isStr(r.enchant) && r.enchant in (cr.enchants as Obj))) err(`${at}.enchant`, `unknown enchant "${String(r.enchant)}"`);
    if (!Array.isArray(r.reagents)) err(`${at}.reagents`, 'expected a list');
    else r.reagents.forEach((g, k) => void stack(g, `${at}.reagents[${k}]`));
    for (const [k, t] of (Array.isArray(r.tools) ? r.tools : []).entries()) if (!(isStr(t) && t in items)) err(`${at}.tools[${k}]`, `unknown item "${String(t)}"`);
    if (!isInt(r.castMs)) err(`${at}.castMs`, 'expected a cast time in ms');
    if (r.cooldownMs != null && !isInt(r.cooldownMs, 1)) err(`${at}.cooldownMs`, 'expected a cooldown in ms');
    if (!isInt(r.skill, 1) || !isInt(r.yellow, r.skill as number) || !isInt(r.green, r.yellow as number) || !isInt(r.gray, r.green as number)) err(at, 'expected skill ≤ yellow ≤ green ≤ gray');
    const src = r.source;
    if (!isObj(src)) err(`${at}.source`, 'expected a source');
    else if (src.kind === 'trainer') {
      if (!isInt(src.cost) || !isInt(src.level) || !isInt(src.reqSkill)) err(`${at}.source`, 'expected { kind: trainer, cost, level, reqSkill }');
    } else if (src.kind === 'quest') {
      if (!isInt(src.quest, 1) || !isStr(src.name)) err(`${at}.source`, 'expected { kind: quest, quest, name }');
    } else if (src.kind === 'master') {
      if (!isInt(src.npc, 1) || !isStr(src.npcName) || !isInt(src.reqSkill, 1) || (src.quest != null && !isInt(src.quest, 1))) err(`${at}.source`, 'expected { kind: master, npc (resolved), npcName, reqSkill, quest? }');
    } else if (src.kind === 'item') {
      if (!isStr(src.item) || !(src.item in items)) err(`${at}.source.item`, `unknown item "${String(src.item)}"`);
      else recipeItems.add(src.item);
      if (!Array.isArray(src.via) || !src.via.length || !src.via.every((v) => ['loot', 'vendor', 'quest', 'faction'].includes(v as string))) err(`${at}.source.via`, 'expected how the recipe item is found (loot, vendor, quest, faction)');
    } else if (src.kind !== 'start') err(`${at}.source.kind`, `unknown source "${String(src.kind)}"`);
    if (r.spec != null) {
      const specs = profs.get(r.craft as string)?.specs;
      if (!Array.isArray(specs) || !specs.some((s) => isObj(s) && s.spell === r.spec)) err(`${at}.spec`, `a specialization the craft does not list (${String(r.spec)})`);
    }
  });

  // Reachability: each reagent and tool is given by the world, or made by another recipe of the list.
  const made = new Set<string>();
  for (const r of byId.values()) if (isObj(r.product) && isStr(r.product.item)) made.add(r.product.item);
  for (const [id, r] of byId) {
    const need = [...(Array.isArray(r.reagents) ? r.reagents : []).map((g) => (isObj(g) ? g.item : null)), ...(Array.isArray(r.tools) ? r.tools : [])];
    for (const it of need) if (isStr(it) && !gives.has(it) && !made.has(it)) err(`crafting.recipes.${id}`, `${String(it)} is a reagent or a tool nothing gives (no drop, no unlimited vendor, no disenchant, no container, no recipe makes it)`);
  }

  /* --- what the Town sells --- */
  (Array.isArray(merchant.recipes) ? merchant.recipes : (err('merchant.recipes', 'expected a list'), [])).forEach((g, i) => {
    const at = `merchant.recipes[${i}]`;
    if (!isObj(g) || !isStr(g.item) || !(g.item in items) || !isStr(g.recipe) || !byId.has(g.recipe)) return err(at, 'expected { item, recipe, price } with an item of the world and a recipe of the list');
    if (!isInt(g.price)) err(`${at}.price`, 'expected copper');
    const src = byId.get(g.recipe)?.source;
    if (!isObj(src) || src.kind !== 'item') err(at, 'its recipe is not learned from a recipe item');
  });

  /* --- the factions' goods and the turn-ins --- */
  if (!isObj(p.factionGoods)) err('factionGoods', 'expected { faction: [good] }');
  else
    for (const [f, list] of Object.entries(p.factionGoods)) {
      if (!(f in reps)) err(`factionGoods.${f}`, 'unknown reputation faction');
      if (!Array.isArray(list)) {
        err(`factionGoods.${f}`, 'expected a list');
        continue;
      }
      list.forEach((g, i) => {
        const at = `factionGoods.${f}[${i}]`;
        if (!isObj(g) || !isStr(g.item) || !(g.item in items)) return err(at, 'expected { item, rank, price } with an item of the world');
        if (!isInt(g.rank) || (g.rank as number) > 7) err(`${at}.rank`, 'expected a standing, 0 (Hated) to 7 (Exalted)');
        if (!isInt(g.price)) err(`${at}.price`, 'expected copper');
        if (g.recipe != null && !(isStr(g.recipe) && byId.has(g.recipe))) err(`${at}.recipe`, `unknown recipe "${String(g.recipe)}"`);
        if (g.enchant != null && !(isStr(g.enchant) && g.enchant in (cr.enchants as Obj))) err(`${at}.enchant`, `unknown enchant "${String(g.enchant)}"`);
      });
    }
  if (!Array.isArray(p.turnIns)) err('turnIns', 'expected a list');
  else {
    const seen = new Set<string>();
    p.turnIns.forEach((t, i) => {
      const at = `turnIns[${i}]`;
      if (!isObj(t) || !isInt(t.quest, 1) || t.id !== `turnin:${String(t.quest)}`) return err(at, 'expected { id (« turnin:<quest> »), quest, name, rep, items }');
      if (seen.has(t.id as string)) err(`${at}.id`, `duplicate turn-in "${String(t.id)}"`);
      seen.add(t.id as string);
      if (!isStr(t.name)) err(`${at}.name`, 'expected a name');
      if (t.side != null && t.side !== 'alliance' && t.side !== 'horde') err(`${at}.side`, 'expected alliance or horde');
      if (!Array.isArray(t.rep) || !t.rep.length) err(`${at}.rep`, 'expected the factions paid');
      else t.rep.forEach((r, k) => { if (!isObj(r) || !isStr(r.faction) || !(r.faction in reps) || !isInt(r.value, 1)) err(`${at}.rep[${k}]`, 'expected { faction (kept), value (> 0) }'); });
      if (!Array.isArray(t.items) || !t.items.length) err(`${at}.items`, 'expected items to hand in');
      else t.items.forEach((g, k) => void stack(g, `${at}.items[${k}]`));
      for (const k of ['minRep', 'maxRep'] as const) {
        const m = t[k];
        if (m != null && (!isObj(m) || !isStr(m.faction) || !(m.faction in reps) || typeof m.value !== 'number')) err(`${at}.${k}`, 'expected { faction, value }');
      }
    });
  }

  /* --- the class quests that exchange items for a piece (tier 3) --- */
  if (!Array.isArray(p.exchanges)) err('exchanges', 'expected a list');
  else {
    const seen = new Set<string>();
    p.exchanges.forEach((x, i) => {
      const at = `exchanges[${i}]`;
      if (!isObj(x) || !isInt(x.quest, 1) || x.id !== `exchange:${String(x.quest)}`) return err(at, 'expected { id (« exchange:<quest> »), quest, name, cls, faction, minRep, items, reward }');
      if (seen.has(x.id as string)) err(`${at}.id`, `duplicate exchange "${String(x.id)}"`);
      seen.add(x.id as string);
      if (!isStr(x.name)) err(`${at}.name`, 'expected a name');
      if (!isStr(x.cls) || !(isObj(p.classes) && x.cls in p.classes)) err(`${at}.cls`, 'expected a class of the base');
      if (!isStr(x.faction) || !(x.faction in reps)) err(`${at}.faction`, 'expected a kept faction');
      if (!isInt(x.minRep, 1)) err(`${at}.minRep`, 'expected the standing asked, in raw points');
      if (x.cost != null && !isInt(x.cost, 1)) err(`${at}.cost`, 'expected copper');
      if (!Array.isArray(x.items) || !x.items.length) err(`${at}.items`, 'expected the items it takes');
      else x.items.forEach((g, k) => void stack(g, `${at}.items[${k}]`));
      if (x.bought != null) {
        if (!Array.isArray(x.bought) || !x.bought.length) err(`${at}.bought`, 'expected a list of items');
        else x.bought.forEach((g, k) => void stack(g, `${at}.bought[${k}]`));
        if (!isInt(x.cost, 1)) err(`${at}.cost`, 'a bought material is paid in gold: expected the cost');
      }
      if (!isStr(x.reward) || !(x.reward in items)) err(`${at}.reward`, 'expected an item of the world');
      else {
        const it = items[x.reward] as Obj;
        if (!isStr(it.slot) || !Array.isArray(it.use) || !it.use.includes(x.cls)) err(`${at}.reward`, `expected a piece of gear the class ${String(x.cls)} wears`);
      }
    });
  }

  /* --- the buffs --- */
  if (!isObj(p.buffs)) err('buffs', 'expected { item: { spell, aura, durationMs, kinds, playable } }');
  else
    for (const [id, b] of Object.entries(p.buffs)) {
      const at = `buffs.${id}`;
      if (!(id in items)) err(at, 'expected an item of the world');
      if (!isObj(b) || !isInt(b.spell, 1) || !isInt(b.aura, 1) || !isInt(b.durationMs, 1) || typeof b.playable !== 'boolean' || !Array.isArray(b.kinds)) {
        err(at, 'expected { spell, aura, durationMs (> 0), kinds, playable }');
        continue;
      }
      for (const k of b.kinds) if (!(AURA_KINDS as readonly unknown[]).includes(k)) err(`${at}.kinds`, `unknown aura kind "${String(k)}"`);
      if (b.playable && !(String(b.aura) in spells)) err(`${at}.aura`, `the aura spell ${String(b.aura)} is not in the world's spells`);
    }

  /* --- the kill reputation of the creatures --- */
  for (const [id, cdef] of Object.entries(creatures)) {
    if (!isObj(cdef) || cdef.repOnKill == null) continue;
    const at = `creatures.${id}.repOnKill`;
    if (!Array.isArray(cdef.repOnKill) || !cdef.repOnKill.length) {
      err(at, 'expected a non-empty list');
      continue;
    }
    for (const r of cdef.repOnKill) if (!isObj(r) || !isStr(r.faction) || !(r.faction in reps) || !isInt(r.value, 1) || !isInt(r.cap) || (r.cap as number) > 7) err(at, 'expected [{ faction (kept), value (> 0), cap (a standing, 0..7) }]');
  }
}
