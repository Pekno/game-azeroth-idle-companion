import type {
  AuraKind, BuffDef, CraftDef, CraftId, CraftingData, EnchantDef, ExchangeDef, FactionGood, LootTable, MerchantGoods, ProfessionId, ProfessionRankDef, RecipeDef, RecipeSource, RecipeStack, TurnInDef,
} from '../../src/content/types.ts';
import type { ItemCombat, SlotKey, StatBonus } from '../../src/sim/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import { Cols } from './cols.ts';
import { mergeCombat, SpellBook } from './effects.ts';
import type { Value } from './sql.ts';
import { AURA_MAP } from './spells.ts';

/*
 * Crafting, the reputation goods and the repeatable turn-ins, read from the dump and the client's tables (data only: nothing in
 * src/sim reads any of it yet).
 *
 * A recipe is a craft spell (Effect 24 CREATE_ITEM or 53 ENCHANT_ITEM) of one of the six skill lines (the client's SkillLineAbility
 * says which spell belongs to which line). Its reagents, tools, cast time, cooldown and station are the spell's; its skill is the
 * dump's (the trainer's reqskillvalue, else the recipe item's RequiredSkillRank, else the client's MinSkillLineRank) because the
 * client's numbers are of a later build; the colour bands are the client's (TrivialSkillLineRankLow / High) moved by the same gap.
 * A recipe is learned from a trainer, at the start, or from a recipe item (class 9) found by a drop, a vendor, a quest or a
 * faction's emissary.
 *
 * The closure: a recipe is kept only when its recipe has a source and each of its reagents and tools has one: something the world
 * drops (non-quest rows of the kept loot tables), a vendor of the dump selling it without limit, a disenchant or an opened
 * container whose source the world has, or the product of another kept recipe (iterated to a fixed point). The others are listed with
 * their reason. Pure: everything it reads is passed in.
 */

/** Rank names of the dump's ReputationRank index (0 Hated … 7 Exalted), for the report. */
export const RANK_NAMES = ['Hated', 'Hostile', 'Unfriendly', 'Neutral', 'Friendly', 'Honored', 'Revered', 'Exalted'] as const;

export interface CraftConfig {
  skill: number;
  name: string;
  icon: string;
  /** The learn spells of npc_trainer (Apprentice to Artisan); none for Smelting. */
  learn: number[];
  /** Crafted with a gathering profession's skill (Smelting: Mining). */
  with?: ProfessionId;
}

/** The client's tables crafting reads. */
export interface CraftClient {
  /** SkillLineAbility.csv. */
  abilities: ClientTable;
  /** SpellItemEnchantment.csv. */
  enchantments: ClientTable;
  /** SpellCastTimes.csv. */
  castTimes: ClientTable;
  /** SpellFocusObject.csv (the stations' names). */
  focus: ClientTable;
  /** SpellDuration.csv. */
  durations: ClientTable;
}

export interface CraftInput {
  T: (name: string) => Cols;
  /** item_template, and its rows by entry. */
  it: Cols;
  itemRows: ReadonlyMap<number, Value[]>;
  itemName: (id: number) => string;
  config: Record<CraftId, CraftConfig>;
  client: CraftClient;
  /** The dump's ids of the factions the world keeps (« faction:<id> »). */
  factions: ReadonlySet<number>;
  /** The items some kept loot table drops (non-quest rows), and those it drops only as quest items. */
  dropped: ReadonlySet<number>;
  questDropped: ReadonlySet<number>;
  /** The items the zones' quests give, and the titles of the zones' quests (a quest teaching a craft spell counts when a zone lists it). */
  rewarded: ReadonlySet<number>;
  questNames: ReadonlySet<string>;
  /** The items the world has already, before crafting (disenchantable gear is among them). */
  have: ReadonlySet<number>;
  spellBook: SpellBook;
  /** The dump's class ids → the base's class ids, and the quest zones (ZoneOrSort) whose class quests are exchanges (the config's `exchangeZones`). */
  classes?: Readonly<Record<string, string>>;
  exchangeZones?: readonly number[];
}

export interface CraftReport {
  /** Per craft: candidates, kept, and the exclusions by reason. */
  crafts: Array<{ id: CraftId; candidates: number; kept: number; reasons: Array<[string, number]> }>;
  /** Every excluded recipe: « <craft> <spell> <name>: <reason> ». */
  excluded: string[];
  /** The unreachable reagents that keep recipes out, by the number of recipes each blocks. */
  blockers: Array<[string, number]>;
  /** Recipes kept by where they are learned. */
  sources: { start: number; trainer: number; master: number; quest: number; item: number };
  /** Recipes taught by a scripted teacher (dbscripts_on_gossip / on_quest_end / on_quest_start): « <craft> <spell> <name> <- npc <entry> <name>, quest <id>, skill <n> ». */
  masters: string[];
  itemVia: Record<string, number>;
  /** Recipes whose client yellow band starts below the dump's skill (how many, and by how much at most). */
  skillDiffers: { n: number; max: number };
  specs: Array<{ spell: number; name: string; craft: CraftId; recipes: number }>;
  /** Recipes with more than one product effect (only the first is the product). */
  multiProduct: number;
  /** Kept recipes by the cooldown they carry. */
  cooldowns: number;
  vendorReagents: number;
  vendorRecipes: number;
  goods: Array<{ faction: string; goods: number; recipes: number; byRank: Array<[string, number]> }>;
  goodsLeftOut: Array<[string, number]>;
  turnIns: Array<{ faction: string; n: number; byQuestDrop: number }>;
  turnInsLeftOut: Array<[string, number]>;
  /** The class quests that exchange items for a piece (tier 3): kept, the materials no source gives that were priced in gold, and what was left out. */
  exchanges: { kept: number; priced: string[]; leftOut: Array<[string, number]> };
  enchants: { total: number; plain: number; unsupported: number; reasons: Array<[string, number]> };
  buffs: { items: number; playable: number; unplayable: number; kinds: Array<[string, number]>; unmodeled: Array<[string, number]> };
  openables: Array<{ item: string; name: string; reagents: string[] }>;
  disenchantItems: number;
  /** Recipes in the closure that a loot or quest source alone makes reachable (the reagents the world drops). */
  closureRounds: number;
}

export interface CraftResult {
  crafting: CraftingData;
  factionGoods: Record<string, FactionGood[]>;
  merchant: Pick<MerchantGoods, 'reagents' | 'recipes'>;
  turnIns: TurnInDef[];
  exchanges: ExchangeDef[];
  /** Item entries the world needs for all of it. */
  items: Set<number>;
  /** item_loot_template entries (containers) and disenchant_loot_template entries to import as loot tables. */
  openEntries: Map<number, number>;
  disenchantEntries: Map<number, { entry: number; skill: number }>;
  /** Use spells of the buff consumables, to parse into the world's spells: [use spell, aura spell]. */
  buffSpells: Map<number, { use: number; aura: number }>;
  buffs: Record<string, BuffDef>;
  report: CraftReport;
}

