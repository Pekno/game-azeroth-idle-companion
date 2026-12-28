import { CONFIG } from '../../sim/config.ts';
import { SCHOOLS, type School } from '../../content/types.ts';
import type { Hand, Item, ItemCombat, SlotKey } from '../../sim/types.ts';
import { DOLL_SLOTS, HANDS } from '../../sim/types.ts';
import { KINDS, QUALITIES, isObj, list, num, oneOf, strList } from './shared.ts';

/* Items: one item as saved, the bag's cell, the doll's slots. */

export const COMBAT_NUMS = ['ap', 'rap', 'sp', 'healing', 'mp5', 'hit', 'crit', 'spellHit', 'spellCrit', 'dodge', 'parry', 'block', 'blockValue', 'defense'] as const;
export const MAGIC_SCHOOLS = ['holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'] as const;

/** An item's equip numbers (ItemCombat): the known fields with finite numbers, the school maps kept to the six magic schools (+ `armor` for resistances). */
export function combatV3(raw: unknown): ItemCombat | null {
  if (!isObj(raw)) return null;
  const out: ItemCombat = {};
  const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v !== 0;
  for (const k of COMBAT_NUMS) if (fin(raw[k])) out[k] = raw[k] as number;
  const bySchool = (m: unknown, extra: readonly string[]): Record<string, number> | null => {
    if (!isObj(m)) return null;
    const r: Record<string, number> = {};
    for (const k of [...MAGIC_SCHOOLS, ...extra]) if (fin(m[k])) r[k] = m[k] as number;
    return Object.keys(r).length ? r : null;
  };
  const sp = bySchool(raw.spBySchool, []);
  if (sp) out.spBySchool = sp;
  const res = bySchool(raw.resist, ['armor']);
  if (res) out.resist = res;
  return Object.keys(out).length ? out : null;
}

export function itemV3(raw: unknown): Item | null {
  if (!isObj(raw) || typeof raw.name !== 'string' || !raw.name) return null;
  const it: Item = {
    name: raw.name,
    quality: oneOf(raw.quality, QUALITIES, 'white'),
    kind: oneOf(raw.kind, KINDS, 'ring'),
    use: strList(raw.use),
    level: num(raw.level, 0, 0),
    price: num(raw.price, 0, 0),
    stats: list(raw.stats)
      .filter(isObj)
      .filter((s) => typeof s.stat === 'string' && typeof s.v === 'number')
      .map((s) => ({ stat: s.stat as string, v: s.v as number })),
  };
  if (DOLL_SLOTS.includes(raw.slot as SlotKey)) it.slot = raw.slot as SlotKey;
  if (HANDS.includes(raw.hand as Hand)) it.hand = raw.hand as Hand;
  const only = strList(raw.only);
  if (only.length) it.only = only;
  if (typeof raw.id === 'string' && raw.id) it.id = raw.id;
  if (typeof raw.suffix === 'string' && /^suffix:\d+$/.test(raw.suffix)) it.suffix = raw.suffix;
  if (typeof raw.type === 'string' && raw.type) it.type = raw.type;
  if (typeof raw.set === 'string' && raw.set) it.set = raw.set;
  if (typeof raw.req === 'number' && raw.req > 0) it.req = Math.round(num(raw.req, 0, 0, 999));
  // A stack (its size is the content's, by id, so only the count is saved).
  const count = Math.round(num(raw.count, 1, 1, CONFIG.bag.maxCount));
  if (count > 1) it.count = count;
  // A bag's cells, a whole number of 1 to 36 (the content's are 4 to 20: a save may hold a bag of an older world).
  if (it.kind === 'bag' && Number.isInteger(raw.slots) && (raw.slots as number) >= 1 && (raw.slots as number) <= 36) it.slots = raw.slots as number;
  // Classic's durability, in points: its maximum, its repair column (0..28) and what is left, a whole number of 0 to the maximum
  // (anything else: whole, as new).
  const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
  if (whole(raw.maxDur, 1, 100000)) it.maxDur = raw.maxDur;
  if (whole(raw.dcost, 0, 28)) it.dcost = raw.dcost;
  if (it.maxDur && whole(raw.dur, 0, it.maxDur - 1)) it.dur = raw.dur;
  if (isObj(raw.dmg) && typeof raw.dmg.min === 'number' && typeof raw.dmg.max === 'number') {
    it.dmg = { min: raw.dmg.min, max: raw.dmg.max, speed: num(raw.dmg.speed, 2.4, 0.1) };
    // A wand's school (anything else: physical).
    if (typeof raw.dmg.school === 'string' && raw.dmg.school !== 'physical' && (SCHOOLS as readonly string[]).includes(raw.dmg.school)) it.dmg.school = raw.dmg.school as School;
  }
  if (typeof raw.armor === 'number') it.armor = raw.armor;
  // What a world template owns beyond the allowlist (player.ts worldItem restores them from the template by id; these keep an
  // item whose id the world lacks): a shield's block value, the equip spells' numbers.
  if (typeof raw.block === 'number' && Number.isFinite(raw.block) && raw.block > 0) it.block = raw.block;
  // A starting shirt of an older save sat in the chest slot with a `shirt` flag: it is a shirt-slot item now, the flag gone.
  if (raw.shirt === true) it.slot = 'shirt';
  const combat = combatV3(raw.combat);
  if (combat) it.combat = combat;
  if (typeof raw.effect === 'string' && raw.effect) it.effect = raw.effect;
  const extra = strList(raw.extra);
  if (extra.length) it.extra = extra;
  // A conjured stone's use (player.ts worldItem restores the rest from the template): its spell, and the percent the maker's
  // Improved Healthstone gave it, a whole number of 1 to 100.
  if (isObj(raw.cast) && Number.isInteger(raw.cast.spell) && (raw.cast.spell as number) > 0) {
    it.cast = { spell: raw.cast.spell as number };
    if (Number.isInteger(raw.cast.pct) && (raw.cast.pct as number) >= 1 && (raw.cast.pct as number) <= 100) it.cast.pct = raw.cast.pct as number;
  }
  // Its spells' and enchantments' lines (a rolled suffix's name and stats are already in the item).
  const effects = strList(raw.effects).filter((l) => l);
  if (effects.length) it.effects = effects;
  // The enchantment on a piece (an enchant of the world: player.ts worldItem drops an id the world lacks or cannot apply). Never on a stack.
  if (typeof raw.enchant === 'string' && /^enchant:\d+$/.test(raw.enchant) && !it.count) it.enchant = raw.enchant;
  return it;
}

/**
 * An item of the bag: an item, and the cell it sits in (sim/bag-cells.ts), a whole number of 0 to 199 (the game moves it to a
 * free cell when it is past the room, or taken twice). Only a bag item keeps one: worn gear and worn bags have no cell.
 */
export function bagItemV3(raw: unknown): Item | null {
  const it = itemV3(raw);
  if (it && isObj(raw) && typeof raw.cell === 'number' && Number.isInteger(raw.cell) && raw.cell >= 0 && raw.cell < 200) it.cell = raw.cell;
  return it;
}

/** Whether an item may sit in that slot, whatever the class (createPlayer checks dual wield against the content). */
export function fitsSlot(it: Item, k: SlotKey): boolean {
  if (it.slot === k) return true;
  if (k === 'ring2') return it.slot === 'ring';
  if (k === 'trinket2') return it.slot === 'trinket';
  return k === 'offhand' && it.slot === 'weapon' && (it.hand ?? 'one') === 'one';
}
