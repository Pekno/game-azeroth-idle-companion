import type { ClassId, Hand, ItemKind, Role, SlotKey, Trait } from '../../sim/types.ts';
import type { School } from './spells.ts';
import type { ClassDef } from './classes.ts';
import type { ProfessionId } from './gathering.ts';
import type { FactionDef, HeroDefaults, RaceDef } from './races.ts';

export interface ItemBase {
  kind: ItemKind;
  name: string;
  slot: SlotKey;
  /** Weapons: the grip (one hand when missing). */
  hand?: Hand;
  slotLabel: string;
  typeLabel: string;
  use: ClassId[];
  /** Weapon damage factor (1 one-hand, 1.6 two-hand). */
  weapon?: number;
  /** Weapon speed in seconds (2.4 one-hand, 3.2 two-hand when missing); the damage follows, so the DPS doesn't change. */
  speed?: number;
  /**
   * Armor: the slot's share of a chest of its type (`typeLabel`: Tissu, Cuir, Mailles), a shield's on
   * the shield curve (CONFIG.scale.item.armor).
   */
  armor?: number;
  /** A wand base's schools; each procedural wand takes one from its name's hash. */
  schools?: School[];
  stats: string[];
}

export interface AbilityDef {
  name: string;
  desc: string;
}

/**
 * A food or a drink the innkeeper sells from that hero level on (the genre's vendor tiers), or a healing or mana potion of
 * Classic's lines from that level on (the merchant sells the `sold` ones; the others come from loot and Alchemy).
 */
export interface SupplyTier {
  level: number;
  name: string;
  /** Copper each. Missing: CONFIG.scale.supplyPrice at the tier's level (a potion always has its own). */
  price?: number;
  /**
   * Points one restores (life for a food or a healing potion, mana for a drink or a mana potion; for a potion the least it
   * restores, `healMax` the most). Missing: CONFIG.scale.supplyHeal at the tier's level (a potion always has its own).
   */
  heal?: number;
  /** Over how many seconds (the genre's 18 to 30). Missing: CONFIG.scale.supplySeconds at the tier's level. A potion is instant: none. */
  seconds?: number;
  /** A potion: the most it restores (it rolls in `heal`..`healMax`, as the client's tooltip says « 70 to 90 »). */
  healMax?: number;
  /** A potion: the cooldown it starts, in game ms, shared by every potion (the items' category cooldown: 2 min). */
  cooldownMs?: number;
  /**
   * A potion the Town's merchant sells (issue #27): a vendor of the dump sells it without limit (maxcount 0, no condition, no
   * reputation or rank asked), the rule of the merchant's bags and reagents. Missing: looted or crafted only.
   */
  sold?: true;
  /**
   * The world item it is (`item:4540`, `item:118`): its icon; for a potion, the looted ones of the line that go to the
   * stack too. Every tier has one (the validation's).
   */
  item?: string;
}

/** What the Town's general goods vendor sells (the dump's npc_vendor and npc_vendor_template). */
export interface MerchantGoods {
  /** The bags (items of the world of kind `bag`) with their price in copper each, fewest cells first, then cheapest. */
  bags: Array<{ item: string; price: number }>;
  /**
   * The crafting reagents and tools a vendor of the dump sells without limit (maxcount 0, no reputation asked): thread, dyes, flux, salt,
   * vials, wood, rods, seeds. `price` in copper for `count` of them (the dump's BuyCount; absent: 1). Only the ones a kept recipe needs.
   */
  reagents: Array<{ item: string; price: number; count?: number }>;
  /** Recipes (items of class 9) the ordinary vendors sell, no reputation asked, whose recipe survived the closure; `limited`: only a few in stock in the dump. */
  recipes: Array<{ item: string; recipe: string; price: number; limited?: true }>;
}

