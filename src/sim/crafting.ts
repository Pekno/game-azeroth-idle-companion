import { tr } from '../i18n/index.ts';
import { learnersOf } from './artisans.ts';
import { openOf, opensInto } from './buffs.ts';
import { DISENCHANT_ID, DISENCHANT_SPELL, plainEnchant, recipeUsable } from '../content/enchants.ts';
import type { Content, CraftDef, CraftId, CraftSkillId, EnchantDef, RecipeDef } from '../content/types.ts';
import { CRAFTS } from '../content/types.ts';
import { checkAch } from './achievements.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { aimFits, aimTargets, enchantOf, enchantText, putEnchant, recipeAim } from './enchant.ts';
import { instantiate, rollLoot } from './loot-table.ts';
import { atUniqueLimit, heroLooter, UNIQUE_WHY } from './loot-conditions.ts';
import { addBag, addLoot, countOf, isUp, itemCount, ME, removeItems, times } from './player.ts';
import { professionSlots, rankIndex, rankName, townBlock } from './professions.ts';
import { bagRoom } from './road.ts';
import { money, msg } from './text.ts';
import type { CraftEntry, Item, Player, SlotKey } from './types.ts';
import { SLOTS } from './types.ts';

/*
 * The crafting professions (Blacksmithing, Leatherworking, Tailoring; Alchemy and Enchanting when CONFIG.crafting.enabled lists them; Smelting, which is
 * Mining's): learned and ranked up at the Town's profession trainer like the gatherers (professions.ts), the two main professions counting both together.
 * Their recipes (World.crafting) are learned by where they come from (`source`): the craft's own start, the trainer's rows, a master (the Town's trainer
 * stands in for the teacher Classic scripts: Gloom'rel's Smelt Dark Iron at Mining 230), or a recipe item in the bags, one click. A specialization (a spell
 * a recipe asks, `spec`) is one choice a craft. Crafting is a saved queue of {recipe, copies} added from anywhere and played at the Town: the window opens
 * and stays open while a cast runs (a real pause, the rituals' rule), each cast takes the recipe's own cast time in game ms and, when it ends, spends
 * the reagents, gives the product and maybe a skill point (one draw of `rng.craft`: 100 % orange, 75 % yellow, 25 % green, none gray). The stations
 * the recipes name (`focus`: Forge, Anvil, Black Forge, Moonwell…) are not asked for: the Town's forge and anvil stand in for all of them. Away, nothing
 * crafts (the offline catch-up closes the window as it opens: headless.ts `away`). Nothing here draws from a stream but the skill-up and a ranged product.
 */

const C = CONFIG.crafting;
const P = CONFIG.professions;
const D = C.disenchant;

/** The crafts' French names, as the tabs and the trainer say them (the genre's). */
export const CRAFT_NAME: Readonly<Record<CraftId, string>> = {
  blacksmithing: tr('Forge'),
  leatherworking: tr('Travail du cuir'),
  tailoring: tr('Couture'),
  enchanting: tr('Enchantement'),
  alchemy: tr('Alchimie'),
  smelting: tr('Fonderie'),
};

/** What each craft makes, in a few words (the trainer's line). */
export const CRAFT_WHAT: Readonly<Record<CraftId, string>> = {
  blacksmithing: tr('Armes, armures de mailles et de plaques, pierres d’aiguisage.'),
  leatherworking: tr('Armures de cuir et de mailles, sacs, renforts.'),
  tailoring: tr('Armures de tissu, sacs, étoffes.'),
  enchanting: tr('Enchantements et baguettes.'),
  alchemy: tr('Potions, élixirs, flacons.'),
  smelting: tr('Barres de métal, fondues du minerai, avec le Minage.'),
};

/*
 * Enchanting (Phase 6): an Enchanting recipe has no product: it puts its enchantment (World.crafting.enchants, a plain one) on a piece the hero wears, the slot chosen
 * when it is queued (the entry's `slot`; `replace` when the player agreed to take off what was there). Each cast checks again, when it ends, that the reagents and the
 * Runed Rod are there, that the piece is still worn and is of the right slot and class, and that nothing is lost without the agreement. The 34 recipes of the enchantments the
 * stat sheet cannot play (procs, health and mana equip spells…) are not in the game at all: not learnable, not listed, not sold, their recipe items ordinary loot.
 * Disenchanting is the same queue's other entry (the client's Disenchant spell, 3 s): a bag item named by the entry is cast away, the world's disenchant table rolled on
 * `rng.craft`, the materials put in the bags, the skill raised by its colour (orange to 20, yellow to 40, green to 60, gray after). Never automatic.
 */

/* ---------- the world's recipes, indexed ---------- */

interface Index {
  byId: Map<string, RecipeDef>;
  /** A recipe item (« Plans: … ») → the recipe it teaches. */
  byItem: Map<string, RecipeDef>;
  byCraft: Map<CraftId, RecipeDef[]>;
  defs: Map<CraftId, CraftDef>;
}

const INDEX = new WeakMap<Content, Index>();

