import { DOLL_SLOTS, HANDS, ITEM_KINDS, POTION_KINDS, SLOTS, SUPPLY_KINDS } from '../../sim/types.ts';
import { QUALITIES } from '../types.ts';
import { isObj, isStr, isNum, isStrList, school } from './context.ts';
import type { Obj, Validator } from './context.ts';

const KINDS: readonly string[] = ITEM_KINDS;

/** The stat names an item's bonuses carry (sim/scale.ts STAT_NAME: content can't import the sim). */
const ITEM_STATS: readonly string[] = ['Force', 'Agilité', 'Endurance', 'Intelligence', 'Esprit'];

export const itemDefs: Validator = (ctx) => {
  const { err, p, classIds } = ctx;
  /** An item template of the world: like an item, but nobody may be able to use it (junk, other classes). */
  function template(path: string, it: unknown): void {
    if (!isObj(it) || !isStr(it.name) || !QUALITIES.includes(it.quality as never) || !KINDS.includes(it.kind as string)) {
      return err(path, 'expected an item');
    }
    // (The doll's cosmetic slots, a shirt and a tabard, are slots of an item too.)
    if (it.slot != null && !DOLL_SLOTS.includes(it.slot as never)) err(`${path}.slot`, `unknown slot "${String(it.slot)}"`);
    if (it.hand != null && !HANDS.includes(it.hand as never)) err(`${path}.hand`, `unknown grip "${String(it.hand)}"`);
    if (!isNum(it.level) || !isNum(it.price) || !Array.isArray(it.stats)) err(path, 'expected level, price, stats');
    if (!Array.isArray(it.use) || !it.use.every((c) => classIds.has(c as string))) err(`${path}.use`, 'expected a list of class ids');
    if (it.only != null && (!Array.isArray(it.only) || !it.only.length || !it.only.every((c) => classIds.has(c as string)))) err(`${path}.only`, 'expected a non-empty list of class ids');
    if (it.stack != null && !(isNum(it.stack) && Number.isInteger(it.stack) && it.stack >= 1)) err(`${path}.stack`, 'expected a whole number of at least 1');
    // A bag holds an even number of cells from 4 to 20 (the client has a container frame for each: 4, 6… 20) and is worn in a bag slot, not on the doll.
    if (it.kind === 'bag') {
      if (!(isNum(it.slots) && Number.isInteger(it.slots) && it.slots >= 4 && it.slots <= 20 && it.slots % 2 === 0)) err(`${path}.slots`, 'a bag expects an even number of cells from 4 to 20');
      if (it.slot != null) err(`${path}.slot`, 'a bag has no slot on the doll');
    } else if (it.slots != null) err(`${path}.slots`, 'only a bag has cells');
    if (it.set != null && !isStr(it.set)) err(`${path}.set`, 'expected an item set id');
    // Classic's durability: points, the repair column (0..28) and a DurabilityCosts row for the item's level.
    if (it.maxDur != null) {
      const costs = isObj(p.durability) && isObj(p.durability.costs) ? p.durability.costs : {};
      if (!(isNum(it.maxDur) && Number.isInteger(it.maxDur) && it.maxDur >= 1)) err(`${path}.maxDur`, 'expected a whole number of points of at least 1');
      else if (!(isNum(it.dcost) && Number.isInteger(it.dcost) && it.dcost >= 0 && it.dcost <= 28)) err(`${path}.dcost`, 'expected a repair column from 0 to 28');
      else if (!Array.isArray(costs[String(it.level)])) err(`${path}.level`, `durability.costs has no row for item level ${String(it.level)}`);
    } else if (it.dcost != null) err(`${path}.dcost`, 'a repair column needs maxDur');
    const lines = (at: string, v: unknown): void => {
      if (!Array.isArray(v) || !v.length || !v.every((l) => isStr(l) && l.trim())) err(at, 'expected a non-empty list of non-empty lines');
    };
    if (it.effects != null) lines(`${path}.effects`, it.effects);
    // What a conjured stone does: the spell its use slot casts (and the cooldown it carries), the proc a held one gives the main-hand weapon: spells of the world.
    const spells: Obj = isObj(p.spells) ? p.spells : {};
    if (it.cast != null) {
      const c = it.cast;
      if (!isObj(c) || !(isNum(c.spell) && Number.isInteger(c.spell) && String(c.spell) in spells)) err(`${path}.cast`, 'expected { spell: a spell of the world, category?, categoryMs?, cooldownMs? }');
      else for (const k of ['category', 'categoryMs', 'cooldownMs']) if (c[k] != null && !(isNum(c[k]) && Number.isInteger(c[k]) && (c[k] as number) >= 0)) err(`${path}.cast.${k}`, 'expected a whole number of 0 or more');
    }
    if (it.heldProc != null) {
      const h = it.heldProc;
      if (!isObj(h) || !(isNum(h.spell) && Number.isInteger(h.spell) && String(h.spell) in spells)) err(`${path}.heldProc`, 'expected { spell: a spell of the world, and one of chance, ppm, perSec }');
      else {
        for (const k of ['chance', 'ppm', 'perSec']) if (h[k] != null && !(isNum(h[k]) && (h[k] as number) > 0)) err(`${path}.heldProc.${k}`, 'expected a number above 0');
        if ([h.chance, h.ppm, h.perSec].filter((x) => x != null).length > 1) err(`${path}.heldProc`, 'expected one rate at most: chance, ppm or perSec');
      }
    }
    if (it.suffixPool != null && !(isStr(it.suffixPool) && isObj(p.suffixPools) && it.suffixPool in p.suffixPools)) err(`${path}.suffixPool`, `unknown suffix pool "${String(it.suffixPool)}"`);
  }

  const items: Obj = isObj(p.items) ? p.items : {};
  ctx.items = items;
  if (!isObj(p.items)) err('items', 'expected an object');
  for (const [id, it] of Object.entries(items)) template(`items.${id}`, it);
};

  /** The random suffixes (each a name with stats and/or lines) and the pools of [suffix, weight] items roll from. */