/** Teammate speech. `{who}`, `{item}`, `{cls}`, `{n}` are filled in by the engine. */
export interface Barks {
  guildChat: string[];
  wipe: string[];
  thanks: string[];
  needUnusable: string[];
  needNotUpgrade: string[];
  needTooMany: string;
  ninjaReactions: string[];
  ninjaBrag: string;
  zoneNinjaComplaint: string;
  leeroyZone: string;
  leeroyPull: string;
  leeroyWin: string;
  afk: string;
  gearShame: string;
  partnerLeaves: string;
  quitterLeaves: string;
  kickGood: string;
  guildNeeded: string;
  recruitDecline: string;
  /** A stranger refusing a proposal for the hero's gear (« gs ? »). */
  gsRefusal: string[];
  /**
   * A stranger who inspected a hero queued off-spec, and the same after a wipe (`{spec}` the hero's spec name, `{role}`
   * the seat's noun): they blame the hero and cost the group's patience.
   */
  offSpec: string[];
  offSpecWipe: string[];
  /** A member or a friend whose loyalty falls low (CONFIG.guild.warnBelowLoyalty): the hero's name is talked about. */
  loyaltyWarn: string[];
  /** The line said the first time a tag acts or shows (`{who}` the person), by tag: the 17 tags of the hash (sim/mastery.ts). */
  tagFound: Partial<Record<Trait, string>>;
  /** A tryharder who leaves after a wipe, a ragequitter who loses a roll they Needed, a toxic one at a wipe (`{who}` is the speaker's name in the chat). */
  tryhardLeaves: string[];
  ragequitLeaves: string[];
  toxicWipe: string[];
}

/** What the game brings itself (src/content/base.json): the classes, the races, the names and the barks. */
export interface Base {
  hero: HeroDefaults;
  races: RaceDef[];
  /** The character races that staff towns without being playable (the goblin), baked like the playable races: sheets by role × race × gender. */
  npcRaces: NpcRaceDef[];
  /** Every race belongs to one of them. */
  factions: FactionDef[];
  guildDefaultName: string;
  /** The guilds of the world's other players, by faction id and the biggest first (sim/rivals.ts). */
  rivalGuilds: Record<string, string[]>;
  /** The login screen's fake account (ui/login.ts): the name typed into the client's account frame. */
  glue: { account: string };
  classes: Record<ClassId, ClassDef>;
  roleClasses: Record<Role, ClassId[]>;
  /**
   * The syllables of the players' names, end to end: start + middle + end, or start + middle + middle + end (sim/names.ts). A
   * middle is exactly a consonant and a vowel, which, with validate.ts's other rules, makes every name glue one way only.
   */
  playerNames: { start: string[]; middle: string[]; end: string[] };
  /** The class most likely to roll Need on everything. */
  ninjaClass: ClassId;
  leeroyName: string;
  traits: Record<Trait, string>;
  /** One short line a tag, what it does (the guild window's profile): the numbers it quotes are CONFIG.tags.rules'. */
  tagLines: Record<Trait, string>;
  itemBases: ItemBase[];
  equipEffects: string[];
  /** Last action bar slot of every class. */
  restAbility: AbilityDef;
  barks: Barks;
  /**
   * What a person says of their own mastery, by band (CONFIG.mastery.bands: débutant, moyen, correct, bon, excellent): five lists of
   * French first-person phrases, gender-neutral, never a number (sim/mastery.ts claimPhrase picks one by the name's hash).
   */
  claims: string[][];
  /** The flyers' French words by taxi creature id (`npc:<entry>`, the same ids as the world's `flyers`). */
  flyerNames: Record<string, FlyerNames>;
  /** The French names of the minions a class summons as pets (creature id `npc:<entry>` → « Diablotin »). */
  minionNames: Record<string, string>;
  /** The game objects the game draws, by role: their GameObjectDisplayInfo ids (the road chest: Classic's TreasureChest01). */
  objectDisplays: ObjectDisplays;
  /**
   * The Town's training dummy (sim/dummy.ts): the dump's « Combat Dummy » (creature 1921, also worn by « Practice Dummy » 5652)
   * and its CreatureDisplayInfo, 3019, the client's `creature/object/woodendummy.m2`, baked as a creature sheet.
   */
  dummy: DummyDef;
  /** The professions' French names and the name of their cast (the cast bar), by id. (`professions` is the world's list.) */
  professionNames: Record<ProfessionId, { name: string; cast: string }>;
  /** The four ranks' French names: Apprenti, Compagnon, Expert, Artisan. */
  professionRanks: string[];
}

/** A character race that is not playable (base.json `npcRaces`). */
export interface NpcRaceDef {
  id: string;
  name: string;
}

/** The roles of the game objects drawn from a baked sheet. */
export interface ObjectDisplays {
  chest: number;
}

/** The Town's training dummy: its English name (Classic's), the CreatureDisplayInfo id it wears and its CreatureType (9, Mechanical). */
export interface DummyDef {
  name: string;
  display: number;
  ctype: number;
}

/** What the game calls a flyer: `name` in the chat (« à dos de gryphon »), `masters` in its flight master's title (« Maître des gryphons »). */
export interface FlyerNames {
  name: string;
  masters: string;
}

/** A flight path's creature in the world (the taxi node's MountCreatureID): its dump name and its model. */
export interface WorldFlyer {
  id: string;
  name: string;
  display: number;
}
