import { CONFIG } from './config.ts';
import { STAT_OF } from './scale.ts';
import type { ClassId, Item, ItemCombat, MagicSchool, Role } from './types.ts';

/*
 * What an item is worth to a class in a role, the way the upgrade addons (Pawn) compute it: the sum of its stats times the spec's weights,
 * its equip effects included (spell power, healing, mp5, attack power, hit, crit, spell hit and crit, dodge, parry, block, defense, armor), the
 * weapon's damage a second, hit counted only up to its cap. The weights are CONFIG.weights, measured by simulation (`npm run gear:weights`,
 * tools/gear-weights, docs/commands/gear-weights.md) by level bracket; between two brackets they are interpolated, and under the first or over
 * the last the bracket's own are kept. The spec's main stat weighs 1, so a value is « points of the main stat ».
 *
 * Not valued (said once, here): the resistances, but for a fight that asks for them (`ValueContext.resist`: the points of main stat a point of a school's resistance is worth, sim/resist-gear.ts), the effects that are not
 * numbers on the item (a chance on hit, a use, a set bonus: `Item.effect` and `effects` are text), and a worn enchantment, which stays on the piece
 * it was cast on. Stamina is floored at CONFIG.weights.staFloor for a spec whose measure cannot see survival (a damage dealer's or a healer's meter
 * does not die): it is the one weight that is not measured, an approximation to be replaced by a measure of the group's deaths.
 */

const T = CONFIG.weights;

/** One bracket of the table, or a level's interpolation of two. */
export interface WeightRow {
  /** The stats' weights by id (STAT_IDS in tools/gear-weights/measure.ts); a missing one weighs 0. */
  w: Readonly<Record<string, number>>;
  /** The gear's hit and spell hit (percent) past which the fight gains nothing. */
  hit: number;
  spellHit: number;
}

type RawRow = { readonly main: string; readonly hit: number; readonly spellHit: number; readonly w: Readonly<Record<string, number>> };

const rows = new Map<string, WeightRow>();

/** The weights of a class in a role at a level: the table's rows of the two brackets around it, each stat's weight interpolated. */
function rowOf(cls: ClassId, role: Role, level: number): WeightRow | null {
  const L = Math.max(1, Math.min(CONFIG.levels.max, Math.round(level)));
  const key = `${cls}:${role}:${L}`;
  let row = rows.get(key);
  if (row) return row;
  const spec = (T.specs as unknown as Record<string, Record<number, RawRow>>)[`${cls}:${role}`];
  // (A class or role the table doesn't hold: a test's invented one. The game's own are all there: a unit test checks every class and role.)
  if (!spec) return null;
  const b = T.brackets as readonly number[];
  let lo = b[0];
  let hi = b[b.length - 1];
  for (const x of b) {
    if (x <= L) lo = x;
  }
  for (const x of [...b].reverse()) {
    if (x >= L) hi = x;
  }
  const a = spec[lo];
  const c = spec[hi];
  const t = hi === lo ? 0 : (L - lo) / (hi - lo);
  const w: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a.w), ...Object.keys(c.w)])) w[k] = (a.w[k] ?? 0) * (1 - t) + (c.w[k] ?? 0) * t;
  if (role !== 'tank') w.sta = Math.max(w.sta ?? 0, T.staFloor);
  row = { w, hit: a.hit * (1 - t) + c.hit * t, spellHit: a.spellHit * (1 - t) + c.spellHit * t };
  rows.set(key, row);
  return row;
}

/** The weights of a class in a role at a level; an error for one the table doesn't hold. */
export function weightsAt(cls: ClassId, role: Role, level: number): WeightRow {
  const r = rowOf(cls, role, level);
  if (!r) throw new Error(`No gear weights for ${cls} ${role} (run npm run gear:weights)`);
  return r;
}

/** What the rest of the worn gear already gives, for the stats that are capped. */
export interface ValueContext {
  hit: number;
  spellHit: number;
  /** A fight that calls for resistance: what a point of each school's resistance is worth, in points of the spec's main stat (absent: none is valued). */
  resist?: Partial<Record<MagicSchool, number>>;
}

