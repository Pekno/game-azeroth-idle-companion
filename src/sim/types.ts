/* Domain types shared by the simulation, the content and the save format. */

import type { CraftSkillId, ProfessionId, School, TotemElement } from '../content/types.ts';
import type { LootEntry } from './player.ts';
import { CONFIG } from './config.ts';
import type { ZoneSpawnBack } from './spawn-state.ts';
import type { MapOrder, OutingGoal } from './zone/types.ts';

export type Role = 'tank' | 'heal' | 'dps';

/** The player's say on a quest (Player.questChoice): never offered by itself, or offered even when grey. */
export type QuestChoice = 'skip' | 'take';
export const ROLES: readonly Role[] = ['tank', 'heal', 'dps'];

export type Quality = 'gray' | 'white' | 'green' | 'blue' | 'purple';

/**
 * The paper doll. `weapon` is the main hand (or both hands), `ring`/`trinket` the first of each pair:
 * those keys predate the full doll, so older saves and starter items still fit.
 */
export type SlotKey =
  | 'head' | 'neck' | 'shoulders' | 'back' | 'chest' | 'wrist' | 'hands' | 'waist' | 'legs' | 'feet'
  | 'ring' | 'ring2' | 'trinket' | 'trinket2' | 'weapon' | 'offhand' | 'ranged'
  // The doll's two cosmetic slots (a shirt, a tabard): worn and drawn, never scored (SLOTS stays the 17 that are).
  | 'shirt' | 'tabard';
/** The 17 scored slots of the doll. */
export const SLOTS: readonly SlotKey[] = [
  'head', 'neck', 'shoulders', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
  'ring', 'ring2', 'trinket', 'trinket2', 'weapon', 'offhand', 'ranged',
];
/** The two cosmetic slots: they add no stat and no score, and the doll shows them. */
export const COSMETIC_SLOTS: readonly SlotKey[] = ['shirt', 'tabard'];
/** Every slot of the doll: the scored ones, then the cosmetic ones (a start outfit's items, a race's template). */
export const DOLL_SLOTS: readonly SlotKey[] = [...SLOTS, ...COSMETIC_SLOTS];

/**
 * An entry of the crafting queue: `n` copies of a recipe; an Enchanting recipe also names the equipment slot it goes on (`slot`, one copy) and whether the player
 * agreed to replace what is there (`replace`); Disenchanting (the recipe DISENCHANT_ID) names the bag item by its template (`item`) and name.
 */
export interface CraftOrder {
  /** The order's number, from `Player.orderSeq`. */
  seq: number;
  member: string;
  recipe: string;
  /** The reagents the hero paid: they come back in the bags when the order is cancelled or fails. */
  reagents: Array<{ item: string; count: number }>;
  /** Game ms the member has cast so far (it advances only while they are available). */
  t: number;
  /** `cast` under way, `ready` made and waiting for the Town, `done` delivered, `back` the reagents wait to be returned. */
  state: 'cast' | 'ready' | 'done' | 'back';
  /** The product's count, drawn when the cast ends (a ranged product). */
  n?: number;
  slot?: SlotKey;
  replace?: boolean;
  why?: 'gone' | 'cancel' | 'failed';
}

export interface CraftEntry {
  recipe: string;
  n: number;
  slot?: SlotKey;
  replace?: boolean;
  item?: string;
  name?: string;
}

/** Weapon grip: one hand (main or off hand with dual wield), both hands, main hand only, off hand only. */
export type Hand = 'one' | 'two' | 'main' | 'off';
export const HANDS: readonly Hand[] = ['one', 'two', 'main', 'off'];

/** Picks the item icon. The last five have no slot on the doll: a bag is worn in a bag slot, a quest item (the dump's class 12) is for its quest (v120: the sim still treats it as junk), the rest is loot sold to the innkeeper. */
export type ItemKind =
  | 'sword' | 'axe' | 'mace' | 'dagger' | 'fist' | 'polearm' | 'staff' | 'bow' | 'gun' | 'crossbow' | 'thrown' | 'wand'
  | 'helm' | 'hood' | 'amulet' | 'shoulders' | 'cloak' | 'chest' | 'bracers' | 'gloves' | 'belt' | 'legs' | 'boots'
  | 'ring' | 'trinket' | 'shield' | 'offhand'
  | 'cloth' | 'potion' | 'bag' | 'junk' | 'quest';
export const ITEM_KINDS: readonly ItemKind[] = [
  'sword', 'axe', 'mace', 'dagger', 'fist', 'polearm', 'staff', 'bow', 'gun', 'crossbow', 'thrown', 'wand',
  'helm', 'hood', 'amulet', 'shoulders', 'cloak', 'chest', 'bracers', 'gloves', 'belt', 'legs', 'boots',
  'ring', 'trinket', 'shield', 'offhand',
  'cloth', 'potion', 'bag', 'junk', 'quest',
];

/**
 * Hidden teammate traits, discovered while playing: the bad ones (a leeroy, an AFK healer, a ninja, a tank who quits
 * after a wipe, an under-geared tank) and the good ones (Phase F): `pro` (fewer wipes, shorter fights), `generous`
 * (passes on what the hero Needs), `steady` (never AFK, never disconnects), `carry` (a zone partner over the hero's
 * level who speeds the fights up for one quest; never recruited). Friends and guild members keep their good ones.
 */
export type Trait =
  | 'leeroy' | 'afk' | 'ninja' | 'quitter' | 'gear' | 'pro' | 'generous' | 'steady' | 'carry'
  // The tags of the mastery rework (CONFIG.tags.rules): the level, the style, the background, the temper, the presence, the bond, the group, the connection and the loot lines.
  | 'noob' | 'tryhard' | 'slacker' | 'ragequit' | 'tunnel' | 'careful' | 'boosted' | 'reroll' | 'caller' | 'mentor'
  | 'toxic' | 'loyal' | 'hopper' | 'casual' | 'nolife' | 'laggy' | 'greedy';
