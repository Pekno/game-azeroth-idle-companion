import { CONFIG } from '../../sim/config.ts';
import { DISENCHANT_ID, recipeUsable } from '../../content/enchants.ts';
import type { Content } from '../../content/types.ts';
import type { CraftEntry, Player, SlotKey } from '../../sim/types.ts';
import { SLOTS } from '../../sim/types.ts';
import type { Ctx } from './context.ts';
import { professionsV4 } from './professions.ts';
import { CRAFT_SKILLS, type Obj, isObj, list, num, strList } from './shared.ts';

/* The crafts, the recipes and the queue. */

/**
 * The crafting fields: the known crafts (Smelting rides Mining and is never listed), as many as the gatherers leave of CONFIG.professions.max, a skill 1..300, `max`
 * one of the ranks' caps at least the skill, `spec` a whole spell id or null; the recipes learned (« recipe:<spell> », once each, at most 800), their cooldowns
 * (game ms, at most 14 days) and the queue (at most CONFIG.crafting.queue.entries entries of 1..CONFIG.crafting.queue.copies copies). The world's recipes are
 * checked against the content when it is given; createPlayer drops the rest (a craft not held, a recipe of another craft).
 */
export function craftFields(o: Obj, content?: Content): Pick<Player, 'crafts' | 'recipes' | 'craftCds' | 'craftQueue'> {
  const crafts: Player['crafts'] = {};
  const caps: number[] = CONFIG.professions.ranks.map((r) => r.max);
  const top = caps[caps.length - 1];
  const room = CONFIG.professions.max - Object.keys(professionsV4(o.professions)).length;
  if (isObj(o.crafts)) {
    for (const id of CRAFT_SKILLS) {
      const v = o.crafts[id];
      if (!isObj(v) || Object.keys(crafts).length >= room) continue;
      const skill = Math.round(num(v.skill, 1, 1, top));
      const max = typeof v.max === 'number' && caps.includes(v.max) && v.max >= skill ? v.max : (caps.find((c) => c >= skill) ?? top);
      const spec = Number.isInteger(v.spec) && (v.spec as number) >= 1 ? (v.spec as number) : null;
      crafts[id] = { skill, max, spec };
    }
  }
  const known = (id: string): boolean => /^recipe:\d+$/.test(id) && (!content || content.crafting.recipes.some((r) => r.id === id && recipeUsable(content, r)));
  // (The queue also holds Disenchanting, the sim's own entry.)
  const queued = (id: string): boolean => id === DISENCHANT_ID || known(id);
  const recipes = strList(o.recipes).filter((id, i, all) => known(id) && all.indexOf(id) === i).slice(0, 800);
  const craftCds: Record<string, number> = {};
  if (isObj(o.craftCds)) {
    for (const [id, v] of Object.entries(o.craftCds).slice(0, 800)) if (known(id) && typeof v === 'number' && Number.isFinite(v) && v >= 1) craftCds[id] = Math.min(14 * 86_400_000, Math.round(v));
  }
  const Q = CONFIG.crafting.queue;
  const craftQueue: Player['craftQueue'] = [];
  for (const e of list(o.craftQueue)) {
    if (craftQueue.length >= Q.entries) break;
    if (!isObj(e) || typeof e.recipe !== 'string' || !queued(e.recipe)) continue;
    const entry: CraftEntry = { recipe: e.recipe, n: Math.round(num(e.n, 1, 1, Q.copies)) };
    // An enchantment goes on a slot of the doll (one copy, whether the player agreed to replace); Disenchanting names its bag item.
    if (SLOTS.includes(e.slot as SlotKey)) entry.slot = e.slot as SlotKey;
    if (e.replace === true) entry.replace = true;
    if (typeof e.item === 'string' && /^item:\d+$/.test(e.item)) entry.item = e.item;
    if (typeof e.name === 'string' && e.name) entry.name = e.name.slice(0, 80);
    if (e.recipe === DISENCHANT_ID && !entry.item) continue;
    if (e.recipe !== DISENCHANT_ID && content?.crafting.recipes.find((r) => r.id === e.recipe)?.enchant && !entry.slot) continue;
    craftQueue.push(entry);
  }
  return { crafts, recipes, craftCds, craftQueue };
}

export const sanitizeCrafting = ({ o, content }: Ctx): ReturnType<typeof craftFields> => craftFields(o, content);