/** The hit and spell hit the equipment (all of it but `skip`) gives. */
export function wornHit(equipment: Partial<Record<string, Item | undefined>>, skip: readonly string[] = []): ValueContext {
  let hit = 0;
  let spellHit = 0;
  for (const [slot, it] of Object.entries(equipment)) {
    if (!it || skip.includes(slot)) continue;
    hit += it.combat?.hit ?? 0;
    spellHit += it.combat?.spellHit ?? 0;
  }
  return { hit, spellHit };
}

/** The worth of an item level: far under any stat's, enough to order two pieces the weights rate alike. */
const BARE = 0.001;

const SCHOOLS = ['fire', 'frost', 'shadow', 'holy', 'nature', 'arcane'] as const;

/** The weapon's damage a second (0 for an item with none). */
export const itemDps = (it: Item): number => (it.dmg && it.dmg.speed > 0 ? (it.dmg.min + it.dmg.max) / 2 / it.dmg.speed : 0);

/** The part of a capped stat that counts: what is left under the cap once the rest of the gear has its share. */
const under = (have: number, cap: number, v: number): number => Math.max(0, Math.min(v, cap - have));

/**
 * The item's worth to a class in a role at a level (the wearer's), in points of the spec's main stat. `ctx`: the hit the rest of the gear
 * gives (hit is counted up to the cap): absent, nothing else is worn. Armor type is not part of it (items.ts roleFit).
 */
export function itemValue(it: Item, cls: ClassId, role: Role, level: number, ctx: ValueContext = { hit: 0, spellHit: 0 }): number {
  const r = rowOf(cls, role, level);
  if (!r) return it.level * BARE;
  const w = r.w;
  let v = 0;
  for (const s of it.stats) {
    const k = STAT_OF[s.stat];
    if (k) v += s.v * (w[k] ?? 0);
  }
  const c: ItemCombat | undefined = it.combat;
  if (c) {
    v += (c.ap ?? 0) * (w.ap ?? 0) + (c.rap ?? 0) * (w.rap ?? 0) + (c.sp ?? 0) * (w.sp ?? 0) + (c.healing ?? 0) * (w.healing ?? 0) + (c.mp5 ?? 0) * (w.mp5 ?? 0);
    v += (c.crit ?? 0) * (w.crit ?? 0) + (c.spellCrit ?? 0) * (w.spellCrit ?? 0);
    v += (c.dodge ?? 0) * (w.dodge ?? 0) + (c.parry ?? 0) * (w.parry ?? 0) + (c.block ?? 0) * (w.block ?? 0);
    v += (c.blockValue ?? 0) * (w.blockValue ?? 0) + (c.defense ?? 0) * (w.defense ?? 0);
    v += under(ctx.hit, r.hit, c.hit ?? 0) * (w.hit ?? 0) + under(ctx.spellHit, r.spellHit, c.spellHit ?? 0) * (w.spellHit ?? 0);
    for (const s of SCHOOLS) v += (c.spBySchool?.[s] ?? 0) * (w[`sp${s}`] ?? 0);
    v += (c.resist?.armor ?? 0) * (w.armor ?? 0);
    if (ctx.resist) for (const s of SCHOOLS) v += (c.resist?.[s] ?? 0) * (ctx.resist[s] ?? 0);
  }
  v += (it.armor ?? 0) * (w.armor ?? 0) + (it.block ?? 0) * (w.blockValue ?? 0);
  const dps = itemDps(it);
  if (dps > 0) v += dps * (it.slot === 'ranged' ? (w.rdps ?? 0) : (w.wdps ?? 0));
  // (The item level breaks a tie: two pieces the spec weighs alike, or a plain white armor nothing weighs, go by it, as the old rule did.)
  return v + it.level * BARE;
}

/** Whether the item carries anything a spec could weigh: a stat, an equip effect, a weapon's damage, a shield's block. Armor alone is not one. */
export function hasNumbers(it: Item): boolean {
  return it.stats.length > 0 || !!it.dmg || !!it.block || (!!it.combat && Object.entries(it.combat).some(([k, x]) => (k === 'resist' ? Object.keys(x as object).some((r) => r !== 'armor') : !!x)));
}