export const TRAITS: readonly Trait[] = [
  'leeroy', 'afk', 'ninja', 'quitter', 'gear', 'pro', 'generous', 'steady', 'carry',
  'noob', 'tryhard', 'slacker', 'ragequit', 'tunnel', 'careful', 'boosted', 'reroll', 'caller', 'mentor',
  'toxic', 'loyal', 'hopper', 'casual', 'nolife', 'laggy', 'greedy',
];
/** Whether the UI and the policies count a tag as good (CONFIG.tags.rules[t].tone): `mixed` is neither good nor bad. */
export const isGoodTrait = (t: Trait): boolean => CONFIG.tags.rules[t].tone === 'good';
export const isBadTrait = (t: Trait): boolean => CONFIG.tags.rules[t].tone === 'bad';
/** The good tags (tone `good`): the old pro, generous, steady and carry, and the new good ones. */
export const GOOD_TRAITS: readonly Trait[] = TRAITS.filter(isGoodTrait);
/** The tags a guild member keeps (saved): every one but `carry`, a booster who is never recruited. */
export const KEPT_TRAITS: readonly Trait[] = TRAITS.filter((t) => t !== 'carry');
export type ClassId = string;
export type RollChoice = 'need' | 'greed' | 'pass';
export type InvitePolicy = 'manual' | 'all' | 'support' | 'none';
export const INVITE_POLICIES: readonly InvitePolicy[] = ['manual', 'all', 'support', 'none'];
/**
 * « Recrutement »: who becomes a recruit (a guild member after the charter) without a click. `manual` the player clicks
 * « Inviter » on a run's summary and answers a road partner who leaves (today's behaviour); `good` the teammates whose
 * good trait has been found out (KEPT_TRAITS: pro, generous, steady; Mate.known) and who showed no bad one; `all`
 * everyone the roster can take. At a dungeon's end chest (not a raid's: run.ts policyRecruit) and
 * as a road partner leaves (zone.ts answerOffer); each still says yes at the recruit chance (CONFIG.guild.recruit), as
 * for a click (guild.ts policyRecruits).
 */
export type RecruitPolicy = 'manual' | 'good' | 'all';
export const RECRUIT_POLICIES: readonly RecruitPolicy[] = ['manual', 'good', 'all'];
/**
 * The automatic rolls (« Jets automatiques »): `manual` the player clicks (else Pass when the time runs out); `fair` Needs
 * an upgrade and Greeds the rest; `aggressive` Needs anything the hero's class can use and Greeds the rest. Both after
 * CONFIG.loot.autoRollMs, with the patience and reputation costs of any Need (loot.ts choose).
 */
export type RollPolicy = 'manual' | 'fair' | 'aggressive';
export const ROLL_POLICIES: readonly RollPolicy[] = ['manual', 'fair', 'aggressive'];

/**
 * What the hero takes of a loot window when its time is up (« Ramassage », sim/loot-window.ts settleLoot): `all`
 * everything left (« Tout ramasser »), `keep` the coins and what isn't junk (« Seulement l'utile »: player.ts isJunk),
 * `manual` nothing (« Je décide »: what wasn't clicked stays on the corpse).
 */
export type LootPolicy = 'all' | 'keep' | 'manual';
export const LOOT_POLICIES: readonly LootPolicy[] = ['all', 'keep', 'manual'];

/** The hero's gender, chosen at creation: it picks the face and how class and race names agree. */
export type Gender = 'm' | 'f';
export const GENDERS: readonly Gender[] = ['m', 'f'];

/** What the hero eats (life) and drinks (mana) at a meal, bought at the inn. */
export type MealKind = 'food' | 'drink';
export const MEAL_KINDS: readonly MealKind[] = ['food', 'drink'];

/**
 * The potions the hero carries, bought from the Town's merchant (issue #27): `potion` the healing potion, drunk in a fight
 * when the hero is nearly dying, `mana` the mana potion, drunk in a fight when the hero would run dry before the foes fall
 * (sim/combat/fight.ts). Both share Classic's potion cooldown (Player.potionCd).
 */
export type PotionKind = 'potion' | 'mana';
export const POTION_KINDS: readonly PotionKind[] = ['potion', 'mana'];

/**
 * What the hero carries: the meal's food and drink (bought at the inn) and the potions (bought from the merchant). A potion
 * is never eaten at a meal: the meal logic (zone.ts startMeal, road.ts supplyShare / supplyRate / mealSeconds, the mage's
 * conjuring, the quests' rewards) is on MealKind only.
 */
export type SupplyKind = MealKind | PotionKind;
export const SUPPLY_KINDS: readonly SupplyKind[] = ['food', 'drink', 'potion', 'mana'];

export interface Damage {
  min: number;
  max: number;
  speed: number;
  /** A wand's damage school (the dump's dmg_type1: holy, fire, nature, frost, shadow, arcane); missing means physical, as every other weapon. */
  school?: School;
}

export interface StatBonus {
  stat: string;
  v: number;
}

/** A random suffix (« of the Monkey ») of the world's `suffixes`: what it adds to the item. */
export interface ItemSuffixDef {
  name: string;
  stats: StatBonus[];
  effects?: string[];
}

/** The magic schools an item's bonuses name (a physical bonus is the plain one). */
export type MagicSchool = 'holy' | 'fire' | 'nature' | 'frost' | 'shadow' | 'arcane';

/**
 * The numbers of an item's equip spells the fight plays (the importer's `describe()`), beside the stats: attack power, spell
 * power (`sp` on every magic school, `spBySchool` on one), healing, mana per 5 s, hit, crit, dodge, parry, block, defense
 * skill, and resistances (`armor` extra armor, then one per school). A missing field is zero.
 */
export interface ItemCombat {
  ap?: number;
  rap?: number;
  sp?: number;
  spBySchool?: Partial<Record<MagicSchool, number>>;
  healing?: number;
  mp5?: number;
  hit?: number;
  crit?: number;
  spellHit?: number;
  spellCrit?: number;
  dodge?: number;
  parry?: number;
  block?: number;
  blockValue?: number;
  defense?: number;
  resist?: Partial<Record<'armor' | MagicSchool, number>>;
}