export const suffixes: Validator = (ctx) => {
  const { err, p } = ctx;
  const defs: Obj = isObj(p.suffixes) ? p.suffixes : {};
  const pools: Obj = isObj(p.suffixPools) ? p.suffixPools : {};
  if (!isObj(p.suffixes)) err('suffixes', 'expected an object');
  if (!isObj(p.suffixPools)) err('suffixPools', 'expected an object');
  for (const [id, s] of Object.entries(defs)) {
    const at = `suffixes.${id}`;
    if (!isObj(s) || !isStr(s.name) || !s.name.trim()) {
      err(at, 'expected { name, stats }');
      continue;
    }
    if (!Array.isArray(s.stats)) err(`${at}.stats`, 'expected a list of { stat, v }');
    else s.stats.forEach((b, i) => {
      if (!isObj(b) || !isStr(b.stat) || !ITEM_STATS.includes(b.stat) || !isNum(b.v) || b.v <= 0) err(`${at}.stats[${i}]`, `expected { stat (${ITEM_STATS.join(', ')}), v > 0 }`);
    });
    if (s.effects != null && (!Array.isArray(s.effects) || !s.effects.length || !s.effects.every((l) => isStr(l) && l.trim()))) err(`${at}.effects`, 'expected a non-empty list of non-empty lines');
    if (Array.isArray(s.stats) && !s.stats.length && s.effects == null) err(at, 'gives neither stats nor effects');
  }
  for (const [id, pool] of Object.entries(pools)) {
    if (!Array.isArray(pool) || !pool.length) {
      err(`suffixPools.${id}`, 'expected a non-empty list of [suffix, weight]');
      continue;
    }
    pool.forEach((e, i) => {
      const at = `suffixPools.${id}[${i}]`;
      if (!Array.isArray(e) || e.length !== 2 || !isStr(e[0]) || !isNum(e[1]) || e[1] <= 0) err(at, 'expected [suffix id, weight > 0]');
      else if (!(e[0] in defs)) err(at, `unknown suffix "${e[0]}"`);
    });
  }
};