const INV_SLOT: Record<number, SlotKey> = { 1: 'head', 3: 'shoulders', 5: 'chest', 20: 'chest', 6: 'waist', 7: 'legs', 8: 'feet', 9: 'wrist', 10: 'hands', 16: 'back', 14: 'offhand', 23: 'offhand' };
const STAT_OF_CODE: Record<number, string> = { 3: 'Agilité', 4: 'Force', 5: 'Intelligence', 6: 'Esprit', 7: 'Endurance' };
const RESIST_NAME: Record<number, string> = { 1: 'sacrée', 2: 'au Feu', 3: 'à la Nature', 4: 'au Givre', 5: 'à l’Ombre', 6: 'à l’Arcane' };
const MAGIC_OF_SCHOOL: Record<number, 'holy' | 'fire' | 'nature' | 'frost' | 'shadow' | 'arcane'> = { 1: 'holy', 2: 'fire', 3: 'nature', 4: 'frost', 5: 'shadow', 6: 'arcane' };
/** Weapon subclasses that are two-handed (axe, mace, sword, polearm, staff). */
const TWO_HANDED = [1, 5, 8, 6, 10];
const num = (s: string | undefined): number => Number(s ?? 0) || 0;
const bump = <K>(m: Map<K, number>, k: K, n = 1): void => void m.set(k, (m.get(k) ?? 0) + n);
const sorted = (m: Map<string, number>): Array<[string, number]> => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));

/** The items a loot table drops, following its references: [non-quest items, quest-only items]. */
export function lootedItems(tables: Readonly<Record<string, LootTable>>, roots: Iterable<string>): { plain: Set<number>; quest: Set<number> } {
  const plain = new Set<number>();
  const quest = new Set<number>();
  const seen = new Set<string>();
  const walk = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const t = tables[id];
    if (!t) return;
    for (const r of [...(t.rows ?? []), ...(t.groups ?? []).flat()]) {
      if (r.ref) walk(r.ref);
      else if (r.item) (r.quest ? quest : plain).add(Number(r.item.slice('item:'.length)));
    }
  };
  for (const id of roots) walk(id);
  for (const id of plain) quest.delete(id);
  return { plain, quest };
}

/** The items a raw dump loot template can give an entry (its references followed). */
function lootOf(t: Cols, byEntry: ReadonlyMap<number, Value[][]>, refs: ReadonlyMap<number, Value[][]>, rlt: Cols, entry: number, seen = new Set<number>()): Set<number> {
  const out = new Set<number>();
  for (const r of byEntry.get(entry) ?? []) {
    const ref = t.num(r, 'mincountOrRef');
    if (ref < 0) {
      const id = -ref;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const x of lootOf(rlt, refs, refs, rlt, id, seen)) out.add(x);
    } else if (t.num(r, 'item') > 0 && t.num(r, 'ChanceOrQuestChance') !== 0) out.add(t.num(r, 'item'));
  }
  return out;
}

const groupBy = (t: Cols, key: string): Map<number, Value[][]> => {
  const m = new Map<number, Value[][]>();
  for (const r of t.rows) {
    const k = t.num(r, key);
    const a = m.get(k);
    if (a) a.push(r);
    else m.set(k, [r]);
  }
  return m;
};

interface Cand {
  spell: number;
  craft: CraftId;
  name: string;
  products: RecipeStack[];
  enchantId?: number;
  reagents: RecipeStack[];
  tools: number[];
  focus?: string;
  castMs: number;
  cooldownMs: number;
  trainer?: { cost: number; level: number; reqSkill: number; ability: number };
  start: boolean;
  /** A scripted teacher (an NPC's gossip option, or a quest's script) that teaches it. */
  master?: { npc: number; npcName: string; quest?: number; skill: number };
  /** Quests whose reward teaches it. */
  quests: Array<{ entry: number; name: string; line: number; skill: number }>;
  /** Recipe items teaching it (class 9). */
  items: number[];
  client: { min: number; low: number; high: number };
  skill: number;
  spec?: number;
  why?: string;
}

