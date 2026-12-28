import { tr } from '../i18n/index.ts';
import type { Content, CraftId, CraftSkillId, RecipeDef } from '../content/types.ts';
import { CRAFTS } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { cdText, craftDef, craftEnabled, craftName, recipeOfItem, enchantBlock, enchantOfRecipe, recipeById, recipesOf, shadeAt, skillUpChance, trainTerms } from './crafting.ts';
import type { Game } from './game.ts';
import { available } from './guild.ts';
import { atUniqueLimit } from './loot-conditions.ts';
import { instantiate } from './loot-table.ts';
import { enchantText, putEnchant } from './enchant.ts';
import { msg } from './text.ts';
import { addBag, addLoot, countOf, ME, itemCount, removeItems } from './player.ts';
import { levelCap, levelSkill, mateProfessions } from './professions.ts';
import { bagRoom } from './road.ts';
import { fnv1a, Rng } from './rng.ts';
import type { CraftOrder, GuildMember, SlotKey } from './types.ts';

/*
 * The guild's crafters (issue #2). Every person of the world has 0 to 2 crafts, from the hash of their name alone (`craft:<name>`: nothing is drawn on a stream,
 * nothing is saved for a contact or an applicant), taking only the profession slots the gathering draw (`mateProfessions`, untouched) leaves them. A member's
 * skill is saved (`MemberSave.crafts`), starts at what their level gives (`levelSkill`) and rises with the time they play online (`artisanTick`).
 */

const A = CONFIG.artisans;
const SKILL_CAP = 300;

/** The crafts that take a slot (every enabled one but Smelting, which rides Mining). */
const slotCrafts = (): CraftSkillId[] => CRAFTS.filter((c): c is CraftSkillId => c !== 'smelting' && craftEnabled(c));

/** A name's crafts: 0, 1 or 2 by CONFIG.artisans.crafts, cut to the slots their gathering professions leave. From its hash alone. */
export function personCrafts(name: string): CraftSkillId[] {
  const r = new Rng(fnv1a(`craft:${name}`));
  const x = r.next();
  const wanted = x < A.crafts.none ? 0 : x < A.crafts.one ? 1 : 2;
  const room = Math.max(0, CONFIG.professions.max - mateProfessions(name).length);
  return r.shuffle(slotCrafts()).slice(0, Math.min(wanted, room));
}

/**
 * A person's skill in a craft: 0 when it isn't theirs. Smelting is their Mining's, at their level's skill. Else the saved skill (floored), or the level's
 * when nothing is saved (a contact, an applicant, an old save's member).
 */
export function craftSkillOf(person: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> }, craft: CraftId): number {
  if (craft === 'smelting') return mateProfessions(person.name).includes('mining') ? levelSkill(person.level) : 0;
  if (!personCrafts(person.name).includes(craft)) return 0;
  const saved = person.crafts?.[craft];
  return saved !== undefined ? Math.floor(saved) : levelSkill(person.level);
}

/**
 * The specialization a person holds in a craft (the spell that learns it), or null: the name's hash picks one of the craft's first-tier choices, held once
 * the skill and the level CONFIG.crafting.specs asks are met; when the hash chose the Weaponsmith, a master one (the hash picks which) once its own gate is met.
 */
export function personSpec(content: Content, person: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> }, craft: CraftId): number | null {
  if (craft === 'smelting') return null;
  const skill = craftSkillOf(person, craft);
  if (skill <= 0) return null;
  const specs = craftDef(content, craft).specs;
  const first = specs.filter((s) => CONFIG.crafting.specs[s.spell]?.needs === undefined);
  if (!first.length) return null;
  const r = new Rng(fnv1a(`spec:${person.name}:${craft}`));
  const pick = r.pick(first).spell;
  const met = (spell: number): boolean => {
    const rule = CONFIG.crafting.specs[spell];
    return !!rule && skill >= rule.skill && person.level >= rule.level;
  };
  const masters = specs.filter((s) => CONFIG.crafting.specs[s.spell]?.needs === pick);
  if (masters.length) {
    const m = r.pick(masters).spell;
    if (met(m)) return m;
  }
  return met(pick) ? pick : null;
}