export const itemBases: Validator = (ctx) => {
  const { err, p, knownClass } = ctx;
  if (!Array.isArray(p.itemBases) || !p.itemBases.length) err('itemBases', 'expected a non-empty list');
  else p.itemBases.forEach((b, i) => {
    const at = `itemBases[${i}]`;
    if (!isObj(b)) return err(at, 'expected an object');
    if (!KINDS.includes(b.kind as string)) err(`${at}.kind`, `unknown kind "${String(b.kind)}"`);
    if (!SLOTS.includes(b.slot as never)) err(`${at}.slot`, `unknown slot "${String(b.slot)}"`);
    if (!isStr(b.name) || !isStr(b.slotLabel) || typeof b.typeLabel !== 'string') err(at, 'missing labels');
    if (b.hand != null && !HANDS.includes(b.hand as never)) err(`${at}.hand`, `unknown grip "${String(b.hand)}"`);
    if (b.speed != null && !(isNum(b.speed) && b.speed > 0)) err(`${at}.speed`, 'expected seconds');
    // Jewelry and held items are all stats; everything else has damage or armor.
    const bare = ['ring', 'neck', 'trinket'].includes(b.slot as string) || b.kind === 'offhand';
    if (b.weapon == null && b.armor == null && !bare) err(at, 'expected weapon or armor factor');
    if (b.schools != null) {
      const ok = Array.isArray(b.schools) && b.schools.length > 0 && b.schools.every((s) => school(s) && s !== 'physical');
      if (!ok) err(`${at}.schools`, 'expected a non-empty list of magic schools');
      if (b.weapon == null) err(`${at}.schools`, 'only a weapon base has schools');
    }
    knownClass(`${at}.use`, b.use);
    // Blue and purple items roll two stats.
    if (!isStrList(b.stats, 2)) err(`${at}.stats`, 'expected at least 2 stats');
  });
};

export const equipEffects: Validator = (ctx) => {
  const { err, p } = ctx;
  if (!isStrList(p.equipEffects)) err('equipEffects', 'expected a non-empty list');
};

export const durability: Validator = (ctx) => {
  const { err, p } = ctx;
  // Classic's durability tables: the client's costs by item level (21 weapon then 8 armor multipliers), the quality modifiers,
  // and the durability of the procedural items by kind (the `durabilityKey` of every base × quality: a unit test checks them).
  const dur = p.durability;
  if (!isObj(dur) || !isObj(dur.costs) || !isObj(dur.quality) || !isObj(dur.proc)) err('durability', 'expected { costs, quality, proc }');
  else {
    if (!Object.keys(dur.costs).length) err('durability.costs', 'expected a row per item level');
    for (const [lv, row] of Object.entries(dur.costs)) {
      if (!Array.isArray(row) || row.length !== 29 || !row.every((n) => isNum(n) && n >= 0)) err(`durability.costs.${lv}`, 'expected 29 multipliers (21 weapon subclasses, then 8 armor ones)');
    }
    for (const q of QUALITIES) if (!(isNum(dur.quality[q]) && (dur.quality[q] as number) >= 0)) err(`durability.quality.${q}`, 'expected a price modifier');
    for (const [k, e] of Object.entries(dur.proc)) {
      if (!isObj(e) || !isNum(e.maxDur) || !Number.isInteger(e.maxDur) || e.maxDur < 0 || !isNum(e.dcost) || !Number.isInteger(e.dcost) || e.dcost < 0 || e.dcost > 28) err(`durability.proc.${k}`, 'expected { maxDur (points, 0: none), dcost (0..28) }');
    }
  }
};

const isPotion = (k: string): boolean => (POTION_KINDS as readonly string[]).includes(k);