export interface Item {
  /** Template id of an item of the world ("item:1234"); procedural items have none. */
  id?: string;
  name: string;
  quality: Quality;
  kind: ItemKind;
  /** Home slot (a ring can also go in ring2, a one-hand weapon in the off hand with dual wield); grays have none. */
  slot?: SlotKey;
  /** Weapons only. Missing means one hand. */
  hand?: Hand;
  /** Tooltip type line: "Cuir", "Épée", "Bouclier"… */
  type?: string;
  /**
   * The classes it is made for: a sensible Need, what auto-equip and the upgrades count (its armor type is their main one,
   * a weapon they train). Who can wear it at all is wider: items.ts canWear.
   */
  use: ClassId[];
  /** The only classes that can wear it (the dump's class mask: a raid tier piece, a class's quest reward). Missing: no lock. */
  only?: ClassId[];
  /** Item level: drives the score. */
  level: number;
  /** Minimum hero level to equip it. */
  req?: number;
  /** Sell price of one. */
  price: number;
  /** How many a bag slot holds of it (its template's `stackable`); missing means 1. */
  stack?: number;
  /**
   * How many of it a character can hold (the template's `maxcount`, Classic's « Unique »; missing: no limit). Read from the
   * world's template by id (the save keeps no copy): a looted copy past it stays on the corpse (#168).
   */
  unique?: number;
  /** A bag's cells (the dump's `ContainerSlots`: 4 to 20, even): only on kind `bag`, where it is required. */
  slots?: number;
  /** A stack in the bag: how many (missing means 1). */
  count?: number;
  /** In the bag only: the cell it sits in (bag-cells.ts: 0 is the first cell for items), kept until it leaves the bag; the player drags it to another. */
  cell?: number;
  /**
   * Classic's durability, in points: its template's `MaxDurability` (missing: it has none, as a cloak, a ring or most held
   * off-hands; the world decides: scale.ts hasDurability) and the row of the client's DurabilityCosts it is repaired by
   * (`dcost`, 0..28: the weapon's subclass, or the armor's plus 21).
   */
  maxDur?: number;
  dcost?: number;
  /** Durability now, in points 0..maxDur (missing means whole, as new): worn by blows and deaths, repaired at the Forge; 0 is broken (CONFIG.wear). */
  dur?: number;
  /** The item set it belongs to (« set:185 », a key of the world's `sets`). */
  set?: string;
  dmg?: Damage;
  armor?: number;
  /** A shield's block value. */
  block?: number;
  stats: StatBonus[];
  /** The numbers of its equip spells (World templates only; the fight reads them). */
  combat?: ItemCombat;
  /**
   * The enchantment on this piece (« enchant:2563 », a plain one of World.crafting.enchants): the hero's own, applied by an Enchanting cast or Argent Dawn's
   * mantle (sim/enchant.ts). Kept apart from `stats` and `combat` so a new one replaces it cleanly and it moves neither the score nor the spec fit; read by
   * gearStats and gearCombat, nothing when the piece is broken. Only an instance in the hero's own equipment or bag has one (never a shared one, never a stack).
   */
  enchant?: string;
  /**
   * What using it casts (a conjured Healthstone or Spellstone; the dump's spellid_N of trigger 0): `spell` a spell of the world, and the cooldown the item
   * carries (`category` / `categoryMs`: the item's spellcategory and its cooldown, shared by the items of a category; `cooldownMs`: its own spell cooldown;
   * `pct`: percent more life, on a Healthstone a warlock with Improved Healthstone made: sim/stones.ts).
   * World templates only.
   */
  cast?: { spell: number; category?: number; categoryMs?: number; cooldownMs?: number; pct?: number };
  /**
   * The proc a held stone gives the weapon in the main hand (the Firestone: its equip spell casts a held-item enchant, whose proc is `spell`, a spell of the world):
   * `ppm` procs per minute, `perSec` percent per second of the weapon speed (CMaNGOS's weapon proc chance, for an enchant that has no ppm row), or a flat `chance`.
   * World templates only.
   */
  heldProc?: { spell: number; chance?: number; ppm?: number; perSec?: number };
  /** "Équipé : …" line of purple items. */
  effect?: string;
  /**
   * The lines of its spells and enchantments, green in the tooltip (« Équipé : Augmente les soins… », « Utiliser : … »).
   * Display only: they feed neither the score nor the spec fit.
   */
  effects?: string[];
  /**
   * World templates only, for « of the Monkey » items: the id of their pool of random suffixes (« pool:<RandomProperty> », a key of
   * the world's `suffixPools`). `instantiate` picks one by weight (the loot stream) and adds its name, stats and effects; a rolled
   * instance never carries it.
   */
  suffixPool?: string;
  /** The suffix it rolled (a key of the world's `suffixes`): its name is rebuilt from it in the game's language (loot-table.ts `savedName`). */
  suffix?: string;
  /** Classic's English name, on a template whose `name` is translated (content/names.ts `enOf`). */
  en?: string;
  /** Tooltip lines kept verbatim from an older save that could not be parsed. */
  extra?: string[];
}

/**
 * A guild member (a recruit of the guild-to-be too) as saved. Their level is their own: they climb on their own while online away from the hero
 * (CONFIG.guild.own, at their `pace`), and with the hero earn the XP of the kills and quests they share at their level
 * (guild.ts sharedXp), up to the level cap (over the hero's, or under it); `xp` is the fraction of the next level, `gear`
 * what they wear (slot → item id of the world: they loot real items, on the road, in their own dungeons and in the raids,
 * and keep them: mate-gear.ts), `gs` an input only (a save without `gear`, a test's fixture, gets gear generated at that
 * share of the recommended score; never written: the score is derived from the gear), `traits` the good traits
 * they bring (KEPT_TRAITS), `dkp` their raid points (the guild's DKP rule: earned per raid boss down with them present,
 * spent on the items they win), `pace` how much they play (CONFIG.guild.pace, drawn when they join: their share of the
 * time online and their own climb's speed; 1 for one saved before it), `got` the item templates they won with the hero
 * (player.ts mateGets: they don't want another; the latest CONFIG.loot.gotMax, missing for none).
 */