/** Everything crafting: see the file's comment. */
export function planCrafting(input: CraftInput): CraftResult {
  const { T, it, itemRows, client, factions } = input;
  const sp = T('spell_template');
  const spRows = new Map<number, Value[]>(sp.rows.map((r) => [sp.num(r, 'Id'), r]));
  const spName = (id: number): string => sp.str(spRows.get(id) ?? [], 'SpellName').trim();
  const castBase = new Map(client.castTimes.rows.map((r) => [r.ID, num(r.Base)]));
  const focusName = new Map(client.focus.rows.map((r) => [r.ID, r.Name_lang]));
  const enchRows = new Map(client.enchantments.rows.map((r) => [r.ID, r]));
  const lineOf = new Map<number, CraftId>();
  for (const [id, c] of Object.entries(input.config)) lineOf.set(c.skill, id as CraftId);
  const reasons = new Map<CraftId, Map<string, number>>();
  const excluded: string[] = [];
  const itemId = (n: number): string => `item:${n}`;
  const has = (n: number): boolean => itemRows.has(n);

  /* --- the teach spells: a spell with Effect 36 LEARN_SPELL, by the spell it teaches --- */
  const teaches = new Map<number, number>();
  for (const r of sp.rows) for (let j = 1; j <= 3; j++) if (sp.num(r, `Effect${j}`) === 36 && sp.num(r, `EffectTriggerSpell${j}`) > 0) teaches.set(sp.num(r, 'Id'), sp.num(r, `EffectTriggerSpell${j}`));
  const learned = (spell: number): number => teaches.get(spell) ?? spell;

  /* --- trainers: the commonest (cost, skill, level, ability) of the rows teaching each craft spell --- */
  const trainerOf = new Map<number, Map<string, { n: number; v: NonNullable<Cand['trainer']> }>>();
  for (const name of ['npc_trainer', 'npc_trainer_template']) {
    const t = T(name);
    for (const r of t.rows) {
      const spell = learned(t.num(r, 'spell'));
      const v = { cost: t.num(r, 'spellcost'), reqSkill: t.num(r, 'reqskillvalue'), level: t.num(r, 'reqlevel'), ability: t.num(r, 'ReqAbility1') };
      const key = `${v.cost}/${v.reqSkill}/${v.level}/${v.ability}`;
      const m = trainerOf.get(spell) ?? new Map();
      const e = m.get(key) ?? { n: 0, v };
      e.n++;
      m.set(key, e);
      trainerOf.set(spell, m);
    }
  }
  const trainerFor = (spell: number): Cand['trainer'] | undefined => {
    const m = trainerOf.get(spell);
    return m ? [...m.values()].sort((a, b) => b.n - a.n || a.v.cost - b.v.cost)[0].v : undefined;
  };

  /* --- recipe items (class 9), by the craft spell they teach --- */
  const itemsFor = new Map<number, number[]>();
  for (const r of it.rows) {
    if (it.num(r, 'class') !== 9) continue;
    for (let k = 1; k <= 5; k++) {
      if (it.num(r, `spelltrigger_${k}`) !== 0 || !it.num(r, `spellid_${k}`)) continue;
      const s = learned(it.num(r, `spellid_${k}`));
      const a = itemsFor.get(s) ?? [];
      a.push(it.num(r, 'entry'));
      itemsFor.set(s, a);
    }
  }

  /* --- quests that teach a craft spell (RewSpell, RewSpellCast), the zones' quests only --- */
  const questFor = new Map<number, Array<{ entry: number; name: string; line: number; skill: number }>>();
  {
    const qt = T('quest_template');
    for (const r of qt.rows) {
      const name = qt.str(r, 'Title').trim();
      if (!input.questNames.has(name)) continue;
      for (const col of ['RewSpell', 'RewSpellCast']) {
        const spell = learned(qt.num(r, col));
        if (!spell) continue;
        const a = questFor.get(spell) ?? [];
        a.push({ entry: qt.num(r, 'entry'), name, line: qt.num(r, 'RequiredSkill'), skill: qt.num(r, 'RequiredSkillValue') });
        questFor.set(spell, a);
      }
    }
  }

  /* --- scripted teachers: a gossip option or a quest's end/start script that casts (command 15) a teach or craft spell --- */
  const masterFor = new Map<number, { npc: number; npcName: string; quest?: number; line?: number; skill?: number }>();
  {
    const cn = T('conditions');
    const cnd = new Map(cn.rows.map((r) => [cn.num(r, 'condition_entry'), cn.str(r, 'comments')]));
    // The gate is read from the condition's own description: « Quest ID n Rewarded », « Has Skill ID l, Minimum Skill Value v ».
    const gate = (id: number): { quest?: number; line?: number; skill?: number } => {
      const text = cnd.get(id) ?? '';
      const q = /Quest ID (\d+) Rewarded/.exec(text);
      const k = /Has Skill ID (\d+), Minimum Skill Value (\d+)/.exec(text);
      return { ...(q ? { quest: Number(q[1]) } : {}), ...(k ? { line: Number(k[1]), skill: Number(k[2]) } : {}) };
    };
    const ctt = T('creature_template');
    const nameOf = new Map(ctt.rows.map((r) => [ctt.num(r, 'Entry'), ctt.str(r, 'Name')]));
    const menuNpc = new Map<number, number>();
    for (const r of ctt.rows) {
      const m = ctt.num(r, 'GossipMenuId');
      const e = ctt.num(r, 'Entry');
      if (m && (!menuNpc.has(m) || e < menuNpc.get(m)!)) menuNpc.set(m, e);
    }
    const note = (spell: number, v: { npc: number; quest?: number; line?: number; skill?: number }): void => {
      const craft = learned(spell);
      if (!masterFor.has(craft)) masterFor.set(craft, { ...v, npcName: nameOf.get(v.npc) ?? '' });
    };
    const gossip = T('dbscripts_on_gossip');
    const opts = T('gossip_menu_option');
    for (const r of gossip.rows) {
      if (gossip.num(r, 'command') !== 15) continue;
      const sid = gossip.num(r, 'id');
      for (const o of opts.rows) {
        if (opts.num(o, 'action_script_id') !== sid) continue;
        const npc = menuNpc.get(opts.num(o, 'menu_id'));
        if (npc === undefined) continue;
        note(gossip.num(r, 'datalong'), { npc, ...gate(opts.num(o, 'condition_id')), ...gate(gossip.num(r, 'condition_id')) });
      }
    }
    // A quest's end (or start) script: the quest's own NPC (who ends it, else who gives it) is the teacher, the quest the gate.
    const ends = new Map<number, number>();
    const gives = new Map<number, number>();
    const inv = T('creature_involvedrelation');
    const rel = T('creature_questrelation');
    for (const r of inv.rows) ends.set(inv.num(r, 'quest'), Math.min(ends.get(inv.num(r, 'quest')) ?? Infinity, inv.num(r, 'id')));
    for (const r of rel.rows) gives.set(rel.num(r, 'quest'), Math.min(gives.get(rel.num(r, 'quest')) ?? Infinity, rel.num(r, 'id')));
    for (const [table, who] of [['dbscripts_on_quest_end', ends], ['dbscripts_on_quest_start', gives]] as const) {
      const t = T(table);
      for (const r of t.rows) {
        if (t.num(r, 'command') !== 15) continue;
        const quest = t.num(r, 'id');
        const npc = who.get(quest) ?? ends.get(quest) ?? gives.get(quest);
        if (npc !== undefined) note(t.num(r, 'datalong'), { npc, quest });
      }
    }
  }

  /* --- vendors --- */
  const vendorUnlimited = new Set<number>();
  const vendorAny = new Set<number>();
  for (const name of ['npc_vendor', 'npc_vendor_template']) {
    const t = T(name);
    for (const r of t.rows) {
      if (t.num(r, 'condition_id')) continue;
      const id = t.num(r, 'item');
      const row = itemRows.get(id);
      if (!row || it.num(row, 'requiredhonorrank') || it.num(row, 'RequiredCityRank')) continue;
      vendorAny.add(id);
      if (t.num(r, 'maxcount') === 0 && it.num(row, 'BuyPrice') > 0 && !it.num(row, 'RequiredReputationFaction')) vendorUnlimited.add(id);
    }
  }
  const viaFaction = (id: number): boolean => {
    const row = itemRows.get(id);
    return !!row && factions.has(it.num(row, 'RequiredReputationFaction'));
  };

  /* --- openable containers (a clam) and disenchants: what they give --- */
  const ilt = T('item_loot_template');
  const dlt = T('disenchant_loot_template');
  const rlt = T('reference_loot_template');
  const iltBy = groupBy(ilt, 'entry');
  const dltBy = groupBy(dlt, 'entry');
  const refBy = groupBy(rlt, 'entry');
  /** Containers worth importing: an item with an item_loot_template, no lock, the world can get (a drop or an unlimited vendor). */
  const obtainable = (id: number): boolean => input.dropped.has(id) || vendorUnlimited.has(id);
  const containers = new Map<number, Set<number>>();
  for (const [entry, rows] of iltBy) {
    const row = itemRows.get(entry);
    if (!row || it.num(row, 'lockid') || !rows.length || !obtainable(entry)) continue;
    containers.set(entry, lootOf(ilt, iltBy, refBy, rlt, entry));
  }
  /** Disenchanting: for the items the world already has, the entry of their table (DisenchantID → disenchant_loot_template). */
  const disenchantEntries = new Map<number, { entry: number; skill: number }>();
  const disenchantOut = new Set<number>();
  const deByEntry = new Map<number, Set<number>>();
  for (const id of input.have) {
    const row = itemRows.get(id);
    const de = row ? it.num(row, 'DisenchantID') : 0;
    if (!row || !de || !dltBy.has(de)) continue;
    disenchantEntries.set(id, { entry: de, skill: it.num(row, 'RequiredDisenchantSkill') });
    if (!deByEntry.has(de)) deByEntry.set(de, lootOf(dlt, dltBy, refBy, rlt, de));
  }
  for (const s of deByEntry.values()) for (const id of s) disenchantOut.add(id);

  /* --- candidates: the craft spells of the six skill lines --- */
  const stack = (id: number, count: number, max?: number): RecipeStack => (max && max > count ? { item: itemId(id), count, max } : { item: itemId(id), count });
  const cands: Cand[] = [];
  const seenSpells = new Set<number>();
  let multiProduct = 0;
  let skillDiffers = 0;
  let skillDiffMax = 0;
  for (const a of client.abilities.rows) {
    const craft = lineOf.get(num(a.SkillLine));
    const spell = num(a.Spell);
    const row = spRows.get(spell);
    if (!craft || !row || seenSpells.has(spell)) continue;
    const effects = [1, 2, 3].map((j) => sp.num(row, `Effect${j}`));
    const creates = [1, 2, 3].filter((j) => effects[j - 1] === 24 && sp.num(row, `EffectItemType${j}`) > 0);
    const enchantAt = [1, 2, 3].find((j) => effects[j - 1] === 53);
    if (!creates.length && !enchantAt) continue;
    seenSpells.add(spell);
    const products = creates.map((j) => {
      const bp = sp.num(row, `EffectBasePoints${j}`);
      const base = sp.num(row, `EffectBaseDice${j}`);
      const sides = sp.num(row, `EffectDieSides${j}`);
      // A die of 1 (or none) is the exact bp + 1; a real die ranges from bp + baseDice to bp + sides.
      const min = sides > 1 ? bp + Math.max(1, base) : bp + 1;
      const max = sides > 1 ? bp + sides : min;
      return stack(sp.num(row, `EffectItemType${j}`), Math.max(1, min), max);
    });
    if (products.length > 1) multiProduct++;
    const reagents: RecipeStack[] = [];
    for (let k = 1; k <= 8; k++) if (sp.num(row, `Reagent${k}`) > 0) reagents.push(stack(sp.num(row, `Reagent${k}`), Math.max(1, sp.num(row, `ReagentCount${k}`))));
    const tools = [1, 2].map((k) => sp.num(row, `Totem${k}`)).filter((n) => n > 0);
    const focus = sp.num(row, 'RequiresSpellFocus');
    const trainer = trainerFor(spell);
    const recipeItems = itemsFor.get(spell) ?? [];
    const min = num(a.MinSkillLineRank);
    const quests = questFor.get(spell) ?? [];
    // The skill: the trainer's, else the recipe item's RequiredSkillRank (the right line), else the quest's, else the client's.
    const itemSkill = recipeItems.map((i) => itemRows.get(i)).filter((r): r is Value[] => !!r && it.num(r, 'RequiredSkill') === num(a.SkillLine) && it.num(r, 'RequiredSkillRank') > 0).map((r) => it.num(r, 'RequiredSkillRank'));
    const questSkill = quests.filter((q) => q.line === num(a.SkillLine) && q.skill > 0).map((q) => q.skill);
    const masterSkill = masterFor.get(spell)?.line === num(a.SkillLine) ? masterFor.get(spell)!.skill ?? 0 : 0;
    const skill = trainer ? trainer.reqSkill : itemSkill.length ? Math.min(...itemSkill) : questSkill.length ? Math.min(...questSkill) : masterSkill > 0 ? masterSkill : min;
    // The client's yellow band starts below the dump's skill: a sign the two builds disagree on this recipe.
    if (num(a.TrivialSkillLineRankLow) > 0 && num(a.TrivialSkillLineRankLow) < skill) {
      skillDiffers++;
      skillDiffMax = Math.max(skillDiffMax, skill - num(a.TrivialSkillLineRankLow));
    }
    const ability = trainer?.ability || recipeItems.map((i) => it.num(itemRows.get(i) ?? [], 'requiredspell')).find((s) => s > 0) || 0;
    cands.push({
      spell,
      craft,
      name: spName(spell),
      products,
      ...(enchantAt ? { enchantId: sp.num(row, `EffectMiscValue${enchantAt}`) } : {}),
      reagents,
      tools,
      ...(focus && focusName.has(String(focus)) ? { focus: focusName.get(String(focus)) } : {}),
      castMs: Math.max(0, castBase.get(String(sp.num(row, 'CastingTimeIndex'))) ?? 0),
      cooldownMs: Math.max(sp.num(row, 'RecoveryTime'), sp.num(row, 'CategoryRecoveryTime')),
      ...(trainer ? { trainer } : {}),
      start: a.AcquireMethod === '1' && !trainer,
      quests,
      ...(masterFor.has(spell) && num(a.SkillLine) ? { master: { npc: masterFor.get(spell)!.npc, npcName: masterFor.get(spell)!.npcName, ...(masterFor.get(spell)!.quest ? { quest: masterFor.get(spell)!.quest } : {}), skill: masterFor.get(spell)!.line === num(a.SkillLine) ? masterFor.get(spell)!.skill! : 0 } } : {}),
      items: recipeItems,
      client: { min, low: num(a.TrivialSkillLineRankLow), high: num(a.TrivialSkillLineRankHigh) },
      skill,
      ...(ability ? { spec: ability } : {}),
    });
  }

  const blockers = new Map<string, number>();
  const drop = (c: Cand, why: string): void => {
    c.why = why;
    const m = reasons.get(c.craft) ?? new Map();
    bump(m, why.split(':')[0]);
    reasons.set(c.craft, m);
  };

  /* --- the sources of an item the world gives without crafting --- */
  const containerOut = new Set<number>();
  for (const s of containers.values()) for (const id of s) containerOut.add(id);
  const raw = (id: number): string | null => {
    if (input.dropped.has(id)) return 'a drop';
    if (vendorUnlimited.has(id)) return 'an unlimited vendor';
    if (disenchantOut.has(id)) return 'a disenchant';
    if (containerOut.has(id)) return 'an opened container';
    return null;
  };
  /** How a recipe item is found (empty: not at all). */
  const viaOf = (id: number): Array<'loot' | 'vendor' | 'quest' | 'faction'> => {
    const via: Array<'loot' | 'vendor' | 'quest' | 'faction'> = [];
    const row = itemRows.get(id);
    if (!row) return via;
    if (input.dropped.has(id)) via.push('loot');
    if (vendorAny.has(id) && !it.num(row, 'RequiredReputationFaction')) via.push('vendor');
    if (input.rewarded.has(id)) via.push('quest');
    if (viaFaction(id)) via.push('faction');
    return via;
  };

  /* --- the fixed point --- */
  const kept = new Map<number, Cand>();
  const made = new Set<number>();
  const live = cands.filter((c) => {
    for (const p of c.products) if (!has(Number(p.item.slice(5)))) return void drop(c, `product ${p.item} missing from item_template`), false;
    for (const r of c.reagents) if (!has(Number(r.item.slice(5)))) return void drop(c, `reagent ${r.item} missing from item_template`), false;
    for (const t of c.tools) if (!has(t)) return void drop(c, `tool item:${t} missing from item_template`), false;
    if (c.enchantId !== undefined && !enchRows.has(String(c.enchantId))) return void drop(c, `enchant ${c.enchantId} missing from the client's SpellItemEnchantment`), false;
    if (!c.trainer && !c.start && !c.master && !c.quests.length && !c.items.some((i) => viaOf(i).length)) return void drop(c, 'no source: no trainer, not known at the start, no scripted teacher, no quest of the zones teaches it, and no recipe item the world gives'), false;
    return true;
  });
  let rounds = 0;
  for (let changed = true; changed; ) {
    changed = false;
    rounds++;
    for (const c of live) {
      if (kept.has(c.spell)) continue;
      const needs = [...c.reagents.map((r) => Number(r.item.slice(5))), ...c.tools];
      const lacking = needs.find((n) => !raw(n) && !made.has(n));
      if (lacking !== undefined) continue;
      kept.set(c.spell, c);
      for (const p of c.products) made.add(Number(p.item.slice(5)));
      changed = true;
    }
  }
  for (const c of live) {
    if (kept.has(c.spell)) continue;
    const needs = [...c.reagents.map((r) => Number(r.item.slice(5))), ...c.tools];
    const lacking = needs.filter((n) => !raw(n) && !made.has(n));
    for (const n of lacking) bump(blockers, `item:${n} ${input.itemName(n)}`);
    drop(c, `unreachable reagent: ${lacking.map((n) => `item:${n} ${input.itemName(n)}`).join(', ')}`);
  }
  for (const c of cands) if (c.why) excluded.push(`${c.craft} ${c.spell} ${c.name}: ${c.why}${c.spec ? ` [spec ${c.spec}]` : ""}`);

  /* --- recipes --- */
  const specNames = new Map<number, string>();
  const recipes: RecipeDef[] = [];
  const rep = { start: 0, trainer: 0, master: 0, quest: 0, item: 0 };
  const masters: string[] = [];
  const itemVia = new Map<string, number>();
  for (const c of [...kept.values()].sort((a, b) => a.craft.localeCompare(b.craft) || a.skill - b.skill || a.spell - b.spell)) {
    let source: RecipeSource;
    if (c.trainer) {
      source = { kind: 'trainer', cost: c.trainer.cost, level: c.trainer.level, reqSkill: c.trainer.reqSkill };
      rep.trainer++;
    } else if (c.start) {
      source = { kind: 'start' };
      rep.start++;
    } else if (c.master) {
      source = { kind: 'master', npc: c.master.npc, npcName: c.master.npcName, ...(c.master.quest ? { quest: c.master.quest } : {}), reqSkill: c.skill };
      rep.master++;
      masters.push(`${c.craft} ${c.spell} ${c.name} <- npc ${c.master.npc} ${c.master.npcName}${c.master.quest ? `, quest ${c.master.quest}` : ''}, skill ${c.skill}`);
    } else if (c.quests.length) {
      const q = [...c.quests].sort((a, b) => a.entry - b.entry)[0];
      source = { kind: 'quest', quest: q.entry, name: q.name };
      rep.quest++;
    } else {
      const best = c.items.map((i) => ({ i, via: viaOf(i) })).filter((x) => x.via.length).sort((a, b) => a.via.length - b.via.length || a.i - b.i)[0];
      source = { kind: 'item', item: itemId(best.i), via: best.via };
      rep.item++;
      for (const v of best.via) bump(itemVia, v);
    }
    // The client's bands (yellow from TrivialSkillLineRankLow, gray from High; Classic's green is halfway), never below the skill.
    const yellow = Math.max(c.skill, c.client.low || c.skill);
    const gray = Math.max(yellow, c.client.high || yellow);
    const green = Math.max(yellow, Math.min(gray, Math.floor((yellow + gray) / 2)));
    const r: RecipeDef = {
      id: `recipe:${c.spell}`,
      spell: c.spell,
      name: c.name,
      craft: c.craft,
      ...(c.products.length ? { product: c.products[0] } : {}),
      ...(c.enchantId !== undefined ? { enchant: `enchant:${c.enchantId}` } : {}),
      reagents: c.reagents,
      ...(c.tools.length ? { tools: c.tools.map(itemId) } : {}),
      ...(c.focus ? { focus: c.focus } : {}),
      castMs: c.castMs,
      ...(c.cooldownMs > 0 ? { cooldownMs: c.cooldownMs } : {}),
      skill: c.skill,
      yellow,
      green,
      gray,
      source,
      ...(c.spec ? { spec: c.spec } : {}),
    };
    if (c.spec) specNames.set(c.spec, spName(c.spec) || `spell ${c.spec}`);
    recipes.push(r);
  }
  const recipeOfSpell = new Map(recipes.map((r) => [r.spell, r]));
  const recipeOfItem = new Map<number, RecipeDef>();
  for (const c of kept.values()) for (const i of c.items) recipeOfItem.set(i, recipeOfSpell.get(c.spell)!);

  /* --- the professions --- */
  const professions: CraftDef[] = [];
  const nt = T('npc_trainer');
  for (const [id, c] of Object.entries(input.config) as Array<[CraftId, CraftConfig]>) {
    const ranks: ProfessionRankDef[] = [];
    for (const spell of c.learn) {
      const rows = nt.rows.filter((r) => nt.num(r, 'spell') === spell);
      if (!rows.length) throw new Error(`crafting.${id}: no npc_trainer row teaches the learn spell ${spell}`);
      const tally = new Map<string, { n: number; rank: ProfessionRankDef }>();
      for (const r of rows) {
        const rank: ProfessionRankDef = { spell, cost: nt.num(r, 'spellcost'), reqSkill: nt.num(r, 'reqskillvalue'), level: nt.num(r, 'reqlevel') };
        const key = `${rank.cost}/${rank.reqSkill}/${rank.level}`;
        const e = tally.get(key) ?? { n: 0, rank };
        e.n++;
        tally.set(key, e);
      }
      ranks.push([...tally.values()].sort((a, b) => b.n - a.n || a.rank.cost - b.rank.cost)[0].rank);
    }
    const specs = [...new Set(recipes.filter((r) => r.craft === id && r.spec).map((r) => r.spec!))].sort((a, b) => a - b).map((spell) => ({ spell, name: specNames.get(spell) ?? '' }));
    professions.push({ id, name: c.name, skill: c.skill, icon: c.icon, ...(c.with ? { with: c.with } : {}), ranks, caps: [75, 150, 225, 300], specs });
  }

  /* --- enchantments --- */
  const enchants: Record<string, EnchantDef> = {};
  /** The slots an enchant spell (or an item's use spell with Effect 53) fits: the equipped item class, subclass mask and inventory mask. */
  const slotsOf = (spell: number): { slots: SlotKey[]; weapon?: 'one' | 'two' | 'any' } => {
    const row = spRows.get(spell);
    if (!row) return { slots: [] };
    const cls = sp.num(row, 'EquippedItemClass');
    const sub = sp.num(row, 'EquippedItemSubClassMask');
    const inv = sp.num(row, 'EquippedItemInventoryTypeMask');
    if (cls === 2) {
      const two = TWO_HANDED.some((s) => sub & (1 << s));
      const one = [0, 4, 7, 13, 15].some((s) => sub & (1 << s)) || sub === 0;
      return { slots: ['weapon'], weapon: two && one ? 'any' : two ? 'two' : 'one' };
    }
    const slots = new Set<SlotKey>();
    for (let t = 1; t <= 28; t++) if (inv & (1 << t) && INV_SLOT[t]) slots.add(INV_SLOT[t]);
    if (cls === 4 && sub & (1 << 6)) slots.add('offhand');
    return { slots: [...slots] };
  };
  const defineEnchant = (id: number, spell: number): string => {
    const key = `enchant:${id}`;
    if (enchants[key]) return key;
    const e = enchRows.get(String(id));
    if (!e) throw new Error(`enchant ${id}: not in the client's SpellItemEnchantment`);
    const types = e.Effect.split(',').map(Number);
    const min = e.EffectPointsMin.split(',').map(Number);
    const arg = e.EffectArg.split(',').map(Number);
    const def: EnchantDef = { id: key, name: e.Name_lang, ...slotsOf(spell), lines: [] };
    const stats: StatBonus[] = [];
    const combat: ItemCombat = {};
    let unsupported = '';
    types.forEach((t, i) => {
      if (!t) return;
      if (t === 5 && STAT_OF_CODE[arg[i]]) {
        stats.push({ stat: STAT_OF_CODE[arg[i]], v: min[i] });
        def.lines.push(`+${min[i]} ${STAT_OF_CODE[arg[i]]}`);
      } else if (t === 2) {
        def.damage = (def.damage ?? 0) + min[i];
        def.lines.push(`+${min[i]} aux dégâts`);
      } else if (t === 4 && arg[i] === 0) {
        def.armor = (def.armor ?? 0) + min[i];
        def.lines.push(`+${min[i]} à l’armure`);
      } else if (t === 4 && MAGIC_OF_SCHOOL[arg[i]]) {
        mergeCombat(combat, { resist: { [MAGIC_OF_SCHOOL[arg[i]]]: min[i] } });
        def.lines.push(`+${min[i]} à la résistance ${RESIST_NAME[arg[i]]}`);
      } else if (t === 3) {
        try {
          const d = input.spellBook.describe(arg[i], true);
          if (d.unmapped.length) unsupported = unsupported || `equip spell ${arg[i]} (${input.spellBook.name(arg[i])}) has aura types ${[...new Set(d.unmapped)].join(', ')} the stat sheet does not play`;
          for (const s of d.stats) stats.push(s);
          // « Augmente toutes vos caractéristiques de N »: the describer leaves it as a line, here it is five stats.
          const all = d.lines.map((l) => /toutes vos caractéristiques de (\d+)\./.exec(l)?.[1]).find((n) => n);
          if (all) for (const stat of Object.values(STAT_OF_CODE)) stats.push({ stat, v: Number(all) });
          mergeCombat(combat, d.combat);
          def.lines.push(...d.lines);
        } catch (err) {
          unsupported = unsupported || `equip spell ${arg[i]}: ${(err as Error).message}`;
        }
      } else if (t === 1) unsupported = unsupported || `a proc (spell ${arg[i]}${spRows.has(arg[i]) ? ` ${spName(arg[i])}` : ''})`;
      else if (t === 6) unsupported = unsupported || `a totem imbue (spell ${arg[i]})`;
      else unsupported = unsupported || `effect type ${t} (arg ${arg[i]})`;
    });
    if (stats.length) def.stats = stats;
    if (Object.keys(combat).length) def.combat = combat;
    if (unsupported) def.unsupported = unsupported;
    else if (!stats.length && !Object.keys(combat).length && !def.damage && !def.armor) def.unsupported = 'nothing the stat sheet plays';
    enchants[key] = def;
    return key;
  };
  for (const c of kept.values()) if (c.enchantId !== undefined) defineEnchant(c.enchantId, c.spell);

  /* --- faction goods --- */
  const items = new Set<number>();
  const goods: Record<string, FactionGood[]> = {};
  const goodsLeft = new Map<string, number>();
  const goodReport = new Map<number, { goods: number; recipes: number; ranks: Map<string, number> }>();
  const sold = new Set<number>();
  for (const name of ['npc_vendor', 'npc_vendor_template']) {
    const t = T(name);
    for (const r of t.rows) sold.add(t.num(r, 'item'));
  }
  const useSpellOf = (row: Value[]): number => {
    for (let k = 1; k <= 5; k++) if (it.num(row, `spelltrigger_${k}`) === 0 && it.num(row, `spellid_${k}`) > 0) return it.num(row, `spellid_${k}`);
    return 0;
  };
  for (const [id, row] of [...itemRows].sort((a, b) => a[0] - b[0])) {
    const f = it.num(row, 'RequiredReputationFaction');
    if (!f || !factions.has(f)) continue;
    const cls = it.num(row, 'class');
    const rank = it.num(row, 'RequiredReputationRank');
    const left = (why: string): void => void bump(goodsLeft, why);
    if (cls === 9) {
      const recipe = recipeOfItem.get(id);
      const teaches = [1, 2, 3, 4, 5].map((k) => (it.num(row, `spelltrigger_${k}`) === 0 ? learned(it.num(row, `spellid_${k}`)) : 0)).filter((s) => s > 0);
      if (!recipe) {
        left(teaches.some((s) => cands.some((c) => c.spell === s)) ? 'recipes that failed the closure' : 'recipes of other professions (Engineering, Cooking, First Aid…)');
        continue;
      }
      const good: FactionGood = { item: itemId(id), rank, price: it.num(row, 'BuyPrice'), recipe: recipe.id };
      (goods[`faction:${f}`] ??= []).push(good);
      items.add(id);
      const g = goodReport.get(f) ?? { goods: 0, recipes: 0, ranks: new Map() };
      g.goods++;
      g.recipes++;
      bump(g.ranks, RANK_NAMES[rank] ?? String(rank));
      goodReport.set(f, g);
      continue;
    }
    // Anything else must be on a vendor's list (the emissary's), not a drop that happens to ask a standing.
    if (!sold.has(id)) {
      left('items no vendor sells');
      continue;
    }
    const use = useSpellOf(row);
    const useRow = use ? spRows.get(use) : undefined;
    // A quest item is sold only when it is an enchant to apply (the Mantles of the Dawn).
    if (cls === 12 && !(useRow && [1, 2, 3].some((j) => sp.num(useRow, `Effect${j}`) === 53))) {
      left('quest items');
      continue;
    }
    const good: FactionGood = { item: itemId(id), rank, price: it.num(row, 'BuyPrice') };
    if (useRow) {
      const at = [1, 2, 3].find((j) => sp.num(useRow, `Effect${j}`) === 53);
      if (at) good.enchant = defineEnchant(sp.num(useRow, `EffectMiscValue${at}`), use);
    }
    (goods[`faction:${f}`] ??= []).push(good);
    items.add(id);
    const g = goodReport.get(f) ?? { goods: 0, recipes: 0, ranks: new Map() };
    g.goods++;
    bump(g.ranks, RANK_NAMES[rank] ?? String(rank));
    goodReport.set(f, g);
  }
  for (const list of Object.values(goods)) list.sort((a, b) => a.rank - b.rank || a.price - b.price || (a.item < b.item ? -1 : 1));

  /* --- the vendors' reagents and recipes (the Town's goods) --- */
  const needed = new Set<number>();
  for (const c of kept.values()) for (const n of [...c.reagents.map((r) => Number(r.item.slice(5))), ...c.tools]) needed.add(n);
  const reagents: MerchantGoods['reagents'] = [];
  for (const id of [...needed].sort((a, b) => a - b)) {
    if (!vendorUnlimited.has(id)) continue;
    const row = itemRows.get(id)!;
    const count = it.num(row, 'BuyCount');
    reagents.push({ item: itemId(id), price: it.num(row, 'BuyPrice'), ...(count > 1 ? { count } : {}) });
  }
  const merchantRecipes: MerchantGoods['recipes'] = [];
  for (const c of [...kept.values()].sort((a, b) => a.spell - b.spell)) {
    const r = recipeOfSpell.get(c.spell)!;
    if (r.source.kind !== 'item' || !r.source.via.includes('vendor')) continue;
    const id = Number(r.source.item.slice(5));
    merchantRecipes.push({ item: r.source.item, recipe: r.id, price: it.num(itemRows.get(id)!, 'BuyPrice'), ...(vendorUnlimited.has(id) ? {} : { limited: true as const }) });
  }
  merchantRecipes.sort((a, b) => (a.item < b.item ? -1 : 1));

  /* --- turn-ins --- */
  const qt = T('quest_template');
  const turnIns: TurnInDef[] = [];
  const turnLeft = new Map<string, number>();
  const turnBy = new Map<number, { n: number; q: number }>();
  const itemOk = (id: number): 'drop' | 'quest' | 'made' | 'vendor' | 'disenchant' | null =>
    input.dropped.has(id) ? 'drop' : made.has(id) ? 'made' : vendorUnlimited.has(id) ? 'vendor' : disenchantOut.has(id) ? 'disenchant' : containerOut.has(id) ? 'drop' : input.questDropped.has(id) ? 'quest' : null;
  for (const r of qt.rows) {
    if (!(qt.num(r, 'SpecialFlags') & 1)) continue;
    const pays = [1, 2, 3, 4, 5].map((i) => [qt.num(r, `RewRepFaction${i}`), qt.num(r, `RewRepValue${i}`)] as const).filter(([f, v]) => factions.has(f) && v > 0);
    if (!pays.length) continue;
    const entry = qt.num(r, 'entry');
    const left = (why: string): void => void bump(turnLeft, why);
    const zs = qt.num(r, 'ZoneOrSort');
    // Alterac Valley (2597) and the battlegrounds (3277, 3358, 3820…), the holidays and events (negative sorts).
    if (zs < 0 || [2597, 3277, 3358, 3277].includes(zs)) {
      left('Alterac Valley, battleground and holiday quests');
      continue;
    }
    if (qt.num(r, 'RequiredClasses') || qt.num(r, 'RequiredSkill')) {
      left('class and profession quests');
      continue;
    }
    const need = [1, 2, 3, 4].map((i) => [qt.num(r, `ReqItemId${i}`), qt.num(r, `ReqItemCount${i}`)] as const).filter(([i]) => i > 0);
    const other = [1, 2, 3, 4].some((i) => qt.num(r, `ReqCreatureOrGOId${i}`) !== 0) || [1, 2, 3, 4].some((i) => qt.num(r, `ReqSpellCast${i}`) > 0);
    if (!need.length || other) {
      left(other ? 'kill, use or cast objectives' : 'no items to hand in');
      continue;
    }
    const miss = need.filter(([i]) => !has(i));
    if (miss.length) {
      left('items missing from item_template');
      continue;
    }
    const how = need.map(([i]) => itemOk(i));
    if (how.some((h) => !h)) {
      left('an item no kept source gives');
      continue;
    }
    const side = qt.num(r, 'RequiredRaces');
    const sideTag = side === 77 ? 'alliance' : side === 178 ? 'horde' : undefined;
    const minF = qt.num(r, 'RequiredMinRepFaction');
    const maxF = qt.num(r, 'RequiredMaxRepFaction');
    const def: TurnInDef = {
      id: `turnin:${entry}`,
      quest: entry,
      name: qt.str(r, 'Title').trim(),
      ...(sideTag ? { side: sideTag } : {}),
      rep: pays.map(([f, v]) => ({ faction: `faction:${f}`, value: v })),
      items: need.map(([i, n]) => ({ item: itemId(i), count: Math.max(1, n) })),
      ...(factions.has(minF) && qt.num(r, 'RequiredMinRepValue') ? { minRep: { faction: `faction:${minF}`, value: qt.num(r, 'RequiredMinRepValue') } } : {}),
      ...(factions.has(maxF) && qt.num(r, 'RequiredMaxRepValue') ? { maxRep: { faction: `faction:${maxF}`, value: qt.num(r, 'RequiredMaxRepValue') } } : {}),
    };
    turnIns.push(def);
    for (const [i] of need) items.add(i);
    const b = turnBy.get(pays[0][0]) ?? { n: 0, q: 0 };
    b.n++;
    if (how.includes('quest')) b.q++;
    turnBy.set(pays[0][0], b);
  }
  turnIns.sort((a, b) => a.quest - b.quest);

  /* --- the exchanges: a class's quest in the Naxxramas zone hands a token, materials and gold for a piece (tier 3) --- */
  const exchanges: ExchangeDef[] = [];
  const exchangeLeft = new Map<string, number>();
  const pricedNames = new Set<string>();
  const CLASS_BIT: Record<number, number> = {};
  for (const id of Object.keys(input.classes ?? {})) CLASS_BIT[1 << (Number(id) - 1)] = Number(id);
  for (const r of qt.rows) {
    if (!(input.exchangeZones ?? []).includes(qt.num(r, 'ZoneOrSort')) || qt.num(r, 'SpecialFlags') & 1) continue;
    const entry = qt.num(r, 'entry');
    const left = (why: string): void => void bump(exchangeLeft, why);
    const cls = input.classes?.[String(CLASS_BIT[qt.num(r, 'RequiredClasses')])];
    const minF = qt.num(r, 'RequiredMinRepFaction');
    const reward = [...[1, 2, 3, 4].map((i) => qt.num(r, `RewItemId${i}`)), ...[1, 2, 3, 4, 5, 6].map((i) => qt.num(r, `RewChoiceItemId${i}`))].filter((i) => i > 0);
    if (!cls || !factions.has(minF) || !qt.num(r, 'RequiredMinRepValue')) {
      left('not a class quest asking a kept faction’s standing');
      continue;
    }
    if (reward.length !== 1 || !has(reward[0])) {
      left('not one reward item of the dump');
      continue;
    }
    const need = [1, 2, 3, 4].map((i) => [qt.num(r, `ReqItemId${i}`), qt.num(r, `ReqItemCount${i}`)] as const).filter(([i]) => i > 0);
    if (!need.length || [1, 2, 3, 4].some((i) => qt.num(r, `ReqCreatureOrGOId${i}`) !== 0) || need.some(([i]) => !has(i))) {
      left('kill objectives, no items, or items missing from item_template');
      continue;
    }
    // A material no kept source gives (Cured Rugged Hide: its salt comes from Engineering, which the game has not) is bought: the dump's own BuyPrice, added to the gold.
    const sourced = need.filter(([i]) => itemOk(i));
    const bought = need.filter(([i]) => !itemOk(i));
    if (bought.some(([i]) => it.num(itemRows.get(i)!, 'BuyPrice') <= 0)) {
      left('an item no kept source gives and no price');
      continue;
    }
    const buy = bought.reduce((n, [i, c]) => n + it.num(itemRows.get(i)!, 'BuyPrice') * c, 0);
    const money = Math.max(0, -qt.num(r, 'RewOrReqMoney')) + buy;
    exchanges.push({
      id: `exchange:${entry}`,
      quest: entry,
      name: qt.str(r, 'Title').trim(),
      cls,
      faction: `faction:${minF}`,
      minRep: qt.num(r, 'RequiredMinRepValue'),
      items: sourced.map(([i, n]) => ({ item: itemId(i), count: Math.max(1, n) })),
      ...(bought.length ? { bought: bought.map(([i, n]) => ({ item: itemId(i), count: Math.max(1, n) })) } : {}),
      ...(money ? { cost: money } : {}),
      reward: itemId(reward[0]),
    });
    for (const [i] of sourced) items.add(i);
    items.add(reward[0]);
    for (const [i] of bought) items.add(i);
    for (const [i] of bought) pricedNames.add(`item:${i} ${input.itemName(i)}`);
  }
  exchanges.sort((a, b) => a.quest - b.quest);


  /* --- the buffs: the consumables (kept products and faction goods) that lay a timed aura --- */
  const buffs: Record<string, BuffDef> = {};
  const buffSpells = new Map<number, { use: number; aura: number }>();
  const durations = new Map(client.durations.rows.map((r) => [r.ID, num(r.Duration)]));
  const auraOf = (row: Value[]): number[] => [1, 2, 3].filter((j) => sp.num(row, `Effect${j}`) === 6).map((j) => sp.num(row, `EffectApplyAuraName${j}`));
  const durationOf = (row: Value[]): number => Math.max(0, durations.get(String(sp.num(row, 'DurationIndex'))) ?? 0);
  const consumables = new Set<number>();
  const classOf = (id: string): number => it.num(itemRows.get(Number(id.slice(5)))!, 'class');
  for (const r of recipes) if (r.product && classOf(r.product.item) === 0) consumables.add(Number(r.product.item.slice(5)));
  for (const list of Object.values(goods)) for (const g of list) if (!g.recipe && classOf(g.item) === 0) consumables.add(Number(g.item.slice(5)));
  const kindCount = new Map<string, number>();
  const unmodeled = new Map<string, number>();
  let playable = 0;
  for (const id of [...consumables].sort((a, b) => a - b)) {
    const use = useSpellOf(itemRows.get(id)!);
    if (!use || !spRows.has(use)) continue;
    // The use spell, then the spells it triggers (Blessed Sunfruit's eating spell triggers its Well Fed aura).
    const chain = [use];
    for (let i = 0; i < chain.length && chain.length < 4; i++) {
      const row = spRows.get(chain[i]);
      if (!row) continue;
      for (let j = 1; j <= 3; j++) {
        const t = sp.num(row, `EffectTriggerSpell${j}`);
        if (t > 0 && spRows.has(t) && !chain.includes(t)) chain.push(t);
      }
    }
    const lay = chain.filter((s) => auraOf(spRows.get(s)!).length && durationOf(spRows.get(s)!) > 0).sort((a, b) => durationOf(spRows.get(b)!) - durationOf(spRows.get(a)!))[0];
    if (lay === undefined) continue;
    const auras = auraOf(spRows.get(lay)!);
    const rules = auras.map((a) => AURA_MAP[a]);
    const kinds = [...new Set(rules.flatMap((r) => (r && r.kind !== 'skip' && r.kind !== 'shapeshift' ? [r.kind as AuraKind] : [])))];
    const ok = auras.length > 0 && rules.every((r) => r && r.kind !== 'skip');
    for (const a of auras) if (!AURA_MAP[a] || AURA_MAP[a].kind === 'skip') bump(unmodeled, `aura ${a}`);
    for (const k of kinds) bump(kindCount, k);
    if (ok) playable++;
    buffs[itemId(id)] = { spell: use, aura: lay, durationMs: durationOf(spRows.get(lay)!), kinds, playable: ok };
    buffSpells.set(id, { use, aura: lay });
  }

  /* --- the items the world needs --- */
  for (const c of kept.values()) {
    for (const p of c.products) items.add(Number(p.item.slice(5)));
    for (const r of c.reagents) items.add(Number(r.item.slice(5)));
    for (const t of c.tools) items.add(t);
  }
  for (const r of recipes) if (r.source.kind === 'item') items.add(Number(r.source.item.slice(5)));
  for (const r of merchantRecipes) items.add(Number(r.item.slice(5)));

  const enchantList = Object.values(enchants);
  const enchantWhy = new Map<string, number>();
  for (const e of enchantList) if (e.unsupported) bump(enchantWhy, e.unsupported.replace(/\d+/g, '#').replace(/ \(.*?\)/g, ''));
  const report: CraftReport = {
    crafts: (Object.keys(input.config) as CraftId[]).map((id) => ({
      id,
      candidates: cands.filter((c) => c.craft === id).length,
      kept: [...kept.values()].filter((c) => c.craft === id).length,
      reasons: sorted(reasons.get(id) ?? new Map()),
    })),
    excluded,
    blockers: sorted(blockers),
    sources: rep,
    masters,
    itemVia: Object.fromEntries(itemVia),
    skillDiffers: { n: skillDiffers, max: skillDiffMax },
    specs: [...specNames].map(([spell, name]) => {
      const rs = recipes.filter((r) => r.spec === spell);
      return { spell, name, craft: rs[0].craft, recipes: rs.length };
    }),
    multiProduct,
    cooldowns: recipes.filter((r) => r.cooldownMs).length,
    vendorReagents: reagents.length,
    vendorRecipes: merchantRecipes.length,
    goods: [...goodReport].map(([f, g]) => ({ faction: `faction:${f}`, goods: g.goods, recipes: g.recipes, byRank: sorted(g.ranks) })),
    goodsLeftOut: sorted(goodsLeft),
    turnIns: [...turnBy].map(([f, b]) => ({ faction: `faction:${f}`, n: b.n, byQuestDrop: b.q })),
    turnInsLeftOut: sorted(turnLeft),
    exchanges: { kept: exchanges.length, priced: [...pricedNames].sort(), leftOut: sorted(exchangeLeft) },
    enchants: { total: enchantList.length, plain: enchantList.length - enchantList.filter((e) => e.unsupported).length, unsupported: enchantList.filter((e) => e.unsupported).length, reasons: sorted(enchantWhy) },
    buffs: { items: Object.keys(buffs).length, playable, unplayable: Object.keys(buffs).length - playable, kinds: sorted(kindCount), unmodeled: sorted(unmodeled) },
    openables: [...containers].map(([e, s]) => ({ item: itemId(e), name: input.itemName(e), reagents: [...s].filter((i) => needed.has(i)).map(itemId) })).filter((o) => o.reagents.length),
    disenchantItems: disenchantEntries.size,
    closureRounds: rounds,
  };
  return {
    crafting: { professions, recipes, enchants },
    factionGoods: goods,
    merchant: { reagents, recipes: merchantRecipes },
    turnIns,
    exchanges,
    items,
    openEntries: new Map([...containers].filter(([, s]) => [...s].some((i) => needed.has(i))).map(([e]) => [e, e])),
    disenchantEntries,
    buffSpells,
    buffs,
    report,
  };
}