export const supplies: Validator = (ctx) => {
  const { err, p, items } = ctx;
  // The innkeeper's food and drink, the healing and mana potions: tiers by level (one per level: the shop and the save address
  // a tier by it), a meal's first one sold from level 1. Each tier names its world item (its icon); a potion tier carries its
  // own numbers (the dump's), and at least one tier of each potion line is the merchant's (`sold`).
  if (!isObj(p.supplies)) err('supplies', 'expected { food: [], drink: [], potion: [], mana: [] }');
  else for (const k of SUPPLY_KINDS) {
    const tiers = p.supplies[k];
    if (!Array.isArray(tiers) || !tiers.length) {
      err(`supplies.${k}`, 'expected a non-empty list');
      continue;
    }
    tiers.forEach((t, i) => {
      if (!isObj(t) || !isStr(t.name) || !isNum(t.level)) err(`supplies.${k}[${i}]`, 'expected { level, name }');
      else {
        if (t.price != null && !(isNum(t.price) && t.price >= 0)) err(`supplies.${k}[${i}].price`, 'expected copper');
        if (t.heal != null && !(isNum(t.heal) && t.heal > 0)) err(`supplies.${k}[${i}].heal`, 'expected points (> 0)');
        if (t.seconds != null && !(isNum(t.seconds) && t.seconds > 0)) err(`supplies.${k}[${i}].seconds`, 'expected seconds (> 0)');
        if (!isStr(t.item) || !(t.item in items)) err(`supplies.${k}[${i}].item`, 'expected an item of the world');
        if (isPotion(k)) {
          const at = `supplies.${k}[${i}]`;
          if (!(isNum(t.price) && t.price > 0)) err(`${at}.price`, 'expected copper (> 0)');
          if (!(isNum(t.heal) && t.heal > 0)) err(`${at}.heal`, 'expected points (> 0)');
          if (!(isNum(t.healMax) && isNum(t.heal) && t.healMax >= t.heal)) err(`${at}.healMax`, 'expected points (at least heal)');
          if (!(isNum(t.cooldownMs) && t.cooldownMs > 0)) err(`${at}.cooldownMs`, 'expected game ms (> 0)');
          if (t.sold != null && t.sold !== true) err(`${at}.sold`, 'expected true or nothing');
        } else if (t.healMax != null || t.cooldownMs != null || t.sold != null) err(`supplies.${k}[${i}]`, 'healMax, cooldownMs and sold are a potion’s');
      }
    });
    if (isPotion(k)) {
      if (!tiers.some((t) => isObj(t) && t.sold === true)) err(`supplies.${k}`, 'expected a tier the merchant sells (sold)');
    } else if (!tiers.some((t) => isObj(t) && t.level === 1)) err(`supplies.${k}`, 'expected a tier sold from level 1');
    const levels = tiers.filter(isObj).map((t) => t.level);
    if (new Set(levels).size !== levels.length) err(`supplies.${k}`, 'expected one tier per level');
  }
};

export const merchant: Validator = (ctx) => {
  const { err, p, items } = ctx;
  // The Town merchant's bags: bags of the world sold without limit, each once, at a price in copper.
  if (!isObj(p.merchant) || !Array.isArray(p.merchant.bags)) err('merchant', 'expected { bags: [{ item, price }] }');
  else {
    const bags = p.merchant.bags;
    if (!bags.length) err('merchant.bags', 'expected a non-empty list');
    bags.forEach((b, i) => {
      const at = `merchant.bags[${i}]`;
      if (!isObj(b)) return err(at, 'expected { item, price }');
      const it = isStr(b.item) ? items[b.item] : undefined;
      if (!isObj(it) || it.kind !== 'bag') err(`${at}.item`, 'expected a bag of the world');
      if (!(isNum(b.price) && Number.isInteger(b.price) && b.price > 0)) err(`${at}.price`, 'expected copper (a whole number above 0)');
    });
    const ids = bags.filter(isObj).map((b) => b.item);
    if (new Set(ids).size !== ids.length) err('merchant.bags', 'expected each bag once');
  }
};
