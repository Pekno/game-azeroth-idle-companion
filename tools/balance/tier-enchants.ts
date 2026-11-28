/*
 * The enchants a raid guild's members wear in the balance report (tier raids only). Classic raiders enchanted their gear: a member at 60 carries, on each
 * slot the world's Enchanting recipes reach, the plain enchant that is worth most to their class and role (the gear's own weights, sim/item-value.ts).
 * Tooling only: the game's guild members roll a suffix and no enchant (sim/mate-gear.ts).
 */
import type { Content, EnchantDef, RecipeDef } from '../../src/content/types.ts';
import { plainEnchant, recipeUsable } from '../../src/content/enchants.ts';
import { aimFits, recipeAim, type EnchantAim } from '../../src/sim/enchant.ts';
import { itemValue } from '../../src/sim/item-value.ts';
import { wornItems, type Who } from '../../src/sim/mate-gear.ts';
import { SLOTS, type ClassId, type Gear, type Item, type Role, type SlotKey } from '../../src/sim/types.ts';
import { CONFIG } from '../../src/sim/config.ts';

export interface RaidEnchant {
  recipe: RecipeDef;
  aim: EnchantAim;
  def: EnchantDef;
}

const listed = new WeakMap<Content, RaidEnchant[]>();

/** The world's Enchanting recipes the game plays (a plain enchantment and a name that says its aim). */
export function raidEnchants(content: Content): RaidEnchant[] {
  let out = listed.get(content);
  if (!out) {
    out = [];
    for (const recipe of content.crafting.recipes) {
      if (recipe.craft !== 'enchanting' || !recipeUsable(content, recipe)) continue;
      const def = plainEnchant(content, recipe.enchant);
      const aim = recipeAim(recipe);
      if (def && aim) out.push({ recipe, aim, def });
    }
    listed.set(content, out);
  }
  return out;
}

/** The item with an enchant's numbers added: a probe to weigh with the gear's own weights (`itemValue` ignores `Item.enchant`); never worn. */
function probeOf(it: Item, def: EnchantDef): Item {
  const p: Item = structuredClone(it);
  for (const s of def.stats ?? []) {
    const have = p.stats.find((x) => x.stat === s.stat);
    if (have) have.v += s.v;
    else p.stats.push({ stat: s.stat, v: s.v });
  }
  if (def.combat) {
    const combat = (p.combat ??= {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(def.combat)) {
      if (typeof v === 'number') combat[k] = ((combat[k] as number | undefined) ?? 0) + v;
      else if (v && typeof v === 'object') {
        const into = (combat[k] ??= {}) as Record<string, number>;
        for (const [k2, v2] of Object.entries(v as Record<string, number>)) into[k2] = (into[k2] ?? 0) + v2;
      }
    }
  }
  if (def.armor) p.armor = (p.armor ?? 0) + def.armor;
  if (def.damage && p.dmg) {
    p.dmg.min += def.damage;
    p.dmg.max += def.damage;
  }
  return p;
}

/** What an enchant adds to the item, in points of the spec's main stat (the same weights as the gear). */
export function enchantValue(it: Item, def: EnchantDef, cls: ClassId, role: Role, level: number): number {
  return itemValue(probeOf(it, def), cls, role, level) - itemValue(it, cls, role, level);
}

/** The best plain enchant, by slot, for a member's worn gear (`{}` below the level cap): the enchantment's id. */
export function bestEnchants(content: Content, who: Who, gear: Gear): Partial<Record<SlotKey, string>> {
  const out: Partial<Record<SlotKey, string>> = {};
  if (who.level < CONFIG.levels.max) return out;
  const worn = wornItems(content, who, gear);
  const list = raidEnchants(content);
  for (const slot of SLOTS) {
    const it = worn[slot];
    if (!it) continue;
    // (An enchanted id would roll a different suffix in itemOf: those items stay bare.)
    if (it.id && content.items[it.id]?.suffixPool) continue;
    let best: { id: string; v: number } | null = null;
    for (const { aim, def } of list) {
      if (!aimFits(aim, slot, it)) continue;
      const v = enchantValue(it, def, who.cls, who.role, who.level);
      if (!best || v > best.v || (v === best.v && def.id < best.id)) best = { id: def.id, v };
    }
    if (best && best.v > 0) out[slot] = best.id;
  }
  return out;
}

const copies = new WeakMap<Content, Content>();
const copyOf = new WeakSet<Content>();

/**
 * The report's own copy of the content, where an enchanted piece has an id: a shallow copy (everything shared but the `items` map) that hides extra entries
 * `<itemId>@<enchantId>` (the item's template with `enchant` set, defined on first use by `enchantedId`). They are not enumerable, so no pool built from
 * `Object.entries(content.items)` (a stranger's gear, a loot table) ever holds one: only the members dressed by `enchantGear` wear them.
 */
export function enchantedContent(content: Content): Content {
  let out = copies.get(content);
  if (!out) {
    out = { ...content, items: { ...content.items } };
    copies.set(content, out);
    copyOf.add(out);
  }
  return out;
}

/** The id a piece wears once enchanted (the hidden entry made on first use); throws on a content that is not an `enchantedContent`. */
export function enchantedId(content: Content, itemId: string, enchantId: string): string {
  if (!copyOf.has(content)) throw new Error('enchantedId: the content is not an enchantedContent');
  const id = `${itemId}@${enchantId}`;
  if (!Object.prototype.hasOwnProperty.call(content.items, id)) {
    const template = content.items[itemId];
    if (!template) throw new Error(`enchantedId: no item ${itemId}`);
    Object.defineProperty(content.items, id, { value: { ...template, enchant: enchantId }, enumerable: false });
  }
  return id;
}

/** The world's item id under an enchanted one. */
export const baseItemId = (id: string): string => id.split('@')[0];

/** The member's gear with its best enchants on (each enchanted piece wears its hidden id); `content` is an `enchantedContent`. */
export function enchantGear(content: Content, who: Who, gear: Gear): Gear {
  const base: Gear = {};
  for (const slot of SLOTS) if (gear[slot]) base[slot] = baseItemId(gear[slot]!);
  const out: Gear = { ...base };
  for (const [slot, enchant] of Object.entries(bestEnchants(content, who, base)) as [SlotKey, string][]) out[slot] = enchantedId(content, base[slot]!, enchant);
  return out;
}