export interface MemberSave {
  name: string;
  cls: ClassId;
  role: Role;
  level: number;
  loyalty: number;
  gs?: number;
  gear?: Gear;
  xp: number;
  traits: Trait[];
  dkp: number;
  pace: number;
  got?: string[];
  /**
   * Their mastery, 0..100 (sim/mastery.ts): how well they play. Absent in a save before it: hydration derives it from the name and
   * the tags (masteryOf) and the next save writes it. `known`: the tags of theirs the hero has seen (absent: all of them).
   * `train`: a training under way at the guild's trainer, the game ms left and the points it will give.
   * `sulk`: the game ms left before they walk with the hero on the road again after leaving the road group in anger (zone.ts zoneLeave); absent means none.
   */
  mastery?: number;
  known?: Trait[];
  train?: { left: number; gain: number; kind?: 'pvp' };
  /** Their JcJ Maîtrise (sim/mastery.ts): absent until it is saved, then it comes from the name (pvpMasteryOf). `insightPvp`: how well the hero knows it, like `insight`. `train.kind`: absent = the JcE one. */
  pvpMastery?: number;
  insightPvp?: number;
  sulk?: number;
  /**
   * The guild crafters (sim/artisans.ts, issue #2, no bump): `crafts` their saved skill in each craft that is theirs (the name's hash picks which, `personCrafts`;
   * two decimals, rising with their time online), `recipes` the recipe ids the hero handed them, `craftCds` the game ms left on a recipe's cooldown.
   * Absent: none (an old save's member gets today's skill at hydration).
   */
  crafts?: Partial<Record<CraftSkillId, number>>;
  recipes?: string[];
  craftCds?: Record<string, number>;
  /**
   * What the game remembers of them (all optional, absent = 0): `since` the clock's stamp when they joined (g.clock, 0 unknown),
   * `runs` dungeons finished with the hero, `raids` raid nights with the hero, `bosses` bosses fought with the hero (wipes included),
   * `trained` trainings finished.
   */
  since?: number;
  runs?: number;
  raids?: number;
  bosses?: number;
  trained?: number;
  /**
   * À l'essai (CONFIG.guild.trial): every recruit of a founded guild starts as a trial; absent = titularised. `audit`: under evaluation
   * (CONFIG.guild.audit, at most `slots` at once); `insight`: how well the hero knows their mastery, 0..100 (absent = 0), 100 = known.
   */
  trial?: true;
  audit?: true;
  insight?: number;
  /** The player's note on them (Classic's public note, one field): trimmed, CONFIG.guild.noteMax characters at most; absent = none. */
  note?: string;
}

/** What a person wears: slot → item id of the world (sim/mate-gear.ts). */
export type Gear = Partial<Record<SlotKey, string>>;

/**
 * A guild member at runtime: presence is re-rolled each session; nothing here is saved but MemberSave's fields.
 * `gs` is derived from the gear and the level (mate-gear.ts refreshGs); `gear` is always there once hydrated (player.ts).
 */
export interface GuildMember extends Omit<MemberSave, 'gs'> {
  /** Their gear score at their level (the hero's scale), kept current by refreshGs. */
  gs: number;
  /** Race id and gender, from the name and the class (mateLook). */
  race: string;
  gender: Gender;
  online: boolean;
  nextToggle: number;
  /** In a dungeon of their own (guild.ts): until that game time, and its name; not queued for the hero's places meanwhile. */
  busy?: { until: number; what: string; farm?: boolean };
  /** The loyalty warning was said this session (under CONFIG.guild.warnBelowLoyalty; reset once back over it). */
  warned?: boolean;
}

export interface Guild {
  name: string;
  founded: boolean;
  /** Index into CONFIG.guild.tiers: how many members the roster holds. */
  tier: number;
  /** How many members may come along to a dungeon (the companion's included). */
  places: number;
  members: GuildMember[];
  /** How the raid's items are shared (sim/raid.ts): DKP points, or the hero as master looter. */
  lootRule: LootRule;
  /** The guild's name in the world (CONFIG.guild.renown): its points, from the dungeons and the raids; they set the rank and the mastery of those who apply. Points kept to the hundredth; the whole part is what the player reads. */
  renown: number;
  /** Guildless people the hero played with and may ask (ContactSave), CONFIG.guild.contacts.max at most. */
  contacts: ContactSave[];
  /** Those who applied to the guild, waiting for an answer (CONFIG.guild.applicants.max at most). */
  applicants: ContactSave[];
  /** Game ms to the next applicants (CONFIG.guild.applicants.everyMs). */
  applicantsIn: number;
  /** The exclusions' heat (CONFIG.guild.kick): +1 per titularised member excluded, decaying by game time; absent = 0. */
  kickHeat?: number;
  /** Former members, newest first, CONFIG.guild.former.max at most: a rejected trial or a recruit removed before the charter, who may be invited again. */
  former: FormerSave[];
  /** The week id the guild was founded (sim/rivals.ts: the rivals' ranking counts weeks from it); absent for a guild founded before the ranking. */
  foundedWeek?: string;
  /** The raid bosses the guild first downed, `${raidId}:${ref}` → the week id it first fell (« Première de la faction »). */
  raidFirsts: Record<string, string>;
  /** Game ms to the next rival's courtship (CONFIG.rivals.poach.everyMs). */
  poachIn: number;
  /** The member a rival guild is courting, by which guild, the game ms left to decide, and whether the hero talked to them; null when none. */
  courtship: { name: string; by: string; left: number; talked?: true } | null;
}

/**
 * A guildless person the hero played with, saved in the guild's contacts or applicants. `known`: the tags of theirs the hero has
 * seen; `aff`: the road affinity they left with; `bosses`: bosses fought together; `why`: why they said no last time.
 */
export interface ContactSave {
  name: string;
  cls: ClassId;
  role: Role;
  level: number;
  traits: Trait[];
  known: Trait[];
  aff?: number;
  bosses?: number;
  why?: 'renown' | 'declined';
  /** The last meeting: how (a dungeon, a raid, the road), where (the instance's or zone's name) and the clock's stamp. */
  met?: { how: 'dungeon' | 'raid' | 'road'; where: string; at: number };
  /** Times played together. */
  times?: number;
}

/**
 * A former member of the guild (Guild.former): a trial the hero rejected, or a recruit removed before the charter. They keep
 * what the hero knew (`known`, `note`, `insight`); `left` is the clock's stamp (g.clock) they left at, `was` what they were.
 */
export interface FormerSave extends ContactSave {
  note?: string;
  insight?: number;
  insightPvp?: number;
  left: number;
  was: 'trial' | 'recruit';
}

/** Where an item of the loot log was won: on a zone's outing, in a dungeon run, in a raid run. */
export type TripKind = 'zone' | 'dungeon' | 'raid';
export const TRIP_KINDS: readonly TripKind[] = ['zone', 'dungeon', 'raid'];

/** The raid's loot rule: `dkp` (presence points, the most bids win), `master` (the hero, as master looter, decides). */
export type LootRule = 'dkp' | 'master';
export const LOOT_RULES: readonly LootRule[] = ['dkp', 'master'];

/** One event of the guild calendar (sim/calendar.ts): a raid night at an instant, with the local offset it was planned in. */
export interface CalendarEvent {
  id: number;
  kind: 'raid' | 'bg';
  /** The raid's id; `''` for a `bg` night. */
  raidId: string;
  /** The battleground's id (`bg:3`) of a `bg` night. */
  bg?: string;
  /** The event's instant, ms (the wall clock the UI read, carried by the `planEvent` command). */
  at: number;
  /** The local offset in minutes when planned (the sim never learns the zone by itself). */
  tz: number;
  /** The ISO week of the lockout, from `at` and `tz`. */
  weekId: string;
  repeat?: true;
  done?: true;
  missed?: true;
  /** What the night played, written as it goes (a battleground night's counts, a raid night's `raid` part). */
  result?: NightResult;
}