function index(content: Content): Index {
  let ix = INDEX.get(content);
  if (!ix) {
    const byId = new Map<string, RecipeDef>();
    const byItem = new Map<string, RecipeDef>();
    const byCraft = new Map<CraftId, RecipeDef[]>(CRAFTS.map((c) => [c, []]));
    for (const r of content.crafting.recipes) {
      if (!recipeUsable(content, r)) continue;
      byId.set(r.id, r);
      if (r.source.kind === 'item' && !byItem.has(r.source.item)) byItem.set(r.source.item, r);
      byCraft.get(r.craft)!.push(r);
    }
    // Disenchanting: an Enchanting cast of the sim's own (known with the craft, never listed among its recipes).
    byId.set(DISENCHANT_ID, { id: DISENCHANT_ID, spell: DISENCHANT_SPELL, name: tr('Disenchant'), craft: 'enchanting', reagents: [], castMs: D.castMs, skill: D.skill, yellow: D.yellow, green: D.green, gray: D.gray, source: { kind: 'start' } });
    for (const list of byCraft.values()) list.sort((a, b) => a.skill - b.skill || a.yellow - b.yellow || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    ix = { byId, byItem, byCraft, defs: new Map(content.crafting.professions.map((d) => [d.id, d])) };
    INDEX.set(content, ix);
  }
  return ix;
}

/** A recipe of the world by id (undefined: none). */
export const recipeById = (content: Content, id: string): RecipeDef | undefined => index(content).byId.get(id);

/** The recipe a recipe item teaches (« Plans: Dark Iron Helm »), if it is one. */
export const recipeOfItem = (content: Content, itemId: string | undefined): RecipeDef | undefined => (itemId ? index(content).byItem.get(itemId) : undefined);

/** A craft's recipes, easiest first (every source). */
export const recipesOf = (content: Content, craft: CraftId): readonly RecipeDef[] => index(content).byCraft.get(craft) ?? [];

/** A craft's def in the world. */
export const craftDef = (content: Content, craft: CraftId): CraftDef => index(content).defs.get(craft)!;

/** A craft's French name. */
export const craftName = (craft: CraftId): string => CRAFT_NAME[craft];

/* ---------- the hero's crafts ---------- */

/** The craft can be learned and its recipes used (CONFIG.crafting.enabled). */
export const craftEnabled = (craft: CraftId): boolean => C.enabled.includes(craft);

/** The hero's skill, cap and specialization in a craft; null when they don't have it. Smelting is the Mining skill. */
export function craftState(g: Game, craft: CraftId): { skill: number; max: number; spec: number | null } | null {
  const p = g.player;
  if (craft === 'smelting') {
    const m = p.professions.mining;
    return m ? { skill: m.skill, max: m.max, spec: null } : null;
  }
  return p.crafts[craft] ?? null;
}

/** The hero has the craft and it is enabled. */
export const craftActive = (g: Game, craft: CraftId): boolean => craftEnabled(craft) && !!craftState(g, craft);

/** The crafts the hero practices, in the world's order. */
export const craftsOf = (g: Game): CraftId[] => CRAFTS.filter((c) => craftActive(g, c));

/** The enabled crafts a hero can learn at the trainer (every enabled one but Smelting, which comes with Mining). */
export const learnableCrafts = (g: Game): CraftSkillId[] => g.content.crafting.professions.filter((d) => !d.with && craftEnabled(d.id)).map((d) => d.id as CraftSkillId);

/* ---------- learning a craft ---------- */

/** The rank (0..3) the next lesson of a craft is (0 to learn it), or null at Artisan (Smelting has none). */
export function craftNextRank(g: Game, craft: CraftSkillId): number | null {
  const mine = g.player.crafts[craft];
  if (!mine) return 0;
  const k = rankIndex(mine.max) + 1;
  return k < P.ranks.length ? k : null;
}

/** Why the hero can't learn (or rank up) a craft now (null: they can). */
export function craftLearnBlock(g: Game, craft: CraftSkillId): string | null {
  if (!craftEnabled(craft)) return tr('Ce métier n’est pas encore enseigné.');
  return townBlock(g) ?? craftLearnNeed(g, craft);
}

/** What the next lesson of a craft still asks, the Town aside (null: nothing): the slot, the rank, the skill, the level, the gold. */
export function craftLearnNeed(g: Game, craft: CraftSkillId): string | null {
  const p = g.player;
  const have = p.crafts[craft];
  if (!have && professionSlots(p) >= P.max) return tr('Tu connais déjà deux métiers.');
  const k = craftNextRank(g, craft);
  if (k === null) return tr('Tu es déjà Artisan.');
  const rank = craftDef(g.content, craft).ranks[k];
  if ((have?.skill ?? 0) < rank.reqSkill) return tr`Il te faut ${rank.reqSkill} en ${craftName(craft)} pour le rang suivant.`;
  if (p.level < rank.level) return tr`Dès le niveau ${rank.level}.`;
  if (p.gold < rank.cost) return tr`Il te faut ${money(rank.cost)}.`;
  return null;
}

/** « Apprendre » / « Rang suivant » at the trainer (the `learnCraft` command): the rank's flat price, the skill kept. */
export function learnCraft(g: Game, craft: CraftSkillId): boolean {
  const why = craftLearnBlock(g, craft);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const k = craftNextRank(g, craft)!;
  p.gold -= craftDef(g.content, craft).ranks[k].cost;
  const have = p.crafts[craft];
  if (have) have.max = P.ranks[k].max;
  else p.crafts[craft] = { skill: 1, max: P.ranks[k].max, spec: null };
  g.say(k === 0 ? tr`Tu apprends ${craftName(craft)} (${rankName(g.content, k)}).` : tr`Te voilà ${rankName(g.content, k)} en ${craftName(craft)}.`, 'gold');
  g.touch('save', 'hud', 'inventory', 'shop');
  return true;
}

/** The data of a craft the hero loses: its recipes, their cooldowns, its queue entries, a cast under way. */
export function forgetCraftData(g: Game, craft: CraftId): void {
  const p = g.player;
  const own = (id: string): boolean => recipeById(g.content, id)?.craft === craft;
  p.recipes = p.recipes.filter((id) => !own(id));
  for (const id of Object.keys(p.craftCds)) if (own(id)) delete p.craftCds[id];
  p.craftQueue = p.craftQueue.filter((e) => !own(e.recipe));
  if (g.craftCast && own(g.craftCast.recipe)) g.craftCast = null;
}

/** « Oublier » (the `unlearnCraft` command): free, and the skill, the specialization and the recipes are lost. */
export function unlearnCraft(g: Game, craft: CraftSkillId): boolean {
  const why = townBlock(g);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  if (!g.player.crafts[craft]) return false;
  delete g.player.crafts[craft];
  forgetCraftData(g, craft);
  g.say(tr`Tu oublies ${craftName(craft)}.`, 'gold');
  g.touch('save', 'hud', 'shop');
  return true;
}

/* ---------- specializations ---------- */

/** A specialization's name (the world's: « Weaponsmith »). */
export const specName = (content: Content, craft: CraftId, spell: number): string => craftDef(content, craft).specs.find((s) => s.spell === spell)?.name ?? tr`spécialisation ${spell}`;

/** The specialization satisfies a recipe's: it is none, the hero's own, or the one a master specialization comes after (a Master Swordsmith knows the Weaponsmith's recipes). */
export function specOk(g: Game, r: RecipeDef): boolean {
  if (!r.spec) return true;
  const have = craftState(g, r.craft)?.spec ?? null;
  return have === r.spec || (have !== null && C.specs[have]?.needs === r.spec);
}

/** Why a recipe's specialization can't be had (the hero chose another), null when it can still be, or is. A craft with no choice made leaves it open. */
export function specWhy(g: Game, r: RecipeDef): string | null {
  if (!r.spec) return null;
  const st = craftState(g, r.craft);
  if (!st || st.spec === null || specOk(g, r)) return null;
  return tr`Il te faut ${specName(g.content, r.craft, r.spec)}.`;
}

/** Why a specialization can't be chosen now (null: it can): the craft held, the Town, one choice, the skill and the level it asks, the price. */
export function specBlock(g: Game, craft: CraftSkillId, spell: number): string | null {
  const def = craftDef(g.content, craft);
  const rule = C.specs[spell];
  if (!def.specs.some((s) => s.spell === spell) || !rule) return tr('Cette spécialisation n’existe pas.');
  const st = g.player.crafts[craft];
  if (!st || !craftEnabled(craft)) return tr`Il te faut ${craftName(craft)}.`;
  const town = townBlock(g);
  if (town) return town;
  if (st.spec === spell) return tr('Tu es déjà spécialisé ainsi.');
  if (st.spec !== null && !(rule.needs !== undefined && st.spec === rule.needs)) return tr('Tu as déjà choisi une spécialisation.');
  if (rule.needs !== undefined && st.spec !== rule.needs) return tr`Il te faut d’abord ${specName(g.content, craft, rule.needs)}.`;
  if (st.skill < rule.skill) return tr`Il te faut ${rule.skill} en ${craftName(craft)}.`;
  if (g.player.level < rule.level) return tr`Dès le niveau ${rule.level}.`;
  if (g.player.gold < rule.cost) return tr`Il te faut ${money(rule.cost)}.`;
  return null;
}

/** « Choisir » a specialization (the `craftSpec` command): one a craft, a master one only after Weaponsmith. */
export function chooseSpec(g: Game, craft: CraftSkillId, spell: number): boolean {
  const why = specBlock(g, craft, spell);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  g.player.gold -= C.specs[spell].cost;
  g.player.crafts[craft]!.spec = spell;
  g.say(tr`Te voilà ${specName(g.content, craft, spell)}.`, 'gold');
  g.touch('save', 'hud', 'shop');
  return true;
}

/* ---------- recipes: known, learned ---------- */

/** The hero knows the recipe: its craft is theirs and it is the craft's start or learned. */
export function knows(g: Game, r: RecipeDef): boolean {
  if (!craftActive(g, r.craft)) return false;
  return r.source.kind === 'start' || g.player.recipes.includes(r.id);
}

/** The recipes the hero knows in a craft, easiest first. */
export const knownRecipes = (g: Game, craft: CraftId): RecipeDef[] => (craftActive(g, craft) ? recipesOf(g.content, craft).filter((r) => knows(g, r)) : []);

/** Why a recipe can be learned from nobody now (null: it can): its craft held, the skill, the spec, learned already. `needSkill`: the skill it is learned at. */
function learnWhy(g: Game, r: RecipeDef, needSkill: number): string | null {
  if (!craftEnabled(r.craft)) return tr('Ce métier n’est pas encore enseigné.');
  const st = craftState(g, r.craft);
  if (!st) return tr`Il te faut ${craftName(r.craft)}.`;
  if (knows(g, r)) return tr('Tu connais déjà cette recette.');
  if (r.spec && !specOk(g, r)) return tr`Il te faut ${specName(g.content, r.craft, r.spec)}.`;
  if (st.skill < needSkill) return tr`Il te faut ${needSkill} en ${craftName(r.craft)}.`;
  return null;
}

/** Why the recipe a recipe item teaches can't be learned by the hero now (null: they can): the craft, the skill, the specialization. The item's own level is learnRecipeBlock's. */
export const recipeItemBlock = (g: Game, r: RecipeDef): string | null => learnWhy(g, r, r.skill);

/** What the trainer asks for a recipe: a trainer's row has its price and level; a master teaches free (the stand-in for a scripted teacher). */
export function trainTerms(r: RecipeDef): { cost: number; level: number; skill: number } | null {
  if (r.source.kind === 'trainer') return { cost: r.source.cost, level: r.source.level, skill: r.source.reqSkill };
  if (r.source.kind === 'master') return { cost: 0, level: 0, skill: r.source.reqSkill };
  return null;
}

/** The recipes the Town's trainer teaches in a craft (trainer rows and masters), not known yet, easiest first. */
export const trainable = (g: Game, craft: CraftId): RecipeDef[] => (craftActive(g, craft) ? recipesOf(g.content, craft).filter((r) => trainTerms(r) && !knows(g, r)) : []);

/** Why a recipe can't be learned from the trainer now (null: it can). */
export function trainRecipeBlock(g: Game, id: string): string | null {
  const r = recipeById(g.content, id);
  const t = r && trainTerms(r);
  if (!r || !t) return tr('Le maître ne l’enseigne pas.');
  const town = townBlock(g);
  if (town) return town;
  const why = learnWhy(g, r, t.skill);
  if (why) return why;
  if (g.player.level < t.level) return tr`Dès le niveau ${t.level}.`;
  if (g.player.gold < t.cost) return tr`Il te faut ${money(t.cost)}.`;
  return null;
}

/** « Apprendre » at the trainer (the `trainRecipe` command, at the Town): the recipe's price, once. */
export function trainRecipe(g: Game, id: string): boolean {
  const why = trainRecipeBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const r = recipeById(g.content, id)!;
  g.player.gold -= trainTerms(r)!.cost;
  g.player.recipes.push(r.id);
  g.say(tr`Tu apprends ${r.name} (${craftName(r.craft)}).`, 'gold');
  g.touch('save', 'hud', 'inventory', 'shop');
  return true;
}

/** Why a recipe item of the bags can't be learned now (null: it can): it is one, its craft and skill and spec are the hero's, the level it asks, not known. */
export function learnRecipeBlock(g: Game, index: number): string | null {
  const it = g.player.bag[index];
  if (!it) return tr('Il n’y a rien là.');
  const r = recipeOfItem(g.content, it.id);
  if (!r) return tr('Cet objet n’enseigne rien.');
  const why = learnWhy(g, r, r.skill);
  if (why) return why;
  const need = g.content.items[it.id!]?.req ?? 0;
  if (g.player.level < need) return tr`Dès le niveau ${need}.`;
  return null;
}

/** « Apprendre » on a recipe item in the bags (the `learnRecipe` command, anywhere): the item is consumed, the recipe known for good. */
export function learnRecipe(g: Game, index: number): boolean {
  const why = learnRecipeBlock(g, index);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const it = p.bag[index];
  const r = recipeOfItem(g.content, it.id)!;
  removeOne(p.bag, index);
  p.recipes.push(r.id);
  g.say(msg`Tu apprends ${r.name} (${craftName(r.craft)}) : ${it} est consommé.`, 'gold');
  g.touch('save', 'inventory', 'hud', 'shop');
  return true;
}

/** One of a stack out of the bag (the stack goes with its last). */
function removeOne(bag: Item[], i: number): void {
  const s = bag[i];
  if (countOf(s) > 1) s.count = countOf(s) - 1;
  else bag.splice(i, 1);
}

/* ---------- colours, counts ---------- */

export type Shade = 'orange' | 'yellow' | 'green' | 'gray';

/** The colour of a recipe at a skill: orange below its yellow, then yellow, green, gray from its gray. */
export const shadeAt = (skill: number, r: RecipeDef): Shade => (skill >= r.gray ? 'gray' : skill >= r.green ? 'green' : skill >= r.yellow ? 'yellow' : 'orange');

/** The chance, in thousandths, that a cast of this colour gives a skill point (CMaNGOS SkillGainChance). */
export const skillUpChance = (shade: Shade): number => (shade === 'gray' ? 0 : C.skillUp[shade] * 10);

/** The recipe's colour for the hero (gray when they lack the craft). */
export const shadeOf = (g: Game, r: RecipeDef): Shade => shadeAt(craftState(g, r.craft)?.skill ?? 0, r);

/** The tools a recipe wants carried. */
const toolsOf = (r: RecipeDef): readonly string[] => r.tools ?? [];

/** How many times the bags can make a recipe: the reagents' stacks over their counts, 0 without the tools. */
export function canMake(g: Game, r: RecipeDef): number {
  if (!r.product && !r.enchant) return 0;
  if (toolsOf(r).some((t) => itemCount(g.player, t) < 1)) return 0;
  return Math.min(Infinity, ...r.reagents.map((x) => Math.floor(itemCount(g.player, x.item) / x.count)));
}

const itemName = (g: Game, id: string): string => g.content.items[id]?.name ?? id;

/** What is missing for one cast, « 2 × Fiery Core, Blacksmith Hammer », or ''. */
export function missingText(g: Game, r: RecipeDef): string {
  const lack = r.reagents.filter((x) => itemCount(g.player, x.item) < x.count).map((x) => `${x.count - itemCount(g.player, x.item)} × ${itemName(g, x.item)}`);
  const tools = toolsOf(r).filter((t) => itemCount(g.player, t) < 1).map((t) => itemName(g, t));
  return [...lack, ...tools].join(', ');
}

/** The product's copies a cast gives at most. */
const mostMade = (r: RecipeDef): number => r.product?.max ?? r.product?.count ?? 0;

/** Room for the product once the reagents are spent: a free cell, or space in a stack of it. */
function roomAfter(g: Game, r: RecipeDef): boolean {
  const p = g.player;
  const stacks = p.bag.map((it) => ({ id: it.id, n: countOf(it) }));
  for (const x of r.reagents) {
    let left = x.count;
    for (let i = 0; i < stacks.length && left > 0; ) {
      if (stacks[i].id !== x.item) {
        i++;
        continue;
      }
      const take = Math.min(left, stacks[i].n);
      left -= take;
      stacks[i].n -= take;
      if (stacks[i].n <= 0) stacks.splice(i, 1);
      else i++;
    }
  }
  const id = r.product!.item;
  const size = Math.max(1, g.content.items[id]?.stack ?? 1);
  const space = stacks.reduce((s, x) => s + (x.id === id ? Math.max(0, size - x.n) : 0), 0);
  const free = Math.max(0, bagRoom(g) - stacks.length);
  return space + free * size >= mostMade(r);
}

/** Why a recipe can't be put in the queue (null: it can): known, its craft enabled, something to make (a product, or an enchantment). */
export function queueBlock(g: Game, id: string): string | null {
  const r = recipeById(g.content, id);
  if (!r) return tr('Cette recette n’existe pas.');
  if (!craftEnabled(r.craft)) return tr('Ce métier n’est pas encore enseigné.');
  if (!craftState(g, r.craft)) return tr`Il te faut ${craftName(r.craft)}.`;
  if (!knows(g, r)) return tr('Tu ne connais pas cette recette.');
  if (!r.product && !r.enchant && r.id !== DISENCHANT_ID) return tr('Cette recette ne fabrique pas encore d’objet.');
  return null;
}

/** Why one cast of a recipe can't begin now (null: it can): the cooldown, the tools carried, the reagents, room in the bags; for the queue's `entry`, its target (the piece to enchant, the item to disenchant). */
export function castBlock(g: Game, id: string, entry?: CraftEntry): string | null {
  const r = recipeById(g.content, id);
  if (!r) return tr('Cette recette n’existe pas.');
  if (r.id === DISENCHANT_ID) return entry ? disenchantEntryBlock(g, entry) : null;
  if (!r.product && !r.enchant) return tr('Cette recette ne fabrique pas encore d’objet.');
  const cd = g.player.craftCds[id] ?? 0;
  if (cd > 0) return tr`Elle se recharge encore ${cdText(cd)}.`;
  const lack = missingText(g, r);
  if (lack) return tr`Il te manque : ${lack}.`;
  if (r.enchant) return entry ? enchantBlock(g, r, entry.slot ?? null, !!entry.replace) : null;
  if (r.product && atUniqueLimit(g, r.product.item, r.product.count)) return UNIQUE_WHY;
  if (!roomAfter(g, r)) return tr('Ton sac est plein.');
  return null;
}

/* ---------- enchanting ---------- */

/** The enchantment an Enchanting recipe puts on a piece (undefined for any other recipe). */
export const enchantOfRecipe = (content: Content, r: RecipeDef): EnchantDef | undefined => plainEnchant(content, r.enchant);

/** The worn pieces an Enchanting recipe can go on, in the doll's order. */
export function recipeTargets(g: Game, r: RecipeDef): Array<{ slot: SlotKey; item: Item }> {
  const aim = enchantOfRecipe(g.content, r) && recipeAim(r);
  if (!aim) return [];
  return aimTargets(aim, g.player.equipment, SLOTS).map((slot) => ({ slot, item: g.player.equipment[slot]! }));
}

/** Why an enchantment can't go on the piece worn in that slot (null: it can): a piece worn there, of the right slot and class, and nothing replaced without the player's word (`replace`). */
export function enchantBlock(g: Game, r: RecipeDef, slot: SlotKey | null, replace: boolean): string | null {
  const def = enchantOfRecipe(g.content, r);
  if (!def) return tr('Cet enchantement n’existe pas dans ce jeu.');
  const aim = recipeAim(r);
  if (!aim) return tr('Cet enchantement n’existe pas dans ce jeu.');
  if (!slot) return recipeTargets(g, r).length ? tr('Choisis une pièce.') : noTargetWhy(g, r);
  const it = g.player.equipment[slot];
  if (!it) return tr('Rien n’est porté à cet emplacement.');
  if (!aimFits(aim, slot, it)) return tr`${r.name} ne va pas sur cette pièce.`;
  const old = enchantOf(g.content, it);
  if (old?.id === def.id) return tr('Cette pièce porte déjà cet enchantement.');
  if (old && !replace) return tr`Elle porte déjà ${old.name} : confirme pour le remplacer.`;
  return null;
}

/** Why no worn piece takes a recipe's enchantment (« Tu ne portes pas d’arme de mêlée »): what it goes on, said plainly. */
export function noTargetWhy(g: Game, r: RecipeDef): string {
  const aim = recipeAim(r);
  if (!aim) return tr('Cet enchantement n’existe pas dans ce jeu.');
  const eq = g.player.equipment;
  if (aim.slot === 'weapon') {
    const melee = (['weapon', 'offhand'] as const).some((k) => eq[k] && aimFits({ slot: 'weapon' }, k, eq[k]!));
    if (!melee) return tr('Tu ne portes pas d’arme de mêlée.');
    return aim.weapon === 'two' ? tr('Il lui faut une arme à deux mains équipée.') : tr('Aucune arme équipée ne convient.');
  }
  const where: Partial<Record<SlotKey, string>> = { wrist: tr('des bracelets équipés'), back: tr('une cape équipée'), chest: tr('un plastron équipé'), feet: tr('des bottes équipées'), hands: tr('des gants équipés'), shoulders: tr('des épaulières équipées'), offhand: tr('un bouclier équipé') };
  return tr`Il lui faut ${where[aim.slot] ?? tr('une pièce équipée')}.`;
}

/** « Enchanter » (the `craft` command with a slot): one cast of an Enchanting recipe on the piece worn in `slot`, queued (`replace`: the player agreed to take off what it bears). */
function enchantAdd(g: Game, r: RecipeDef, slot: SlotKey | undefined, replace: boolean): boolean {
  const why = enchantBlock(g, r, slot ?? null, replace);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  if (p.craftQueue.some((e) => e.recipe === r.id && e.slot === slot)) {
    g.say(tr('Cet enchantement est déjà dans la file pour cette pièce.'), 'red');
    return false;
  }
  if (p.craftQueue.length >= C.queue.entries) {
    g.say(tr`La file de fabrication est pleine (${C.queue.entries} recettes).`, 'red');
    return false;
  }
  p.craftQueue.push({ recipe: r.id, n: 1, slot, ...(replace ? { replace: true } : {}) });
  g.touch('save', 'shop', 'inventory');
  return true;
}

/* ---------- disenchanting ---------- */

/** What an item yields when disenchanted: its table and the skill it asks (World.disenchant), undefined when it can't be. */
export const disenchantOf = (content: Content, it: Pick<Item, 'id'> | undefined): { table: string; skill: number } | undefined => (it?.id ? content.disenchant[it.id] : undefined);

/** The bag item an entry names: the first of that template and name. */
function entryItem(g: Game, e: CraftEntry): Item | undefined {
  return g.player.bag.find((x) => x.id === e.item && (e.name === undefined || x.name === e.name));
}

/** Why a bag item can't be disenchanted (null: it can): Enchanting known, an item with a table, the skill it asks. */
export function disenchantItemBlock(g: Game, it: Item): string | null {
  const st = craftState(g, 'enchanting');
  if (!craftEnabled('enchanting') || !st) return tr`Il te faut ${craftName('enchanting')}.`;
  const d = disenchantOf(g.content, it);
  if (!d) return tr('Cet objet ne se désenchante pas.');
  if (st.skill < d.skill) return tr`Il te faut ${d.skill} en ${craftName('enchanting')}.`;
  return null;
}

/** What to think twice about before disenchanting a bag item: better than what is worn, part of a set. Empty: nothing in the way. */
export function disenchantWarnings(g: Game, it: Item): string[] {
  const out: string[] = [];
  if (isUp(g, it)) out.push(tr('Meilleur que ce que tu portes'));
  if (it.set) out.push(tr('Pièce d’un set'));
  return out;
}

/** The bag items that can be disenchanted, with the skill each asks and what to think about: the Désenchanter view's rows. */
export function disenchantRows(g: Game): Array<{ index: number; item: Item; skill: number; warnings: string[]; block: string | null }> {
  const out: Array<{ index: number; item: Item; skill: number; warnings: string[]; block: string | null }> = [];
  g.player.bag.forEach((item, index) => {
    const d = disenchantOf(g.content, item);
    if (!d || item.kind === 'bag') return;
    out.push({ index, item, skill: d.skill, warnings: disenchantWarnings(g, item), block: disenchantItemBlock(g, item) });
  });
  return out;
}

/** Why a queue entry of Disenchanting can't be cast now (null: it can): the item is still in the bags, the skill. */
function disenchantEntryBlock(g: Game, e: CraftEntry): string | null {
  const it = entryItem(g, e);
  if (!it) return tr('L’objet n’est plus dans ton sac.');
  return disenchantItemBlock(g, it);
}

/** « Désenchanter » (the `disenchant` command, anywhere): the bag item is queued; the cast is at the Town. An item already queued as many times as the bags hold it is refused. */
export function disenchantAdd(g: Game, index: number): boolean {
  const it = g.player.bag[index];
  const why = !it ? tr('Il n’y a rien là.') : (queueBlock(g, DISENCHANT_ID) ?? disenchantItemBlock(g, it));
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const same = (e: CraftEntry): boolean => e.recipe === DISENCHANT_ID && e.item === it.id && e.name === it.name;
  const held = p.bag.filter((x) => x.id === it.id && x.name === it.name).length;
  const queued = p.craftQueue.filter(same).reduce((n, e) => n + e.n, 0);
  if (queued >= held) {
    g.say(tr('Tu as déjà mis tous ces objets dans la file.'), 'red');
    return false;
  }
  const last = p.craftQueue[p.craftQueue.length - 1];
  if (last && same(last)) last.n++;
  else if (p.craftQueue.length >= C.queue.entries) {
    g.say(tr`La file de fabrication est pleine (${C.queue.entries} recettes).`, 'red');
    return false;
  } else p.craftQueue.push({ recipe: DISENCHANT_ID, n: 1, item: it.id, name: it.name });
  g.touch('save', 'shop', 'inventory');
  return true;
}

/** A cooldown in words: « 3 j 4 h », « 2 h 10 min », « 40 s ». */
export function cdText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s >= 86400) return tr`${Math.floor(s / 86400)} j ${Math.floor((s % 86400) / 3600)} h`;
  if (s >= 3600) return tr`${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  if (s >= 60) return tr`${Math.floor(s / 60)} min`;
  return `${s} s`;
}

/* ---------- the queue ---------- */

/** « Créer » (the `craft` command, anywhere): `n` copies at the end of the queue (the last entry of that recipe grows instead), up to CONFIG.crafting.queue. */
export function craftAdd(g: Game, id: string, n: number, slot?: SlotKey, replace = false): boolean {
  const why = queueBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const Q = C.queue;
  const p = g.player;
  const r = recipeById(g.content, id)!;
  // An enchantment is cast once, on a piece; Disenchanting is queued by its item (disenchantAdd).
  if (r.id === DISENCHANT_ID) return false;
  if (r.enchant) return enchantAdd(g, r, slot, replace);
  const copies = Math.max(1, Math.min(Q.copies, Math.floor(Number.isFinite(n) ? n : 1)));
  // A recipe with a cooldown is cast once a time.
  const add = r.cooldownMs ? 1 : copies;
  const last = p.craftQueue[p.craftQueue.length - 1];
  if (last?.recipe === id) last.n = Math.min(Q.copies, last.n + add);
  else if (p.craftQueue.length >= Q.entries) {
    g.say(tr`La file de fabrication est pleine (${Q.entries} recettes).`, 'red');
    return false;
  } else p.craftQueue.push({ recipe: id, n: add });
  g.touch('save', 'shop', 'inventory');
  return true;
}

/** « Annuler » (the `craftCancel` command): an entry of the queue, or all of it (`null`); a cast under way for it is dropped (nothing was spent). */
export function craftCancel(g: Game, at: number | null): boolean {
  const p = g.player;
  if (!p.craftQueue.length) return false;
  if (at === null) p.craftQueue = [];
  else if (Number.isInteger(at) && at >= 0 && at < p.craftQueue.length) p.craftQueue.splice(at, 1);
  else return false;
  if (g.craftCast && !p.craftQueue.some((e) => e.recipe === g.craftCast!.recipe)) g.craftCast = null;
  g.touch('save', 'shop', 'inventory');
  return true;
}

/** The copies waiting in the queue, and the game ms they take to cast (the cast times alone). */
export function queueTotals(g: Game): { copies: number; ms: number } {
  let copies = 0;
  let ms = 0;
  for (const e of g.player.craftQueue) {
    const r = recipeById(g.content, e.recipe);
    copies += e.n;
    ms += e.n * (r?.castMs ?? 0);
  }
  return { copies, ms };
}

/** The cast under way: its recipe and how far along (0..1), or null. */
export function craftProgress(g: Game): { recipe: RecipeDef; frac: number } | null {
  const c = g.craftCast;
  const r = c && recipeById(g.content, c.recipe);
  return c && r ? { recipe: r, frac: r.castMs > 0 ? Math.min(1, c.t / r.castMs) : 1 } : null;
}

/** The queue has a cast that can begin (the first entry is not blocked): the Town window opens for it (zone.ts openShop). */
export function craftReady(g: Game): boolean {
  const e = g.player.craftQueue[0];
  return !!e && g.mode === 'zone' && !queueBlock(g, e.recipe) && !castBlock(g, e.recipe, e);
}

/** The recipes' cooldowns run down on game time, wherever the hero is (Game.step). */
export function stepCraftCds(p: Player, dt: number): void {
  for (const id in p.craftCds) {
    p.craftCds[id] -= dt;
    if (p.craftCds[id] <= 0) delete p.craftCds[id];
  }
}

/** Takes the entry of a recipe out of the queue (the first one): what blocked it is said first. */
function dropEntry(g: Game, id: string): void {
  const k = g.player.craftQueue.findIndex((e) => e.recipe === id);
  if (k >= 0) g.player.craftQueue.splice(k, 1);
}

/** One draw for a skill point at the cast's colour: Mining's for Smelting. True when it rose. */
function skillUp(g: Game, r: RecipeDef): boolean {
  const st = craftState(g, r.craft);
  if (!st || st.skill >= st.max) return false;
  const chance = skillUpChance(shadeAt(st.skill, r));
  if (chance <= 0 || g.rng.craft.int(1000) >= chance) return false;
  const mine = r.craft === 'smelting' ? g.player.professions.mining! : g.player.crafts[r.craft as CraftSkillId]!;
  mine.skill++;
  g.say(tr`Ta compétence en ${r.craft === 'smelting' ? tr('Minage') : craftName(r.craft)} augmente (${mine.skill}).`, 'dim');
  checkAch(g, 'profession');
  g.touch('hud', 'save');
  return true;
}

/** The queue's entry a cast belongs to: the first of that recipe (the one the cast began for). */
function entryOf(g: Game, id: string): CraftEntry | undefined {
  const q = g.player.craftQueue;
  return q[0]?.recipe === id ? q[0] : q.find((x) => x.recipe === id);
}

/** The cast ends: the reagents go, the product comes (into the bags, the loot history « Fabrication »), the skill maybe rises, the cooldown starts. */
function finishCast(g: Game): void {
  const cast = g.craftCast!;
  g.craftCast = null;
  const r = recipeById(g.content, cast.recipe)!;
  const e = entryOf(g, r.id);
  const why = castBlock(g, r.id, e);
  if (why) {
    g.say(tr`${r.name} : ${why}`, 'red');
    dropEntry(g, r.id);
    g.touch('shop', 'save');
    return;
  }
  const p = g.player;
  if (r.id === DISENCHANT_ID) disenchantNow(g, e!);
  else if (r.enchant) {
    for (const x of r.reagents) removeItems(p, x.item, x.count);
    const def = enchantOfRecipe(g.content, r)!;
    const it = putEnchant(g, e!.slot!, def);
    g.say(msg`Tu enchantes ${it} : ${enchantText(def).join(', ')} (${r.name}).`, 'gold', 'loot');
  } else {
    for (const x of r.reagents) removeItems(p, x.item, x.count);
    const prod = r.product!;
    const n = prod.max && prod.max > prod.count ? prod.count + g.rng.craft.int(prod.max - prod.count + 1) : prod.count;
    const it = instantiate(g.content, prod.item)!;
    if (n > 1) it.count = n;
    g.say(msg`Tu fabriques ${it}${times(it)} (${r.name}).`, 'gold', 'loot');
    addBag(g, it);
    addLoot(g, it, ME, tr('Fabrication'));
  }
  skillUp(g, r);
  if (r.cooldownMs) p.craftCds[r.id] = r.cooldownMs;
  const done = entryOf(g, r.id);
  if (done && --done.n <= 0) p.craftQueue.splice(p.craftQueue.indexOf(done), 1);
  g.touch('inventory', 'shop', 'save', 'hud');
}

/** The disenchant cast ends: the item is gone, the world's table is rolled on `rng.craft`, the materials go to the bags (« Désenchantement » in the loot history). */
function disenchantNow(g: Game, e: CraftEntry): void {
  const p = g.player;
  const it = entryItem(g, e)!;
  p.bag.splice(p.bag.indexOf(it), 1);
  g.say(msg`Tu désenchantes ${it}.`, 'gold', 'loot');
  const drops = rollLoot(g.rng.craft, g.content, disenchantOf(g.content, it)!.table, heroLooter(g));
  if (!drops.length) g.say(tr('Il n’en reste rien.'), 'dim');
  for (const d of drops) {
    const m = instantiate(g.content, d.id);
    if (!m) continue;
    if (d.count > 1) m.count = d.count;
    g.say(msg`Tu obtiens ${m}${times(m)}.`, 'gold', 'loot');
    addBag(g, m);
    addLoot(g, m, ME, tr('Désenchantement'));
  }
}

/**
 * One tick of the Town's crafting (zone.ts zoneStep, while the window is open): the first entry of the queue is begun when its cast can (else it is said
 * and dropped, the queue goes on), the cast runs on game time and ends at the recipe's own cast time. True while a cast is under way: the window's countdown waits.
 */
export function craftStep(g: Game, dt: number): boolean {
  const p = g.player;
  // A cast whose entry is gone (cancelled, forgotten, a window that was left by a dungeon) is dropped.
  if (g.craftCast && !p.craftQueue.some((e) => e.recipe === g.craftCast!.recipe)) g.craftCast = null;
  if (!g.craftCast) {
    while (p.craftQueue.length) {
      const e = p.craftQueue[0];
      const why = queueBlock(g, e.recipe) ?? castBlock(g, e.recipe, e);
      if (!why) {
        g.craftCast = { recipe: e.recipe, t: 0 };
        break;
      }
      const r = recipeById(g.content, e.recipe);
      g.say(tr`${r?.name ?? tr('Recette')} : ${why} Elle quitte la file.`, 'red');
      p.craftQueue.shift();
      g.touch('shop', 'save');
    }
    if (!g.craftCast) return false;
  }
  const r = recipeById(g.content, g.craftCast.recipe)!;
  g.craftCast.t += dt;
  if (g.craftCast.t >= r.castMs) finishCast(g);
  return true;
}

/* ---------- what the hero keeps from the nightly sale ---------- */

interface Kept {
  sig: string;
  /** The reagent or tool → how many stacks to keep. */
  stacks: Map<string, number>;
}

const KEPT = new WeakMap<Player, Kept>();

/**
 * The reagents and tools to keep, with the stacks to keep of each: those of the known recipes not gray (of the hero's own crafts, and Smelting's when they have one of
 * them), and those of the queue's. As many stacks as the hungriest of those recipes asks for one cast (at least one, at most `keep.stacks`): a bag of 13 cells can't hold
 * two stacks of every bar and stone, and a recipe of 40 Thorium Bars needs two. A hero with only Mining keeps nothing of Smelting's unless they queue it: their ore is
 * sold as before.
 */
function keptIds(g: Game): Map<string, number> {
  const p = g.player;
  const crafts = Object.keys(p.crafts) as CraftSkillId[];
  const sig = [crafts.map((c) => `${c}${p.crafts[c]!.skill}`).join(','), p.professions.mining?.skill ?? '', p.recipes.length, p.recipes[p.recipes.length - 1] ?? '', p.craftQueue.map((e) => e.recipe).join(','), p.orderWants.join(',')].join('|');
  const hit = KEPT.get(p);
  if (hit && hit.sig === sig) return hit.stacks;
  const need = new Map<string, number>();
  const take = (r: RecipeDef): void => {
    for (const x of r.reagents) need.set(x.item, Math.max(need.get(x.item) ?? 0, x.count));
    for (const t of toolsOf(r)) need.set(t, Math.max(need.get(t) ?? 0, 1));
  };
  const own = (craft: CraftId): boolean => craftEnabled(craft) && (craft === 'smelting' ? crafts.length > 0 && !!p.professions.mining : crafts.includes(craft as CraftSkillId));
  for (const craft of CRAFTS) {
    if (!own(craft)) continue;
    const st = craftState(g, craft)!;
    for (const r of knownRecipes(g, craft)) if ((r.product || r.enchant) && shadeAt(st.skill, r) !== 'gray') take(r);
  }
  for (const e of p.craftQueue) {
    const r = recipeById(g.content, e.recipe);
    if (r) take(r);
  }
  // The reagents (not the tools: the member carries their own) of the recipes the hero follows for the guild's orders.
  for (const id of p.orderWants) {
    const r = recipeById(g.content, id);
    if (r) for (const x of r.reagents) need.set(x.item, Math.max(need.get(x.item) ?? 0, x.count));
  }
  const stacks = new Map<string, number>();
  for (const [id, n] of need) stacks.set(id, Math.max(1, Math.min(C.keep.stacks, Math.ceil(n / Math.max(1, g.content.items[id]?.stack ?? 1)))));
  KEPT.set(p, { sig, stacks });
  return stacks;
}

/** A recipe item the hero can still use: its craft is theirs, not known, within `recipeAhead` of their skill, its specialization still possible; the first `keep.recipes` of them. */
function usefulRecipeItem(g: Game, it: Item): boolean {
  if (!usefulBase(g, it)) return false;
  return g.player.bag.filter((x) => usefulBase(g, x)).indexOf(it) < C.keep.recipes;
}

/** A recipe item whose recipe the hero's craft can still use. */
function usefulBase(g: Game, it: Item): boolean {
  const r = recipeOfItem(g.content, it.id);
  if (r && learnersOf(g, r, it.id).length > 0) return true;
  return !!r && craftActive(g, r.craft) && !knows(g, r) && !specWhy(g, r) && r.skill <= craftState(g, r.craft)!.skill + C.keep.recipeAhead;
}

/**
 * A material or a recipe kept from the innkeeper's nightly sale, a full bag's clearing and the loot rule (player.ts isJunk): the reagents and tools of the known
 * recipes a hero's crafts can still use (the first `keep.stacks` stacks of each), and the recipe items they can still learn (the first `keep.recipes`).
 * A hero with no craft and an empty queue keeps nothing.
 */
export function keptCraft(g: Game, it: Item): boolean {
  const p = g.player;
  if (!it.id || (!Object.keys(p.crafts).length && !p.craftQueue.length && !p.orderWants.length && !g.members.some((m) => m.crafts))) return false;
  // An item waiting in the queue to be disenchanted is not for sale (the night's sale comes before the casts): the first of that many of its name.
  const queued = p.craftQueue.filter((e) => e.recipe === DISENCHANT_ID && e.item === it.id && e.name === it.name).reduce((n, e) => n + e.n, 0);
  if (queued > 0) {
    const same = p.bag.filter((x) => x.id === it.id && x.name === it.name);
    if (same.indexOf(it) < queued) return true;
  }
  if (recipeOfItem(g.content, it.id)) return usefulRecipeItem(g, it);
  // A clam or a sack that opens into what a known recipe asks (a pearl) is kept to be opened: one stack of them.
  if (openOf(g.content, it.id)) {
    const ids = keptIds(g);
    if (!opensInto(g.content, it.id).some((i) => ids.has(i))) return false;
    const same = p.bag.filter((x) => x.id === it.id);
    return same.indexOf(it) < 1;
  }
  const keep = keptIds(g).get(it.id);
  if (!keep) return false;
  const same = p.bag.filter((x) => x.id === it.id);
  const at = same.indexOf(it);
  return at >= 0 ? at < keep : same.length < keep;
}

/* ---------- for the windows ---------- */

const USES = new WeakMap<Content, Map<string, CraftId[]>>();

/** The enabled crafts that ask an item as a reagent or a tool (« Sert en : Forge, Fonderie »), in the world's order. */
export function usesOf(content: Content, itemId: string | undefined): CraftId[] {
  if (!itemId) return [];
  let map = USES.get(content);
  if (!map) {
    map = new Map();
    for (const craft of CRAFTS) {
      if (!craftEnabled(craft)) continue;
      for (const r of recipesOf(content, craft)) {
        for (const id of [...r.reagents.map((x) => x.item), ...toolsOf(r)]) {
          const list = map.get(id) ?? [];
          if (!list.includes(craft)) list.push(craft);
          map.set(id, list);
        }
      }
    }
    USES.set(content, map);
  }
  return map.get(itemId) ?? [];
}

/** The groups the trade window lists a craft's recipes in. */
export const CATEGORIES = [tr('Armes'), tr('Armure'), tr('Sacs'), tr('Potions'), tr('Composants'), tr('Enchantements')] as const;
export type Category = (typeof CATEGORIES)[number];

const WEAPONS = new Set(['sword', 'axe', 'mace', 'dagger', 'fist', 'polearm', 'staff', 'bow', 'gun', 'crossbow', 'thrown', 'wand']);

/** A recipe's group, by what it makes: a weapon, a piece of armor (or a shield, a trinket…), a bag, a potion (an elixir, a flask, a healing potion), else a component (bars, stones, bolts). */
export function categoryOf(content: Content, r: RecipeDef): Category {
  if (r.enchant) return tr('Enchantements');
  const kind = r.product ? content.items[r.product.item]?.kind : undefined;
  if (!kind) return tr('Composants');
  if (WEAPONS.has(kind)) return tr('Armes');
  if (kind === 'bag') return tr('Sacs');
  if (kind === 'potion') return tr('Potions');
  return content.items[r.product!.item]?.slot ? tr('Armure') : tr('Composants');
}