/** Gives a member the saved skill of each craft their name has and none else (the start is what their level gives today); drops saved ones that are not theirs. */
export function initCrafts(m: { name: string; level: number; crafts?: Partial<Record<CraftSkillId, number>> }): void {
  const mine = personCrafts(m.name);
  if (m.crafts) {
    for (const k of Object.keys(m.crafts) as CraftSkillId[]) if (!mine.includes(k)) delete m.crafts[k];
    if (!Object.keys(m.crafts).length) delete m.crafts;
  }
  for (const c of mine) {
    m.crafts ??= {};
    m.crafts[c] ??= levelSkill(m.level);
  }
}

/**
 * A stretch of `mins` game minutes: each member online and not in training raises each saved craft by skillPerHour × their pace, under the cap their level
 * allows (two decimals); every cooldown a member holds runs down, online or not. Draws nothing.
 */
export function artisanTick(g: Game, mins: number): void {
  let changed = false;
  for (const m of g.members) {
    if (m.craftCds) {
      for (const k of Object.keys(m.craftCds)) {
        const left = m.craftCds[k] - mins * 60_000;
        if (left > 0) m.craftCds[k] = left;
        else delete m.craftCds[k];
      }
      if (!Object.keys(m.craftCds).length) delete m.craftCds;
    }
    if (!m.online || m.train || !m.crafts) continue;
    const cap = Math.min(levelCap(m.level), SKILL_CAP);
    for (const c of Object.keys(m.crafts) as CraftSkillId[]) {
      const was = m.crafts[c]!;
      if (was >= cap) continue;
      const now = Math.min(cap, Math.round((was + (A.skillPerHour * (m.pace ?? 1) * mins) / 60) * 100) / 100);
      m.crafts[c] = now;
      if (Math.floor(now) !== Math.floor(was)) changed = true;
    }
  }
  if (changed) g.touch('guild', 'save');
}

/** How fast they learn, said as the word the window shows: null without a saved pace. */
export function paceWord(m: { pace?: number }): 'vite' | 'normalement' | 'lentement' | null {
  if (m.pace === undefined) return null;
  return m.pace >= A.paceWords.fast ? 'vite' : m.pace <= A.paceWords.slow ? 'lentement' : 'normalement';
}


/* ---------- orders: the hero's reagents, a member's cast ---------- */

const itemName = (g: Game, id: string): string => g.content.items[id]?.name ?? id;

/**
 * A member knows a recipe: its craft is theirs, and it is the craft's start, a trainer's or master's row whose skill and level they meet, or one the hero gave them
 * (`recipes`); a specialization it asks is theirs (or the one a master specialization comes after, as the hero's `specOk`).
 */
export function memberKnows(g: Game, m: GuildMember, r: RecipeDef): boolean {
  if (!craftEnabled(r.craft) || craftSkillOf(m, r.craft) <= 0) return false;
  if (r.spec) {
    const have = personSpec(g.content, m, r.craft);
    if (have === null || !(have === r.spec || CONFIG.crafting.specs[have]?.needs === r.spec)) return false;
  }
  if (r.source.kind === 'start') return true;
  if (m.recipes?.includes(r.id)) return true;
  const t = trainTerms(r);
  return !!t && craftSkillOf(m, r.craft) >= t.skill && m.level >= t.level;
}

/** The members who can make a recipe. */
export const craftersOf = (g: Game, r: RecipeDef): GuildMember[] => g.members.filter((m) => memberKnows(g, m, r));

/** The recipes of a craft that make something and that at least one member knows, easiest first. */
export const guildRecipes = (g: Game, craft: CraftId): RecipeDef[] => recipesOf(g.content, craft).filter((r) => (r.product || r.enchant) && g.members.some((m) => memberKnows(g, m, r)));