/** What a battleground night played (CalendarEvent.result): losses are `matches − wins`. */
export interface NightResult {
  matches: number;
  wins: number;
  honor: number;
  hks: number;
  marks: number;
  renown: number;
  /** The hero's own killing blows and bases (assaults + defends). */
  me: { kills: number; bases: number };
  /** The guildmates who played a match of the night. */
  came: Array<{ name: string; kills: number; bases: number }>;
  /** Played by the offline catch-up. */
  away?: true;
  /** The player stopped the night. */
  stopped?: true;
  /** The last reason the queue was blocked while no match has started. */
  block?: string;
  /** A raid night's report (issue #235), written by the raid itself as it goes. */
  raid?: RaidNight;
}

/** What a planned raid night played (NightResult.raid): the week's lock and tonight's kills, the loot, who came. */
export interface RaidNight {
  id: string;
  /** Bosses killed tonight; `down` and `bosses` are the week's count and the raid's. */
  killed: number;
  down: number;
  bosses: number;
  wipes: number;
  why?: 'cleared' | 'wipes' | 'absence';
  /** The boss it stopped on. */
  boss?: string;
  epics: number;
  /** The item template ids of the hero's own epics. */
  mine: string[];
  /** The pieces the roll timer let go. */
  lapsed: number;
  dkp: number;
  /** The guild members seated, by name. */
  came: string[];
  strangers: number;
  /** The repair bill the night added, copper. */
  repair: number;
}

/** A night (or a weekly series of them) that passed unplayed: the chat's gold line and the return summary's (transient, Game.missed). */
export interface MissedNight {
  kind: 'raid' | 'bg';
  raidId: string;
  bg?: string;
  /** The first missed occurrence's instant and offset. */
  at: number;
  tz: number;
  /** How many occurrences were missed. */
  n: number;
  repeat: boolean;
  /** Why a raid night could not start (a `raidBlockKind` code). */
  block?: string;
}

/** The hero's calendar, saved (Player.calendar). */
export interface CalendarSave {
  nextId: number;
  events: CalendarEvent[];
}


/**
 * A raid's weekly lockout (Player.raidLocks): the week it is for (the UI's ISO week « 2026-W43 »; headless, the game
 * time's), the bosses down that week (their indices in the raid's `bosses`), and whether the week's attempt is over
 * (`ended`: the last boss's chest, or CONFIG.raid.tries wipes on a boss). A lock of another week is no lock.
 */
export interface RaidLock {
  weekId: string;
  down: number[];
  ended?: boolean;
}

/** The forms with a bar of their own, Classic's: a druid's beasts and Prowl, a warrior's stances, a rogue's stealth. */
export const BAR_FORMS = ['bear', 'cat', 'prowl', 'battle', 'defensive', 'berserker', 'stealth'] as const;
export type BarForm = (typeof BAR_FORMS)[number];
export type FormBars = Partial<Record<BarForm, Array<string | null>>>;

