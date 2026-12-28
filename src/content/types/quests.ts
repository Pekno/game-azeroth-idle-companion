import type { Place, QuestAt } from './places.ts';

/**
 * What a quest gives besides XP, money and reputation (from the dump: Classic's own rewards):
 * gear, a choice of gear, food and drink.
 */
export interface QuestReward {
  /** Gear given: ids of the content's `items`, each with a slot. */
  items?: string[];
  /** Gear to choose one of (the hero takes the biggest upgrade, else the priciest: sim `questPick`). */
  choices?: string[];
  /** Food and drink, added to the supplies. */
  food?: number;
  drink?: number;
}

/**
 * Classic's texts of a quest, raw: `$N` the hero's name, `$C` their class, `$R` their race, `$G<m>:<f>;` by gender,
 * `$B` a line break (the sim fills them in).
 */
export interface QuestText {
  /** What the giver says when handing it out (quest_template.Details). */
  details?: string;
  /** What it asks, in the quest's words (Objectives). */
  objectives?: string;
  /** What the giver says when it is turned in (OfferRewardText). */
  reward?: string;
}

/**
 * What brings a creature that has no spawn point: taking the quest (`quest`, no id), using an `item:<entry>` of the world
 * (`item`), using an `object:<entry>` of the world (`object`), or a monster `npc:<entry>@<zone>` of the zone whose death or
 * event calls it (`mob`). The sim says it in the chat just before the fight.
 */
export interface QuestSummon {
  by: 'quest' | 'item' | 'object' | 'mob';
  id?: string;
}

/**
 * One line of what a quest asks (the dump's own objectives, v120). A quest with no goal is a « talk » quest: go and see its ender.
 * Every mob id is a monster or quest monster of the quest's zone (`npc:<entry>@<zone>`), every object an `object:<entry>` of the
 * world's `objects`, every item an `item:<entry>` of its items.
 */
export type QuestGoal =
  /** Kill `count` of `target` (ReqCreatureOrGOId > 0); `credit`: other creatures of the zone whose death counts too (KillCredit1/2). */
  | { kind: 'kill'; target: string; count: number; credit?: string[]; summon?: QuestSummon; at?: Place[] }
  /** Loot `count` of an item that zone creatures drop, each at its quest-row chance (0..1: the |ChanceOrQuestChance| of the real loot table, references resolved). */
  | { kind: 'loot'; item: string; count: number; from: { mob: string; chance: number; summon?: QuestSummon }[]; at?: Place[] }
  /** Gather `count` of an item from the loot of objects spawned in the zone. */
  | { kind: 'gather'; item: string; count: number; from: { object: string; chance: number }[]; at?: Place[] }
  /** Use `count` objects (ReqCreatureOrGOId < 0), or cast a spell (ReqSpellCast) on a creature or an object, or alone. */
  | { kind: 'use'; count: number; object?: string; target?: string; summon?: QuestSummon; at?: Place[] }
  /** Bring `count` of an item: given at start (`given`), made by a spell from a given item (`made`), the reward of an earlier part of the chain (`chain`) or sold by a vendor (`vendor`, `price` copper a unit). */
  | { kind: 'bring'; item: string; count: number; via: 'given' | 'made' | 'chain' | 'vendor'; price?: number }
  /** Discover a place (areatrigger_involvedrelation): its name. */
  | { kind: 'explore'; name: string; at?: Place[] }
  /** Escort a creature (`npc:<entry>`, a creature of the world) along its path. */
  | { kind: 'escort'; npc: string; at?: Place[] }
  /** Reach a standing with a faction of the world's `reputations` (RepObjectiveFaction / RepObjectiveValue, CONFIG.reputation's scale). */
  | { kind: 'standing'; faction: string; min: number };

/** The kinds of a QuestGoal. */
export type QuestGoalKind = QuestGoal['kind'];
export const QUEST_GOALS = ['kill', 'loot', 'gather', 'use', 'bring', 'explore', 'escort', 'standing'] as const;

export interface QuestDef {
  /** « quest:<entry> » (the dump's quest entry): unique in the world; prerequisites point at it. */
  id?: string;
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  /** Its level for the XP it gives (the zone's band, clamped to the hero, if missing). */
  level?: number;
  /** The hero's level it asks before its giver offers it (Classic's MinLevel; missing: any). */
  minLevel?: number;
  /**
   * The standing it asks too (Classic's RequiredMinRepFaction / RequiredMinRepValue): a faction of the world's
   * `reputations` and its points (CONFIG.reputation.ranks' scale: Amical 3 000…). Missing: none. A zone's list keeps
   * these quests last (sim zone.ts questsLeft).
   */
  minRep?: { faction: string; min: number };
  /** XP at full value (from the quest's own reward). Missing: the genre's table by quest level. */
  xp?: number;
  /** Copper it pays (the dump's own). Missing: it pays none (issue #43: no table by quest level stands in for it). */
  money?: number;
  /**
   * The reputation it gives, by faction (Classic's RewRepFaction1-5, the world's factions only; a hero of the other
   * side than a faction's gets none of that one). Missing: none.
   */
  rep?: Record<string, number>;
  /** Its reward (the dump's items, food and drink; `{}` when it gives none). Missing: none. */
  reward?: QuestReward;
  /** The NPC who gives it: the quest frame's title. */
  giver?: string;
  /** The giver creature's race and sex in the client (CreatureDisplayInfoExtra), when it is a character race (a `races` or `npcRaces` id). Missing: a creature model, or no creature giver. */
  giverLook?: { race: string; gender: 'm' | 'f' };
  /** Classic's texts, raw. */
  text?: QuestText;
  /** Only the heroes of this side get it (RequiredRaces within one side's races). Missing: both. */
  side?: 'alliance' | 'horde';
  /** Only the heroes of these races (ids of the base's races, all of `side`) get it, when RequiredRaces is a strict subset of the side's. */
  races?: string[];
  /** What it asks, from the dump (v120). Missing or empty: go and see the ender (a « talk » quest). */
  goals?: QuestGoal[];
  /** The NPC the quest is turned in to when it isn't its giver (creature_involvedrelation / gameobject_involvedrelation), named and drawn like the giver. */
  ender?: string;
  enderLook?: { race: string; gender: 'm' | 'f' };
  /** The item its giver hands over when it is taken (SrcItemId) and how many. */
  give?: { item: string; count: number };
  /** Quests that must all be done first (`quest:<entry>`: PrevQuestId, the reverse of NextQuestId; any zone). */
  prev?: string[];
  /** Quests of which any one must be done first (an exclusive group's NextQuestId). */
  prevOne?: string[];
  /** « x:<group> »: one quest of the group done closes the others (ExclusiveGroup > 0). */
  exclusive?: string;
  /** A breadcrumb: closes once the quest it points to (BreadcrumbForQuestId) is done. */
  breadcrumbFor?: string;
  /** Copper asked at the turn-in (RewOrReqMoney < 0). */
  cost?: number;
  /** A group quest (Type 1). */
  group?: true;
  /** What it pays at level 60 in place of XP (RewMoneyMaxLevel, copper). */
  moneyMax?: number;
  /** The dump's ObjectiveText1-4, the non-empty ones. */
  lines?: string[];
  /** Where it starts and ends (	ypes/places.ts). Optional until the import has run. */
  at?: QuestAt;
}