/** The reagents (not the tools: the crafter carries their own) the bags lack for one cast, « 2 × Fiery Core », or ''. */
const missingReagents = (g: Game, r: RecipeDef): string =>
  r.reagents.filter((x) => itemCount(g.player, x.item) < x.count).map((x) => `${x.count - itemCount(g.player, x.item)} × ${itemName(g, x.item)}`).join(', ');

/** Why an order can't be placed now (null: it can), in this order: who and what, the member's recipes, their one order, the 10 rows, the reagents, the enchantment's piece. */
export function orderBlock(g: Game, name: string, recipeId: string, slot?: SlotKey | null, replace = false): string | null {
  const m = g.member(name);
  const r = recipeById(g.content, recipeId);
  if (!m) return tr('Ce membre n’est pas dans ta guilde.');
  if (!r) return tr('Cette recette n’existe pas.');
  if (!r.product && !r.enchant) return tr('Cette recette ne fabrique pas encore d’objet.');
  if (!memberKnows(g, m, r)) return tr`${m.name} ne connaît pas cette recette.`;
  const orders = g.player.craftOrders;
  if (orders.some((o) => o.member === name && (o.state === 'cast' || o.state === 'ready'))) return tr`${m.name} a déjà une commande en cours.`;
  if (orders.filter((o) => o.state !== 'done').length >= A.orders.max) return tr`Tu as trop de commandes (${A.orders.max}).`;
  const lack = missingReagents(g, r);
  if (lack) return tr`Il te manque : ${lack}.`;
  if (r.enchant) return enchantBlock(g, r, slot ?? null, replace);
  return null;
}

/** « Commander » (the `order` command): the reagents leave the bags, the member begins the cast. */
export function placeOrder(g: Game, name: string, recipeId: string, slot?: SlotKey, replace = false): boolean {
  const why = orderBlock(g, name, recipeId, slot, replace);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const r = recipeById(g.content, recipeId)!;
  for (const x of r.reagents) removeItems(p, x.item, x.count);
  if (p.craftOrders.length >= A.orders.max) p.craftOrders.splice(p.craftOrders.findIndex((o) => o.state === 'done'), 1);
  p.craftOrders.push({ seq: ++p.orderSeq, member: name, recipe: r.id, reagents: r.reagents.map((x) => ({ item: x.item, count: x.count })), t: 0, state: 'cast', ...(r.enchant && slot ? { slot } : {}), ...(r.enchant && replace ? { replace: true } : {}) });
  g.say(tr`Commande passée à ${name} : ${r.name}.`, 'gold');
  g.touch('save', 'inventory', 'shop', 'guild');
  return true;
}

/** The cast of an order ends: the product's count is drawn on the order's own branch of `rng.craft` (the stream itself is never advanced), then one skill-up draw. */
function finishOrder(g: Game, o: CraftOrder, m: GuildMember, r: RecipeDef): void {
  const rng = g.rng.craft.branch(fnv1a(`order:${o.member}:${o.recipe}:${o.seq}`));
  const prod = r.product;
  if (prod) o.n = prod.max && prod.max > prod.count ? prod.count + rng.int(prod.max - prod.count + 1) : prod.count;
  const skill = craftSkillOf(m, r.craft);
  const mine = r.craft === 'smelting' ? undefined : m.crafts?.[r.craft];
  if (mine !== undefined && mine < Math.min(levelCap(m.level), SKILL_CAP)) {
    const chance = skillUpChance(shadeAt(skill, r));
    if (chance > 0 && rng.int(1000) < chance) m.crafts![r.craft as CraftSkillId] = Math.min(Math.min(levelCap(m.level), SKILL_CAP), Math.floor(mine) + 1);
  }
  if (r.cooldownMs) (m.craftCds ??= {})[r.id] = r.cooldownMs;
  o.state = 'ready';
  g.say(tr`[Guilde] ${m.name} : ta commande est prête (${r.name}), je te la donne en ville.`, 'guild', 'guild');
  g.touch('save', 'inventory', 'guild', 'shop');
  // Already in the Town: hand it over now rather than at the next visit.
  if (g.zone.phase === 'inn') deliverOrders(g);
}