export interface Player {
  /** Chosen at character creation. Groups, rolls and the loot log still call the hero "Toi" (ME). */
  name: string;
  /** Race id of the base. */
  race: string;
  gender: Gender;
  cls: ClassId;
  level: number;
  /** How well the hero plays, 0..100 (sim/mastery.ts; CONFIG.mastery). Per hero. Added to v4 without a bump (2026-11-06). */
  mastery: number;
  /** The hero's JcJ Maîtrise, 0..100, read by the road's PvP fights. Added to v4 without a bump (2026-12-04, issue #238). */
  pvpMastery: number;
  /** Fraction of the current level, 0..1. */
  xp: number;
  /** Copper. */
  gold: number;
  rep: number;
  runs: number;
  autoEquip: boolean;
  /** Remaining deserter debuff, in game ms. */
  deserterMs: number;
  companion: string | null;
  bag: Item[];
  /**
   * The bags worn beside the backpack, in slot order, `CONFIG.bags.slots` entries (null: an empty slot): each adds its
   * `Item.slots` cells to the room for the bag's items (sim/bags.ts). Added to v4 without a bump (2026-11-02).
   */
  bags: Array<Item | null>;
  equipment: Partial<Record<SlotKey, Item>>;
  /**
   * The guild (Phase E): none at first (`founded` false; its name is the base's default until renamed). Recruits go to
   * `members` at once, the guild-to-be's future members (they walk along as the companion, never queue) until the hero buys
   * the charter at the Town's registrar (`founded`), up to the roster tier's size (CONFIG.guild.tiers[tier]); `places` is how many members may come along to a dungeon (1..4).
   */
  guild: Guild;
  /** How many people the hero's faction has met: the next one's name is the next of sim/names.ts. Shared by the faction's heroes. */
  namesMet: number;
  /** Zone id where the hero quests. */
  zone: string;
  /** The quests done, by dump entry (`quest:<entry>`), sorted, once each: a zone's list opens from them (sim/quests.ts). */
  questsDone: number[];
  /** The quests given up (dump entries, in give-up order): they come back once the rest of their zone's are done. */
  questsGiven: number[];
  /** The quests put off for want of room or gold when their offer ran out (dump entries, in order): they come back once the hero can take them (quest-items.ts). */
  questsLater: number[];
  /** The progress of the quests taken and not finished, by quest entry: the count of each goal that isn't an item line (kills, uses, places, ambushes). The task in hand shares its array. */
  questGot: Record<string, number[]>;
  /** The hero's level when each quest of `questsGiven` was given up (by entry): the quest comes back once they have gained a level (quests.ts questsLeft). */
  questsGaveAt: Record<string, number>;
  /**
   * The player's own say on a quest, by entry: `skip` (never offered by itself, until taken back) or `take` (offered at the next giver step, even
   * grey: quests.ts questWanted). Cleared when the quest is done. Quests with no entry here follow the rule (a grey one is not taken by itself).
   */
  questChoice: Record<string, QuestChoice>;
  /** The goal of the outing: what the route is built for (sim/zone/stops.ts). */
  outingGoal: OutingGoal;
  /** The hero goes home when the worn gear falls below this share of durability; 0 is off. */
  wornBelow: number;
  /** The rares seen in the zone, by monster id: the game time (`Game.time`, ms, the clock of sim/rares.ts) they were last seen; « Traquer » reads it. */
  rareSeen: Record<string, number>;
  /** Food, drink and healing potions carried. Not items: they take no bag slot. */
  supplies: Record<SupplyKind, number>;
  /** What the innkeeper sells back up to, each night. */
  restock: Record<SupplyKind, number>;
  /**
   * The tier of the food and drink carried, by its level (one tier of each at a time: road.ts carriedTier), and what the
   * night's restock buys (supplyPick): a tier's level, or 0, « Toujours la meilleure » (the best the level allows).
   */
  supplyLevel: Record<SupplyKind, number>;
  supplyPick: Record<SupplyKind, number>;
  /** A meal with nothing left to eat or drink sends the group home by hearthstone (else a slow rest). */
  hearthWhenOut: boolean;
  /** A bag with no room left, and junk in it for the innkeeper, sends the group home by hearthstone. */
  hearthWhenFull: boolean;
  /** « Acheter chaque nuit un plus grand sac »: the night buys the merchant's biggest affordable bag that adds cells (issue #27; off by default, the owner 2026-11-16). */
  autoBag: boolean;
  /** The Forge repairs the worn items each night at the Town, as far as the gold goes (after the supplies). */
  autoRepair: boolean;
  /** The player's options (rolls, proposals, invitations, the shop, travel), saved with the hero. */
  settings: Settings;
  /**
   * The wishlist (« Liste de souhaits »): item template ids, at most CONFIG.wishlist.max. The finder stars the dungeons
   * that drop them, the random queue may prefer those (settings.wishFirst), the roll policies Need them; one leaves the
   * list when the hero gets it.
   */
  wishlist: string[];
  /**
   * The zones' reputation factions (sim/reputation.ts): points by faction id, from 0 (Neutre) to CONFIG.reputation.max.
   * A faction not met yet has no entry.
   */
  reputations: Record<string, number>;
  /** The factions whose tabard the hero bought at their emissary (cosmetic), and the one worn (null: none). */
  tabards: string[];
  tabard: string | null;
  /** Inert (the invented faction potions, removed 2026-11-09, the owner): what an old save carried, read by nothing. */
  potions: Record<string, number>;
  /** Inert since the procedural blue was removed (2026-11-08): kept in the save and sanitized as before, read by nothing. */
  factionItems: string[];
  /** The raids whose door the hero has paid for at the faction's emissary (CONFIG.reputation.attune): Naxxramas's attunement. */
  attuned: string[];
  /** The mount bought at the stables: 0 none, 1 the first (+60 %), 2 the epic one (+100 %): CONFIG.mount. */
  mount: MountTier;
  /** The raids' weekly lockouts, by raid id (sim/raid.ts). */
  raidLocks: Record<string, RaidLock>;
  /** The guild calendar: raid nights planned on real dates (sim/calendar.ts). */
  calendar: CalendarSave;
  /** The hero's raid points (the guild's DKP rule), like each member's MemberSave.dkp. */
  dkp: number;
  /** The loot history (« Butin » tab of the Aventure window), newest first, CONFIG.loot.logMax at most: the save keeps it. */
  lootLog: LootEntry[];
  /** The outings and runs started so far: the number the loot log's entries are grouped by (LootEntry.trip). */
  trips: number;
  /**
   * The hero's spec: the one role they play best, one of their class's roles (hero.ts classRoles). It values their items
   * (items.ts roleFit), sets their solo style and their seat in groups. The default is the class's damage role (soloStyle).
   */
  role: Role;
  /** How many times the hero forgot their talents at the class trainer (the price climbs with it; changing role is free). */
  respecs: number;
  /** The talent ranks the hero holds, by talent id (sim/talents.ts): 1..5 each, at most `talentPoints[level]` points in all. Spent by hand (the `learnTalents` command), emptied by the trainer's reset. */
  talents: Record<number, number>;
  /** The gathering professions learned (sim/professions.ts): the skill points and the cap of the rank (CONFIG.professions.ranks), at most CONFIG.professions.max. */
  professions: Partial<Record<ProfessionId, { skill: number; max: number }>>;
  /**
   * The crafting professions learned (sim/crafting.ts): the skill, the rank's cap and the specialization chosen (a recipe's `spec` spell, null: none), counting with the
   * gatherers toward CONFIG.professions.max. Smelting is not here: it rides `professions.mining`. `recipes`: the recipe ids learned (not the `start` ones, known with the
   * craft), `craftCds`: the game ms left on a recipe's cooldown, `craftQueue`: the copies waiting to be cast at the Town.
   */
  crafts: Partial<Record<CraftSkillId, { skill: number; max: number; spec: number | null }>>;
  recipes: string[];
  craftCds: Record<string, number>;
  craftQueue: CraftEntry[];
  /** The orders placed with guild crafters (sim/artisans.ts), at most CONFIG.artisans.orders.max; `orderWants` the followed recipes whose reagents the innkeeper keeps; `orderSeq` the last order's number. */
  craftOrders: CraftOrder[];
  orderWants: string[];
  orderSeq: number;
  /**
   * The spells the hero knows (ids of the world's spells, of their class's lines only): they start with the class's
   * `start` and learn the rest at the class trainer (sim/trainer.ts). The fight plays the highest known rank of each line.
   */
  spells: number[];
  /**
   * The rotation bar: up to 10 line names (a line of the class's `classSpells`) in priority order, null for an empty slot;
   * `null` for the whole bar = the spec's default rotation (base.json `hero.rotations`, sim/bar.ts rotationOf).
   */
  bar: Array<string | null> | null;
  /**
   * The bars arranged in a form (BAR_FORMS), Classic's: each has its own, and `bar` is the one out of them. A form with none plays
   * its default (sim/trainer.ts defaultBar). Added to v4 without a bump (2026-11-05).
   */
  formBars: FormBars;
  /**
   * The class's posture (sim/posture.ts): null = automatic (the spec's default for the role, following the training and the
   * respec, like `bar: null`), a line name = pinned, `'none'` (NO_POSTURE) = none. Added to v4 without a bump (2026-11-01).
   */
  posture: string | null;
  /**
   * The shaman's totem of each element (sim/totems.ts): an element with no entry = automatic (the role's default among the lines
   * known), a line name = pinned, `'none'` (NO_TOTEM) = none. Added to v4 without a bump (2026-11-03).
   */
  totems: Partial<Record<TotemElement, string>>;
  /**
   * The rogue's poison of each hand (sim/poisons.ts): a hand with no entry = automatic (the role's default among the lines known),
   * a line name = pinned, `'none'` (NO_POISON) = nothing on it. Added to v4 without a bump (2026-11-08).
   */
  poisons: Partial<Record<'main' | 'off', string>>;
  /** The cooldowns out of fights, by spell id: the game ms left (ticked down by Game.step; sim/uses.ts). */
  spellCds: Record<number, number>;
  /**
   * The healing potions' shared cooldown (Classic's spell category 4: one potion every two minutes, whichever tier), the game
   * ms left, ticked down by Game.step wherever the hero is; set when a fight drinks one (sim/combat/fight.ts). Added to v4
   * without a bump (2026-11-02).
   */
  potionCd: number;
  /**
   * The Hearthstone's cooldown (Classic's one hour: `world.hearthstone.cooldownMs`), game ms left, ticked down by Game.step like
   * `potionCd` wherever the hero is; set when the stone is cast (zone.ts startInn). While it runs the group walks home (zone.ts
   * innLeg 'walk'). Added to v4 without a bump (v121).
   */
  hearthCd: number;
  /** Where the hero stands until it first reaches an inn, and its home meanwhile (`SaveV4.startBind`): its race's starting spot; null: the zone's inn. */
  startBind: [number, number] | null;
  /**
   * The timed buffs on the hero (sim/buffs.ts): the aura spell each consumable laid and the game ms it has left, ticked down by
   * Game.step like `potionCd` wherever the hero is, carried into every fight (combat/fight.ts). Added to v4 without a bump (2026-11-09).
   */
  buffs: PlayerBuff[];
  /** « Boire les élixirs en donjon »: the consumables carried are used as a dungeon or a raid starts, and kept from the nightly sale (sim/buffs.ts). Default on. */
  autoBuffs: boolean;
  /** The factions whose turn-in materials the hero sets aside at the level cap (sim/turnin.ts keptMaterial); a faction id once each. Default none: everything sells as before. */
  keepFor: string[];
  /** The rares killed, by monster id: how many times (sim/rares.ts). A zone's collection is every rare it lists. */
  rares: Record<string, number>;
  /** The rares away after a kill, by monster id: the game time (`Game.time`, ms) they are back; an entry at or under the time is up (sim/rares.ts; the save's `rareDown` is the ms left). */
  rareBack: Record<string, number>;
  /** The spawn points down, by zone id (sim/spawn-state.ts): the game time each killed monster or gathered node is up again, and the pools' standing members. The save's `spawnDown` is the ms left. */
  spawnBack: Record<string, ZoneSpawnBack>;
  /** The player's habit of random dungeons while online (sim/habit.ts): the game ms played in the zone or a dungeon, and in a dungeon; the offline catch-up's share of dungeons follows it. */
  awayHabit: DungeonHabit;
  /** The hero's honor (sim/honor.ts): this week's honorable kills and honor, the rank points, the best rank held, and last week's settle. */
  honor: HonorState;
  /** The hunter's tamed pet (sim/hunter-pet.ts), or null: the race's beast, at the hero's level. */
  hunterPet: HunterPetState | null;
  /** The order the player gave from the zone map (sim/zone/order.ts), or null: the route is what the hero does. Saved. */
  mapOrder: MapOrder | null;
  /** The hunter's stable (sim/hunter-pet.ts): the slots bought and the pets kept in them (at most `slots`). */
  stable: StableState;
  /** The battlegrounds' state (sim/bg/): the deserter's wait left, game ms. */
  bg: BgState;
  /** The non-repeatable Marks' turn-ins handed in (ids of `pvp.turnIns`; sim/quartermaster.ts). */
  marksDone: string[];
  /** The flight masters discovered (ids of `world.flights.nodes` of the hero's side; sim/flights.ts, sim/zone/route.ts): a zone's own are learned on arrival. */
  taxi: string[];
  /** The training dummy's archived tries, newest first, at most CONFIG.dummy.tries (sim/dummy.ts; saved since issue #69). */
  dummyTries: DummyTry[];
  /** The zones whose collection is complete (its purse and its faction's gift given, once each). */
  collections: string[];
  /** The achievements earned, by id: the stamp (wall-clock ms from the `clock` command; 0 when unknown) it was earned at (sim/achievements.ts). */
  achievements: Record<string, number>;
  /** The statistics, by id (sim/stats.ts STATS): counts, copper for the gold ones. */
  stats: Record<string, number>;
  /** The subzones discovered, by zone id: area ids (sim/explore.ts). */
  explored: Record<string, string[]>;
  /** The bosses killed, by instance id: how many times each, by boss index (the instance's `bosses`). */
  bossKills: Record<string, number[]>;
}

