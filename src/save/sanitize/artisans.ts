import { CONFIG } from '../../sim/config.ts';
import type { CraftOrder, MemberSave, Player, SlotKey } from '../../sim/types.ts';
import { SLOTS } from '../../sim/types.ts';
import type { Ctx } from './context.ts';
import { CRAFT_SKILLS, type Obj, isObj, list, num, strList } from './shared.ts';

/* The guild's crafters (issue #2, no bump): a member's crafts, recipes and cooldowns, and the hero's orders with them. */

/**
 * A member's three crafting fields: `crafts` a skill 1..300 (two decimals) in the crafts that take a slot, at most CONFIG.professions.max of them;
 * `recipes` the recipe ids the hero handed them (once each, at most CONFIG.artisans.recipesMax); `craftCds` the game ms left per recipe
 * (1 ms to CONFIG.artisans.orders.cdMaxMs). Each is absent when empty.
 */
export function memberCraftsV4(raw: Obj): Pick<MemberSave, 'crafts' | 'recipes' | 'craftCds'> {
  const crafts: NonNullable<MemberSave['crafts']> = {};
  if (isObj(raw.crafts)) {
    for (const id of CRAFT_SKILLS) {
      const v = raw.crafts[id];
      if (typeof v !== 'number' || !Number.isFinite(v) || Object.keys(crafts).length >= CONFIG.professions.max) continue;
      crafts[id] = Math.round(num(v, 1, 1, 300) * 100) / 100;
    }
  }
  const recipes = strList(raw.recipes).filter((id, i, all) => /^recipe:\d+$/.test(id) && all.indexOf(id) === i).slice(0, CONFIG.artisans.recipesMax);
  const craftCds: Record<string, number> = {};
  if (isObj(raw.craftCds)) {
    for (const [id, v] of Object.entries(raw.craftCds).slice(0, CONFIG.artisans.recipesMax)) {
      if (/^recipe:\d+$/.test(id) && typeof v === 'number' && Number.isFinite(v) && v >= 1) craftCds[id] = Math.min(CONFIG.artisans.orders.cdMaxMs, Math.round(v));
    }
  }
  return {
    ...(Object.keys(crafts).length ? { crafts } : {}),
    ...(recipes.length ? { recipes } : {}),
    ...(Object.keys(craftCds).length ? { craftCds } : {}),
  };
}

/** One order as saved, or null when it is not one (no reagent left to give back and nothing to deliver: not worth keeping). */
function orderV4(raw: unknown): CraftOrder | null {
  if (!isObj(raw) || typeof raw.member !== 'string' || !raw.member || typeof raw.recipe !== 'string' || !/^recipe:\d+$/.test(raw.recipe)) return null;
  if (raw.state !== 'cast' && raw.state !== 'ready' && raw.state !== 'done' && raw.state !== 'back') return null;
  const reagents: CraftOrder['reagents'] = [];
  for (const r of list(raw.reagents)) {
    if (isObj(r) && typeof r.item === 'string' && /^item:\d+$/.test(r.item) && typeof r.count === 'number' && Number.isFinite(r.count)) {
      const count = Math.round(r.count);
      if (count >= 1 && count <= 10_000) reagents.push({ item: r.item, count });
    }
  }
  const slot = SLOTS.includes(raw.slot as SlotKey) ? (raw.slot as SlotKey) : null;
  return {
    seq: Math.round(num(raw.seq, 0, 0, 1e9)),
    member: raw.member.slice(0, 24),
    recipe: raw.recipe,
    reagents,
    t: Math.round(num(raw.t, 0, 0, 1e9)),
    state: raw.state,
    ...(typeof raw.n === 'number' && Number.isFinite(raw.n) && raw.n >= 1 ? { n: Math.min(1000, Math.round(raw.n)) } : {}),
    ...(slot ? { slot } : {}),
    ...(raw.replace === true ? { replace: true } : {}),
    ...(raw.why === 'gone' || raw.why === 'cancel' || raw.why === 'failed' ? { why: raw.why } : {}),
  };
}

/**
 * The hero's orders (at most CONFIG.artisans.orders.max, the delivered ones go first when there are more), `orderWants` (unique recipe ids, at most
 * `orders.wants`) and `orderSeq` (a whole number at least every order's `seq`). An order still under way (`cast`, `ready`) whose member is not on the roster
 * becomes `back` with `why: 'gone'`, and so does a second one of the same member: never dropped, its reagents are the hero's.
 */
export function sanitizeArtisans({ o, unique }: Ctx): Pick<Player, 'craftOrders' | 'orderWants' | 'orderSeq'> {
  const names = new Set(unique.map((m) => m.name));
  const busy = new Set<string>();
  let orders = list(o.craftOrders).map(orderV4).filter((x): x is CraftOrder => x !== null);
  for (const r of orders) {
    if (r.state !== 'cast' && r.state !== 'ready') continue;
    if (!names.has(r.member)) {
      r.state = 'back';
      r.why = 'gone';
    } else if (busy.has(r.member)) {
      r.state = 'back';
      r.why = 'cancel';
    } else busy.add(r.member);
  }
  const max = CONFIG.artisans.orders.max;
  while (orders.length > max && orders.some((r) => r.state === 'done')) orders.splice(orders.findIndex((r) => r.state === 'done'), 1);
  orders = orders.slice(0, max);
  const orderWants = strList(o.orderWants).filter((id, i, all) => /^recipe:\d+$/.test(id) && all.indexOf(id) === i).slice(0, CONFIG.artisans.orders.wants);
  const orderSeq = Math.max(Math.round(num(o.orderSeq, 0, 0, 1e9)), ...orders.map((r) => r.seq));
  return { craftOrders: orders, orderWants, orderSeq };
}