/** Each tick: an order advances while its member is available and the recipe is not on their cooldown, and ends at the recipe's own cast time. */
export function ordersStep(g: Game, dt: number): void {
  const orders = g.player.craftOrders;
  if (!orders.some((o) => o.state === 'cast')) return;
  // (A copy: finishing an order in the Town delivers at once, which can remove rows of the list.)
  for (const o of [...orders]) {
    if (o.state !== 'cast') continue;
    const m = g.member(o.member);
    const r = recipeById(g.content, o.recipe);
    if (!m || !r) {
      o.state = 'back';
      o.why = 'gone';
      continue;
    }
    if (!available(m) || (m.craftCds?.[o.recipe] ?? 0) > 0) continue;
    o.t += dt;
    if (o.t >= r.castMs) finishOrder(g, o, m, r);
  }
}

/** An order as the window says it: the state's word and, as text, why it waits or what it is. */
export function orderStatus(g: Game, o: CraftOrder): { state: 'En cours' | 'Prête' | 'Livrée' | 'Annulée'; note: string } {
  if (o.state === 'done') return { state: 'Livrée', note: '' };
  if (o.state === 'back') return { state: 'Annulée', note: tr('réactifs rendus en ville') };
  if (o.state === 'ready') {
    const r = recipeById(g.content, o.recipe);
    const n = o.n ?? r?.product?.count ?? 1;
    const blocked = !!r?.product && !r.enchant && (atUniqueLimit(g, r.product.item, n) || !stacksFit(g, [{ item: r.product.item, count: n }]));
    return { state: 'Prête', note: blocked ? tr('ton sac est plein') : '' };
  }
  const m = g.member(o.member);
  if (!m) return { state: 'En cours', note: tr`${o.member} n’est plus dans la guilde` };
  if (!m.online) return { state: 'En cours', note: tr`${m.name} est hors ligne` };
  if (m.busy) return { state: 'En cours', note: tr`${m.name} est en donjon` };
  if (m.train) return { state: 'En cours', note: tr`${m.name} est à l’entraînement` };
  const cd = m.craftCds?.[o.recipe] ?? 0;
  if (cd > 0) return { state: 'En cours', note: tr`recharge : encore ${cdText(cd)}` };
  return { state: 'En cours', note: '' };
}

/** The stacks fit in the bags: space in stacks of the same item, then free cells. */
export function stacksFit(g: Game, list: ReadonlyArray<{ item: string; count: number }>): boolean {
  const p = g.player;
  let free = bagRoom(g) - p.bag.length;
  for (const x of list) {
    const size = Math.max(1, g.content.items[x.item]?.stack ?? 1);
    const space = p.bag.reduce((s, it) => s + (it.id === x.item ? Math.max(0, size - countOf(it)) : 0), 0);
    const more = x.count - space;
    if (more > 0) free -= Math.ceil(more / size);
    if (free < 0) return false;
  }
  return true;
}

/** Puts an order's reagents back in the bags (the caller checked they fit). */
export function giveBack(g: Game, o: CraftOrder): void {
  for (const x of o.reagents) {
    const it = instantiate(g.content, x.item);
    if (!it) continue;
    if (x.count > 1) it.count = x.count;
    addBag(g, it, true);
  }
  g.touch('inventory', 'save', 'shop');
}