/** The hero's mount: none, the first (level 40), the epic one (level 60). */
export type MountTier = 0 | 1 | 2;

/** Someone in the hero's current group (zone or dungeon), the hero included. */
export interface Mate {
  name: string;
  cls: ClassId;
  /** Race id and gender: the hero's own, else from the name and the class (mateLook). */
  race: string;
  gender: Gender;
  role: Role;
  traits: Trait[];
  /** Traits the player has discovered. */
  known: Trait[];
  hp: number;
  mana: number;
  /**
   * The rage or energy of the fight under way, 0..100 (runtime, written by the zone fight each tick: sim/combat-party.ts
   * syncMates): a warrior's rage, a rogue's energy, a druid's in its form. Absent for a mana class and out of a fight.
   */
  power?: { kind: 'rage' | 'energy'; v: number };
  /**
   * A partner's own food and drink, in units (CONFIG.supplies.max of each at their level's tier, made full the first time they eat; road.ts
   * mateStock): they eat and drink by the hero's rules, from this stock, and the inn fills it again. Runtime, never saved (a resumed group starts full).
   */
  stock?: Record<MealKind, number>;
  /** The meal a partner has sat down to at this rest (road.ts mateEats), as the hero's `zone.meal`. Runtime, not saved. */
  meal?: Record<MealKind, { left: number; rate: number }>;
  /** A partner druid who drank at this rest: out of their form, they pay for it when it ends (zone.ts). Not saved. */
  drank?: boolean;
  /** A partner warlock's demon fell on the road and waits to be summoned again (pet.ts revivePet): as the zone's `demonGone` is for the hero. Not saved. */
  demonGone?: boolean;
  me?: boolean;
  /** A pet (sim/pet.ts): a hunter's beast or a warlock's demon, kept on `game.pets`, never in the group. */
  pet?: boolean;
  /** A warlock's demon: the creature it is (`npc:<entry>`, the posture's summon); a hunter's beast has none (its race's). */
  creature?: string;
  /** A hunter's pet: the creature it is (`npc:<entry>`, sim/hunter-pet.ts: tamed, the race's, or a stranger's by name hash). `creature` stays the demon's alone. */
  beast?: string;
  /** A pet's owner: the owner Mate's `name` ('Toi' for the hero). */
  owner?: string;
  guild?: boolean;
  /** A stranger's own guild, another than the hero's (sim/rivals.ts): shown as « <name> », and they can't be recruited. Runtime, as they are. */
  rivalGuild?: string;
  comp?: boolean;
  /**
   * A carry's level, shown with their trait, a guild member's own, or a dungeon stranger's (members.ts
   * strangerLevel: within the dungeon's range; the zone's strangers are at the hero's): it
   * weighs on the fights (their unit is built at it) and on the dungeon's XP (xpSplit).
   */
  level?: number;
  /** Zone partner met by invitation. */
  temp?: boolean;
  /** A partner called in for one group quest (« Chercher un groupe », sim/quest-group.ts): that quest's entry; they leave once it is over. Runtime, as `temp`. */
  forQuest?: number;
  /**
   * A zone partner's own quests left: one done with each quest the hero turns in, else on its own after
   * CONFIG.zone.encounter.questSteps steps together (`questSteps`, runtime like the partner).
   */
  questsLeft?: number;
  questSteps?: number;
  /** Zone partner affinity, becomes loyalty if recruited. */
  affinity?: number;
  /** Left the dungeon group. */
  gone?: boolean;
  /** The item templates they won in this run or outing (player.ts mateGets): they don't want another. */
  got?: string[];
  /**
   * What they wear: slot → item id of the world (sim/mate-gear.ts). Made the first time a fight needs it (ensureGear: a dungeon
   * stranger's level is only final by then), from their name, class, role, level and gear share; a stranger who wins an item and
   * is better for it wears it from the next fight. Runtime: not in the save.
   */
  gear?: Gear;
  /** Their mastery, 0..100 (runtime, from the member's or the name's: sim/mastery.ts). */
  mastery?: number;
}

/** A timed buff on the hero: the aura spell it lays (World.buffs, `aura`) and the game ms left. */
export interface PlayerBuff {
  spell: number;
  left: number;
}

export interface Settings {
  autoAccept: boolean;
  /** Replaces the `autoRoll` flag of before (2026-10-23): sanitizeV4 maps an old `true` to 'fair', else 'manual'. */
  rollPolicy: RollPolicy;
  invitePolicy: InvitePolicy;
  /**
   * « Recrutement »: `manual` the player clicks « Inviter » (a run's summary, a road partner who leaves); `good` the
   * teammates whose good trait has been found out and who showed no bad one join by themselves; `all` everyone the
   * roster can take (RecruitPolicy).
   */
  recruitPolicy: RecruitPolicy;
  /** The innkeeper's window opens each night; off, only when the night's restock fell short. */
  innShop: boolean;
  /** « Voyager automatiquement vers la meilleure zone »: the hero changes zone by themselves, where the planner finds the work pays best (zone/plan.ts). Off for a new hero (the owner, 2026-12-16): the world map's hint recommends it. */
  autoTravel: boolean;
  /** « Préférer ma liste de souhaits »: the random dungeon is one that drops a wished item, when there is one (queue.ts propose). */
  wishFirst: boolean;
  /** « Ramassage »: what the hero takes of a loot window when its time is up (sim/loot-window.ts settleLoot). */
  lootPolicy: LootPolicy;
  /** « Apprendre automatiquement » : the night's errands buy every spell rank the hero can learn, as far as the gold goes (trainer.ts autoTrain). */
  autoTrain: boolean;
  /** « Donjons en mon absence »: a share of the absence's time is played in random dungeons (sim/offline.ts, CONFIG.offline.dungeons). */
  awayDungeons: boolean;
  /** « Masquer hors ligne »: the guild window lists only the members who are online. */
  hideOffline: boolean;
}

/** A new hero's options. */
/** What the last weekly settle said (`standing` 0: none; `was`: the rank before it). */
export interface HonorLast {
  week: string;
  kills: number;
  points: number;
  standing: number;
  earned: number;
  decay: number;
  was: number;
}

/** The hero's battleground state: the ms left of the wait a deserter serves before queueing again (0: none). */
export interface BgState {
  deserterMs: number;
}

/** A tamed beast: the creature (`npc:<entry>`, one with `tame`), its own level and its fraction of the XP of the next level, in [0, 1). */
export interface HunterPetState {
  creature: string;
  level: number;
  xp: number;
}

/** The pet stable: the slots bought (0 to CONFIG.pet.stable.slots) and the pets kept, each with its own level and XP. */
export interface StableState {
  slots: number;
  pets: HunterPetState[];
}

/** The hero's honor: the current week's kills and honor, the rank points, the best rank (0 to 14) and the last settle. */
export interface HonorState {
  week: string;
  kills: number;
  points: number;
  rp: number;
  best: number;
  last: HonorLast | null;
}

/** The online time the player spent in the zone or a (non-raid) dungeon, and in a dungeon, in game ms (sim/habit.ts; forgets slowly). */
export interface DungeonHabit {
  playMs: number;
  dungeonMs: number;
}

/** One archived try of the Town's training dummy (sim/dummy.ts): what the meter said when it was shelved, with the hero's setup at the time. */
export interface DummyTry {
  /** The try's number, from 1 (counted on from the saved ones). */
  n: number;
  role: Role;
  /** The spec's name (« Armes », « Ombre »…). */
  spec: string;
  /** The dummy's actual level. */
  level: number;
  /** The dummy was the boss setting. */
  boss: boolean;
  /** The hero's active time, game ms. */
  ms: number;
  dealt: number;
  /** dealt / ms × 1000. */
  dps: number;
  /** The hero's gear score (role's) when the try began. */
  gs: number;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = { autoAccept: false, rollPolicy: 'manual', invitePolicy: 'manual', recruitPolicy: 'manual', innShop: false, autoTravel: false, wishFirst: false, lootPolicy: 'all', autoTrain: true, awayDungeons: true, hideOffline: false };