/** « Annuler » (the `orderCancel` command): a cast gives the reagents back at once when they fit, else at the next Town visit; a delivered row is removed; a made one waits in town. */
export function cancelOrder(g: Game, seq: number): boolean {
  const orders = g.player.craftOrders;
  const o = orders.find((x) => x.seq === seq);
  if (!o) return false;
  if (o.state === 'ready') {
    g.say(tr('Elle est déjà fabriquée : elle t’attend en ville.'), 'red');
    return false;
  }
  if (o.state === 'done') orders.splice(orders.indexOf(o), 1);
  else if (o.state === 'cast') {
    if (stacksFit(g, o.reagents)) {
      giveBack(g, o);
      orders.splice(orders.indexOf(o), 1);
      g.say(tr`Commande annulée : tes réactifs te sont rendus (${recipeById(g.content, o.recipe)?.name ?? o.recipe}).`, 'dim');
    } else {
      o.state = 'back';
      o.why = 'cancel';
      g.say(tr('Commande annulée : tes réactifs te seront rendus en ville.'), 'dim');
    }
  } else return false;
  g.touch('save', 'shop', 'guild');
  return true;
}

/** A member is gone (kicked, rejected, left): their orders still under way become `back`, the reagents wait for the Town. */
export function ordersOfGone(g: Game, name: string): void {
  let n = 0;
  for (const o of g.player.craftOrders) {
    if (o.member !== name || (o.state !== 'cast' && o.state !== 'ready')) continue;
    o.state = 'back';
    o.why = 'gone';
    n++;
    g.say(tr`La commande passée à ${name} est annulée : tes réactifs te seront rendus en ville.`, 'red');
  }
  if (n) g.touch('save', 'inventory', 'shop', 'guild');
}

/**
 * The night's delivery at the Town (zone.ts `errands`, right after the innkeeper's sale, so what arrives is not sold that night): each `ready` order gives its product
 * (or puts its enchantment on the worn piece), each `back` one its reagents, when the bags have room; else it waits for the next visit. A delivered order stays listed as `done`.
 */
export function deliverOrders(g: Game): void {
  const p = g.player;
  if (!p.craftOrders.length) return;
  let changed = false;
  for (const o of [...p.craftOrders].sort((a, b) => a.seq - b.seq)) {
    const r = recipeById(g.content, o.recipe);
    if (o.state === 'ready' && r) {
      if (r.enchant) {
        const why = enchantBlock(g, r, o.slot ?? null, !!o.replace);
        if (why) {
          o.state = 'back';
          o.why = 'failed';
          g.say(tr`${o.member} n’a pas pu enchanter (${r.name}) : ${why} Tes réactifs te seront rendus.`, 'red');
        } else {
          const def = enchantOfRecipe(g.content, r)!;
          const it = putEnchant(g, o.slot!, def);
          g.say(msg`${o.member} enchante ${it} : ${enchantText(def).join(', ')} (${r.name}).`, 'gold', 'loot');
          o.state = 'done';
        }
        changed = true;
      } else if (r.product) {
        const n = o.n ?? r.product.count;
        if (atUniqueLimit(g, r.product.item, n)) continue;
        if (!stacksFit(g, [{ item: r.product.item, count: n }])) continue;
        const it = instantiate(g.content, r.product.item);
        if (!it) continue;
        if (n > 1) it.count = n;
        g.say(msg`${o.member} te remet ${it}${n > 1 ? ` ×${n}` : ''} (${r.name}).`, 'gold', 'loot');
        addBag(g, it, true);
        addLoot(g, it, ME, tr('Commande'));
        o.state = 'done';
        changed = true;
      }
    } else if (o.state === 'ready') {
      o.state = 'back';
      o.why = 'gone';
      changed = true;
    }
    if (o.state === 'back') {
      if (!stacksFit(g, o.reagents)) continue;
      giveBack(g, o);
      g.say(tr`Tes réactifs te sont rendus : ${o.reagents.map((x) => `${x.count} × ${itemName(g, x.item)}`).join(', ')}.`, 'gold', 'loot');
      p.craftOrders.splice(p.craftOrders.indexOf(o), 1);
      changed = true;
    }
  }
  while (p.craftOrders.length > A.orders.max) {
    const k = p.craftOrders.findIndex((o) => o.state === 'done');
    if (k < 0) break;
    p.craftOrders.splice(k, 1);
  }
  if (changed) g.touch('save', 'inventory', 'shop', 'guild');
}


/* ---------- recipes handed to a member, followed recipes ---------- */

/** The member can learn the recipe: its craft is theirs, their skill meets its own, its specialization is theirs, their level meets the item's (when given), and they don't know it. */
function canLearn(g: Game, m: GuildMember, r: RecipeDef, itemId?: string): boolean {
  if (!craftEnabled(r.craft) || r.craft === 'smelting' || craftSkillOf(m, r.craft) < Math.max(1, r.skill)) return false;
  if (r.spec) {
    const have = personSpec(g.content, m, r.craft);
    if (have === null || !(have === r.spec || CONFIG.crafting.specs[have]?.needs === r.spec)) return false;
  }
  if (itemId && m.level < (g.content.items[itemId]?.req ?? 0)) return false;
  return !memberKnows(g, m, r);
}

/** The members who can learn a recipe (from the item that teaches it, when given: its level counts). */
export const learnersOf = (g: Game, r: RecipeDef, itemId?: string): GuildMember[] => g.members.filter((m) => canLearn(g, m, r, itemId));

/** Why the recipe item of a bag cell can't be handed to a member now (null: it can). */
export function giveRecipeBlock(g: Game, bagIndex: number, name: string): string | null {
  const it = g.player.bag[bagIndex];
  if (!it) return tr('Il n’y a rien là.');
  const r = recipeOfItem(g.content, it.id);
  if (!r) return tr('Cet objet n’enseigne rien.');
  const m = g.member(name);
  if (!m) return tr('Ce membre n’est pas dans ta guilde.');
  if (craftSkillOf(m, r.craft) <= 0 || !craftEnabled(r.craft)) return tr`${m.name} n’a pas ${craftName(r.craft)}.`;
  if (memberKnows(g, m, r)) return tr`${m.name} connaît déjà cette recette.`;
  if (craftSkillOf(m, r.craft) < r.skill) return tr`${m.name} n’a pas ${r.skill} en ${craftName(r.craft)}.`;
  if (!canLearn(g, m, r)) return tr`${m.name} n’a pas la spécialisation qu’il faut.`;
  const need = g.content.items[it.id!]?.req ?? 0;
  if (m.level < need) return tr`${m.name} n’a pas le niveau ${need}.`;
  return null;
}

/** « Confier » (the `giveRecipe` command, anywhere): one of the item is consumed, the member knows the recipe for good. */
export function giveRecipe(g: Game, bagIndex: number, name: string): boolean {
  const why = giveRecipeBlock(g, bagIndex, name);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const it = p.bag[bagIndex];
  const r = recipeOfItem(g.content, it.id)!;
  const m = g.member(name)!;
  if (countOf(it) > 1) it.count = countOf(it) - 1;
  else p.bag.splice(bagIndex, 1);
  (m.recipes ??= []).push(r.id);
  g.say(msg`${m.name} apprend ${r.name} : ${it} est consommé.`, 'gold');
  g.touch('save', 'inventory', 'hud', 'shop', 'guild');
  return true;
}

/** « Suivre » / « Ne plus suivre » (the `orderWant` command): a recipe a member knows keeps its reagents from the innkeeper's nightly sale, five at most. */
export function orderWant(g: Game, recipeId: string, on: boolean): boolean {
  const p = g.player;
  const r = recipeById(g.content, recipeId);
  const at = p.orderWants.indexOf(recipeId);
  if (!on) {
    if (at < 0) return false;
    p.orderWants.splice(at, 1);
  } else {
    if (at >= 0) return false;
    if (!r || !(r.product || r.enchant) || !g.members.some((m) => memberKnows(g, m, r))) {
      g.say(tr('Aucun membre de ta guilde ne connaît cette recette.'), 'red');
      return false;
    }
    if (p.orderWants.length >= A.orders.wants) {
      g.say(tr`Tu suis déjà ${A.orders.wants} recettes.`, 'red');
      return false;
    }
    p.orderWants.push(recipeId);
  }
  g.touch('save', 'inventory', 'shop', 'guild');
  return true;
}
