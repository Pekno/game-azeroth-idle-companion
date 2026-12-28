import type { CraftSkillId, ProfessionId, TotemElement } from '../content/types.ts';
import type { CalendarSave, ContactSave, CraftEntry, CraftOrder, DummyTry, BgState, DungeonHabit, FormBars, HonorState, HunterPetState, StableState, FormerSave, Gender, Item, LootRule, MealKind, MemberSave, MountTier, RaidLock, Role, Settings, SlotKey, SupplyKind, TripKind } from '../sim/types.ts';
import type { ZoneSpawnDown } from '../sim/spawn-state.ts';
import type { PvpEnemy } from '../sim/pvp.ts';
import type { NodeKind } from '../sim/zone.ts';
import type { MapOrder, OutingGoal, TravelRoute } from '../sim/zone/types.ts';

/*
 * Save format. Bump SAVE_VERSION and SAVE_KEY whenever the shape changes,
 * and add a migration in migrate.ts. Old keys are never deleted, so the
 * single-file prototype (which reads v2) keeps working side by side.
 *
 * Since v5 the save is a roster of heroes (RosterV5). A hero is still a SaveV4 to the sim: roster.ts joins a hero with the
 * fields their faction shares (the guild, the finder reputation) and splits them back.
 *
 * The keys took the game's name in 2026-11 (issue #89): a roster under the working name's key (LEGACY_KEYS.v5) is read when the new one
 * is absent and written under SAVE_KEY from then on. The legacy keys keep the working name: it is the name the old saves are stored under.
 */

export const SAVE_VERSION = 5;
export const SAVE_KEY = 'azeroth-idle-v5';
export const LEGACY_KEYS = { v5: 'groupe-aleatoire-v5', v4: 'groupe-aleatoire-v4', v3: 'groupe-aleatoire-v3', v2: 'groupe-aleatoire-v2', v1: 'groupe-aleatoire-v1' } as const;

/**
 * v5 keeps every hero of the browser under one key. The guild and the finder reputation belong to a faction
 * (`sides`, by the content's faction id of the hero's race: 'alliance', 'horde'), shared by its heroes; everything else
 * stays with the hero (`chars`, in the order they were made). A side outlives its last hero: deleting them keeps the guild.
 */
export interface RosterV5 {
  v: 5;
  chars: CharSave[];
  sides: Partial<Record<string, SideSave>>;
  /** The id of the hero who was in the world when the page was left (the character select opens on them); null: none yet. */
  last: string | null;
  /** When the roster was last written (wall-clock ms, 0: unknown): the absence of `last` is measured from it (sim/offline.ts). */
  savedAt: number;
  /**
   * The game version whose notes the player last read (`X.Y.Z`, ui/changelog.ts): the character select shows the ones after it
   * (ui/notes.ts). Missing on a roster from before the notes. A build before v0.177.0 wrote the number NN of its `vNN`: it is
   * read as `0.NN.0` (sanitizeRoster). Added without a version bump, like the rest of v4.
   */
  notesSeen?: string;
  /**
   * The tutorial tips the player has met (ids of save/sanitize/tips.ts, TIP_IDS order): seen once per player, not per hero. Missing
   * on a roster from before the tips: sanitizeRoster seeds it from what its heroes' saves prove. Added to v5 without a version bump.
   */
  tipsSeen?: string[];
  /** The player switched the lessons off (Aide's box). Added to v5 without a version bump. */
  tipsOff?: boolean;
}

/** What the heroes of one faction share: their guild and the finder reputation (`rep`, 0..100). */
export interface SideSave {
  guild: SaveV4['guild'];
  rep: number;
  /** How many people the faction has met (sim/names.ts): the next one's name. Added without a version bump, like the rest of v4. */
  namesMet: number;
}

/** One hero of the roster: a SaveV4 without the fields of their side. `id` is stable and unique in the roster (roster.ts freeId). */
export type CharSave = Omit<SaveV4, 'v' | 'guild' | 'rep' | 'namesMet'> & { id: string };

/** v4 adds the hero chosen at character creation. A missing save means the creation screen. */
export interface SaveV4 {
  v: 4;
  name: string;
  /** Race id of the content. */
  race: string;
  /**
   * Chosen at creation. Added to v4 without a version bump, like `zone`: older v4 saves lack it
   * and sanitizeV4 makes them 'm' (nothing was live yet).
   */
  gender: Gender;
  /** Class id of the content. */
  cls: string;
  level: number;
  /**
   * The hero's mastery (sim/mastery.ts), 0..100, two decimals. Added to v4 without a version bump (2026-11-06); sanitizeV4 makes
   * a missing or junk one CONFIG.mastery.start.
   */
  mastery: number;
  /**
   * The hero's JcJ Maîtrise (sim/mastery.ts), 0..100, two decimals. Added to v4 without a version bump (2026-12-04, issue #238); sanitizeV4
   * makes a missing or junk one CONFIG.mastery.start. The members' `pvpMastery` and `insightPvp` (MemberSave), the former members'
   * `insightPvp` (FormerSave) and a training's `kind` (`train.kind`, 'pvp' only) came with it the same way.
   */
  pvpMastery: number;
  xp: number;
  gold: number;
  rep: number;
  runs: number;
  autoEquip: boolean;
  /** Remaining deserter debuff in game ms (v2 stored a wall-clock deadline). */
  deserterMs: number;
  companion: string | null;
  bag: Item[];
  /**
   * The bags worn beside the backpack, in slot order (CONFIG.bags.slots entries, null for an empty slot): each adds its cells
   * (`Item.slots`) to the room for `bag`'s items (sim/bags.ts). Added to v4 without a version bump like the fields around it
   * (2026-11-02, nothing is live); sanitizeV4 keeps exactly CONFIG.bags.slots entries, each an item of kind `bag` with its
   * cells or null, and caps `bag` at the backpack's cells plus theirs; createPlayer keeps the bags of the world. A save
   * without it wears none.
   */
  bags?: Array<Item | null>;
  equipment: Partial<Record<SlotKey, Item>>;
  /**
   * The guild. `founded`, `tier` and `places` (Phase E: the charter, the roster tiers, the places in a dungeon group)
   * were added to v4 without a version bump (2026-10-23, nothing is live): sanitizeV4 treats a save with members as
   * founded, gives it the smallest tier that holds them, and one place. Members gained `gs`, `xp` and `traits` the same day.
   * The raid's loot rule (`lootRule`, DKP by default) and the members' `dkp` came with the weekly raid, the same way;
   * the members' `pace` (how much they play: 1 when missing) with the guild's own life (2026-10-24).
   * The mastery rework (2026-11-06) added the members' `mastery`, `known` and `train` (MemberSave), and the guild's `renown`
   * (0..CONFIG.guild.renown.max, 0 when missing; points kept to the hundredth, the whole part is what the player reads), `contacts` and `applicants` (ContactSave, at most CONFIG.guild.contacts.max and
   * CONFIG.guild.applicants.max, none a member) and `applicantsIn` (game ms to the next applicants).
   * `former` (2026-11-15, no version bump): the former members (FormerSave, newest first, CONFIG.guild.former.max at most, unique,
   * none a member, a contact or an applicant); a member's `note` (MemberSave, 31 characters at most) came with it.
   */
  guild: {
    name: string; founded: boolean; tier: number; places: number; members: MemberSave[]; lootRule: LootRule;
    renown: number; contacts: ContactSave[]; applicants: ContactSave[]; applicantsIn: number; kickHeat?: number; former?: FormerSave[];
    foundedWeek?: string; raidFirsts?: Record<string, string>; poachIn?: number; courtship?: { name: string; by: string; left: number; talked?: true } | null;
  };
  /** How many people the faction has met (sim/names.ts). Added to v4 without a version bump; missing, 0: a name a roster member has is passed over. */
  namesMet: number;
  /**
   * Zone id (world map). Added to v4 without a version bump: older v4
   * saves simply lack them, and sanitizeV4 fills them in (nothing was live yet).
   */
  zone: string;
  /** v120: the quests done, by dump entry (`quest:<entry>`), sorted, once each. Replaces the zone pointer `zoneQuests` of earlier v4 saves (dropped on load). */
  questsDone: number[];
  /** v120: the quests given up (dump entries, in give-up order): they come back once the rest of their zone's are done. Replaces `zoneFailed`. */
  questsGiven: number[];
  /** v121: the quests put off for want of room in the bag or of gold when their offer ran out (dump entries, in order): they come back once there is room (sim/quest-items.ts). Added without a version bump; missing: none. */
  questsLater: number[];
  /** v121: the progress of the quests taken and not finished (kills, uses, places, ambushes by goal), by quest entry: it goes on from one outing to the next (the items are in the bag). Added without a version bump; missing: none. */
  questGot: Record<string, number[]>;
  /** v121: the hero's level when each quest in `questsGiven` was given up, by quest entry: it comes back only once they have gained a level since. Added without a version bump; missing: back at once. */
  questsGaveAt: Record<string, number>;
  /** The player's choice on a quest, by quest entry: `skip` (never offered by itself) or `take` (offered even if grey). Added without a version bump; missing: none. */
  questChoice: Record<string, 'skip' | 'take'>;
  /**
   * The food and drink carried, what the inn restocks, and the return when
   * they run out. Added to v4 without a version bump, like `zone` (the owner, 2026-10-22: nothing is
   * live yet); sanitizeV4 fills them in.
   */
  /** The outing's goal, the share of wear that sends the hero home (0: off) and when each rare was last seen (game ms). Added to v4 without a bump (#481); sanitizeGoal fills them in. */
  outingGoal: OutingGoal;
  wornBelow: number;
  rareSeen: Record<string, number>;
  supplies: Record<SupplyKind, number>;
  restock: Record<SupplyKind, number>;
  /**
   * The tier of the food, drink and potions carried (its level; 0: the tier of the hero's level) and what the night's restock
   * buys (a tier's level; 0: « Toujours la meilleure »), one tier of each carried at a time. Added to v4 without a version bump
   * like the fields around them (2026-10-24, nothing is live); sanitizeV4 keeps whole levels of the content's tiers, else 0.
   * `potion` (the healing potions, 2026-11-02) came after: a save without it has 0 potions, the default restock, the best tier.
   */
  supplyLevel: Record<SupplyKind, number>;
  supplyPick: Record<SupplyKind, number>;
  hearthWhenOut: boolean;
  /**
   * The return when the bag is full (items in it stack: `Item.count`). Added to v4 without a version bump
   * too (2026-10-23, nothing is live); sanitizeV4 fills it in.
   */
  hearthWhenFull: boolean;
  /**
   * The Forge's repair each night at the Town (items carry their durability, `Item.dur`). Added to v4 without a version
   * bump like the fields above (2026-10-23, nothing is live); sanitizeV4 fills it in (off: the owner, 2026-11-16).
   */
  autoRepair: boolean;
  /**
   * « Acheter chaque nuit un plus grand sac » (issues #27, #67, 2026-11-16): added to v4 without a version bump like the fields
   * above; sanitizeV4 fills it in (on).
   */
  autoBag: boolean;
  /**
   * The player's options: automatic rolls and proposals, the invitation policy, the innkeeper's window every night,
   * the travel when the zone is outgrown. Session-only until 2026-10-23; added to v4 without a version bump like the
   * fields above (nothing is live); sanitizeV4 fills in the defaults (DEFAULT_SETTINGS). The same day `rollPolicy`
   * (manual, fair, aggressive) replaced the `autoRoll` flag: sanitizeV4 maps an old `autoRoll: true` to 'fair'.
   * `lootPolicy` (« Ramassage »: all, keep, manual) came with the loot window (2026-10-24, no bump): 'all' when missing.
   * `recruitPolicy` (« Recrutement »: manual, good, all) came with the Aventure window (2026-10-25, no bump): 'manual'
   * when missing.
   */
  settings: Settings;
  /**
   * The wishlist (item template ids, CONFIG.wishlist.max at most) and, in `settings`, « Préférer ma liste de souhaits »
   * (`wishFirst`): the endgame's first pillar, added to v4 without a version bump like the fields above (2026-10-23,
   * nothing is live); sanitizeV4 keeps the ids the content knows, once each.
   */
  wishlist: string[];
  /**
   * The zones' reputation factions (points by faction id), the tabards bought and the one worn, the potions carried, the
   * factions' blue items bought (inert since 2026-11-08), and the mount (0, 1, 2): the endgame's second and fourth pillars, added to v4 without a
   * version bump like the fields above (2026-10-23, nothing is live); sanitizeV4 fills them in and drops bad values.
   */
  reputations: Record<string, number>;
  tabards: string[];
  tabard: string | null;
  potions: Record<string, number>;
  factionItems: string[];
  /** The raids the hero is attuned to (CONFIG.reputation.attune), added to v4 without a bump (2026-11-08). */
  attuned: string[];
  mount: MountTier;
  /**
   * The raids' weekly lockouts (by raid id: the week, the bosses down, whether the week's attempt is over) and the
   * hero's DKP: the endgame's third pillar, added to v4 without a version bump like the fields above (2026-10-23,
   * nothing is live); sanitizeV4 fills them in and drops bad values.
   */
  raidLocks: Record<string, RaidLock>;
  /** The guild calendar (Player.calendar, sim/calendar.ts), added to v4 without a version bump (2026-11-30, issue #7). sanitizeV4 keeps well-formed events. Missing: none. */
  calendar: CalendarSave;
  dkp: number;
  /**
   * The loot history (newest first, CONFIG.loot.logMax at most) and how many outings and runs were started (`trips`):
   * the Aventure window's « Butin » tab, grouped by outing or run, added to v4 without a version bump like the fields
   * above (2026-10-28, nothing is live). An entry has no time (the game clock restarts each session); sanitizeV4 keeps
   * the items as the others, a `trip` that is a whole number, a known `kind` and, when the content is given, a `place`
   * that is the world's own zone, dungeon or raid; `trips` is a whole number, at least the highest `trip` kept.
   */
  lootLog: LootEntrySave[];
  trips: number;
  /**
   * The achievements earned (by id, with the wall-clock ms it was earned at, 0 unknown), the statistics (by id, whole counts,
   * copper for the gold ones), the subzones discovered (by zone id: area ids) and the bosses killed (by instance id: counts by
   * boss index): the achievements window (sim/achievements.ts, stats.ts, explore.ts), added to v4 without a version bump
   * like the fields above (2026-10-28, nothing is live). sanitizeV4 keeps the content's own ids, whole numbers ≥ 0, each
   * area once, at most an instance's bosses; a save without them starts with none (a save that already meets some
   * achievements is granted them quietly at load, stamp 0).
   */
  achievements: Record<string, number>;
  stats: Record<string, number>;
  explored: Record<string, string[]>;
  bossKills: Record<string, number[]>;
  /**
   * The hero's spec (one of their class's roles; the class's solo style when missing or not theirs) and how many times they
   * changed it at the trainer (a whole number ≥ 0): both added to v4 without a version bump like the fields above
   * (2026-10-27, nothing is live); sanitizeV4 keeps a known role and a whole count, createPlayer checks the role against the class.
   */
  role: Role;
  respecs: number;
  /**
   * The gathering professions learned (by id: the skill points, and `max`, the rank's cap: 75, 150, 225 or 300), at most
   * CONFIG.professions.max: added to v4 without a version bump like the fields above (2026-11-02, nothing is live).
   * sanitizeV4 keeps the known ids, a whole `skill` 1..300 and a `max` that is one of the caps and at least the skill.
   */
  professions: Partial<Record<ProfessionId, { skill: number; max: number }>>;
  /**
   * The crafting professions (by id: the skill points, `max` the rank's cap, `spec` the specialization spell or null), the recipes learned (ids of the world's
   * recipes, the `start` ones aside), their cooldowns left (game ms) and the queue waiting for the Town: added to v4 without a version bump like the fields above
   * (2026-11-09, nothing is live). sanitizeV4 keeps the known crafts (at most CONFIG.professions.max with the gatherers), a skill 1..300, a cap, a whole spec; createPlayer
   * drops what the world and the hero's crafts do not hold.
   */
  crafts: Partial<Record<CraftSkillId, { skill: number; max: number; spec: number | null }>>;
  recipes: string[];
  craftCds: Record<string, number>;
  craftQueue: CraftEntry[];
  /** The orders placed with guild crafters, the recipes followed and the last order's number (Player.craftOrders, orderWants, orderSeq; issue #2, no bump): sanitizeArtisans. Missing: none, none, 0. */
  craftOrders: CraftOrder[];
  orderWants: string[];
  orderSeq: number;
  /**
   * The spells the hero knows (spell ids of the world), `bar` their rotation bar (up to ten line names, null for an empty
   * slot; null: the spec's default rotation) and, in `settings`, `autoTrain`: added to v4 without a version bump like the
   * fields above (2026-10-31, nothing is live). `spells` null is a save that lists none (an old one): createPlayer teaches
   * the class's start and every rank up to the hero's level, for free. sanitizeV4 keeps whole ids and known-shaped lines;
   * createPlayer drops the ids and lines the class lacks.
   */
  spells: number[] | null;
  bar: Array<string | null> | null;
  /** The bars arranged in a form (Player.formBars), each like `bar`; added to v4 without a bump (2026-11-05). */
  formBars: FormBars;
  /**
   * The rares killed (kills by monster id), the time left before each killed rare is back (game ms, so a reload changes
   * nothing and no clock is read), and the zones whose collection is complete: the endgame's fifth pillar (sim/rares.ts),
   * added to v4 without a version bump like the fields above (2026-10-24, nothing is live); sanitizeV4 fills them in
   * (whole counts ≥ 1, whole ms > 0, ids once each, the content's own rares and zones when it is given).
   */
  rares: Record<string, number>;
  rareDown: Record<string, number>;
  /**
   * The zone's spawn points still down (#499): per zone id, the monsters `m` (`[point index, game ms left, the set alternative that comes back]`), the nodes
   * `n` (`[index, ms left]`) and the standing members of its pools with a limit `p` (pool index → point indexes). Added to v4 without a bump
   * (nothing is live); sanitizeV4 checks the indexes against the zone's points (sanitize/spawns.ts).
   */
  spawnDown: Record<string, ZoneSpawnDown>;
  collections: string[];
  /**
   * The class's posture (null: automatic, a line name: pinned, 'none': none) and the cooldowns out of fights (game ms left by
   * spell id, ticked down by Game.step): added to v4 without a version bump like the fields above (2026-11-01, nothing is live).
   * sanitizeV4 keeps a string of at most 60 characters or null, and whole ms > 0 by whole spell id; createPlayer drops what the
   * class and the world lack (a posture that is not a line of the class's posture, a spell the world lacks).
   */
  posture: string | null;
  /**
   * The shaman's totem of each element (sim/totems.ts; no entry: automatic, a line name: pinned, 'none': none), added to v4 without
   * a version bump like the fields above (2026-11-03, nothing is live). sanitizeV4 keeps the four element keys with a string of 1 to
   * 60 characters; createPlayer drops what is not a line the class lists under that element.
   */
  totems: Partial<Record<TotemElement, string>>;
  /**
   * The rogue's poison of each hand (sim/poisons.ts; no entry: automatic, a line name: pinned, 'none': nothing), added to v4 without
   * a version bump (2026-11-08, nothing is live). sanitizeV4 keeps the two hand keys (`main`, `off`) with a string of 1 to 60
   * characters; createPlayer drops what is not a poison line of the class.
   */
  poisons: Partial<Record<'main' | 'off', string>>;
  spellCds: Record<number, number>;
  /**
   * The healing potions' shared cooldown, game ms left (Player.potionCd, ticked down by Game.step), added to v4 without a
   * version bump (2026-11-02). sanitizeV4 keeps whole ms in 0..the cooldown's longest (a day); missing: 0 (ready).
   */
  potionCd: number;
  /**
   * The Hearthstone's cooldown, game ms left (Player.hearthCd, ticked down by Game.step), added to v4 without a version bump (v121).
   * sanitizeV4 keeps whole ms in 0..a day; missing: 0 (ready).
   */
  hearthCd: number;
  /**
   * Where a new hero stands, `[x, y]` in yards, until it first stands at an inn: its race's starting spot (`hero.startAt`), which is also its home (Classic binds a
   * character's Hearthstone to its starting location). Written by `newSave`, cleared at the first inn or in another zone (sim/zone/walk.ts), added to v4 without a
   * version bump (2026-12-08). sanitizeV4 keeps a pair of finite numbers within 20,000 yards, whole; missing: none (an old save: the inn).
   */
  startBind?: [number, number] | null;
  /**
   * The timed buffs on the hero (sim/buffs.ts), the aura spell of each consumable used and the game ms it has left (Player.buffs, ticked down by
   * Game.step), added to v4 without a version bump (2026-11-09). sanitizeV4 keeps up to 16 entries of a whole spell id with 1 ms to 4 h left;
   * createPlayer drops the ones whose aura is not a buff of the world. Missing: none.
   */
  buffs: Array<{ spell: number; left: number }>;
  /** « Boire les élixirs en donjon » (Player.autoBuffs), added to v4 without a version bump (2026-11-09). Missing: on. */
  autoBuffs: boolean;
  /** The factions whose turn-in materials the hero keeps at the cap (Player.keepFor, sim/turnin.ts), added to v4 without a version bump (2026-11-09). sanitizeV4 keeps up to 16 distinct non-empty ids; createPlayer drops those that are no faction of the world. Missing: none. */
  keepFor: string[];
  /**
   * The training dummy's archived tries, newest first (Player.dummyTries, sim/dummy.ts), added to v4 without a version bump (2026-11-15, issue #69).
   * sanitizeV4 keeps at most CONFIG.dummy.tries well-formed tries (a known role, finite numbers ≥ 0, distinct numbers, newest first). Missing: none.
   */
  dummyTries: DummyTry[];
  /**
   * The player's habit of random dungeons while online (Player.awayHabit, sim/habit.ts): the game ms played in the zone or in a
   * non-raid dungeon, and in a dungeon; the offline catch-up spends that share of the absence in dungeons. Added to v4 without a
   * version bump (2026-11-13, issue #11); sanitizeV4 keeps whole ms ≥ 0 with dungeonMs ≤ playMs (30 days at most). Missing: no history.
   */
  awayHabit: DungeonHabit;
  /**
   * The hero's honor (Player.honor, sim/honor.ts), added to v4 without a version bump (issue #239): this week's id, kills and honor,
   * the rank points, the best rank and the last settle. sanitizeV4 keeps whole numbers ≥ 0 (best 0 to 14). Missing: zeros and no last week.
   */
  honor: HonorState;
  /**
   * The hunter's tamed pet (Player.hunterPet, sim/hunter-pet.ts), added to v4 without a version bump (issue #225): the creature, its level
   * and its fraction of the next level's XP. sanitizeV4 keeps a creature with `tame` (when the content is given), a whole level 1 to 60 and
   * an `xp` in [0, 1); anything else is null. Missing or null: the race's beast, at the hero's level.
   */
  hunterPet: HunterPetState | null;
  /**
   * The order the player gave from the zone map (Player.mapOrder, sim/zone/order.ts), added to v4 without a version bump (issue #500): kind, zone, place,
   * and the quest, monster, point or town it is for, with the deaths since it was given. sanitizeMapOrder keeps a valid one; anything else is null (none).
   */
  mapOrder: MapOrder | null;
  /**
   * The hunter's stable (Player.stable, sim/hunter-pet.ts), added to v4 without a version bump (issue #225): the slots bought (0 to CONFIG.pet.stable.slots)
   * and the pets kept in them (at most `slots`, each a creature with `tame`, a level and an xp as `hunterPet`). Missing or bad: no slot, no pet.
   */
  stable: StableState;
  /**
   * The battlegrounds' state (Player.bg, sim/bg/), added to v4 without a version bump (issue #240): the deserter's wait left, in game ms.
   * sanitizeV4 keeps a number from 0 to CONFIG.bg.deserterMs, else 0. A save written mid-match holds the full wait. Missing: 0.
   */
  bg: BgState;
  /**
   * The Marks' non-repeatable turn-ins handed in (Player.marksDone, sim/quartermaster.ts), ids of `pvp.turnIns`, added to v4 without a version bump (issue #243).
   * sanitizeV4 keeps unique strings (50 at most; with content, only the world's ids). Missing: none.
   */
  marksDone: string[];
  /**
   * The flight masters the hero has discovered (Player.taxi, sim/flights.ts), ids of `world.flights.nodes` of the hero's side, added to v4 without a version bump (issue #326, #339 step 2).
   * sanitizeV4 keeps unique strings (80 at most; with content, only the world's nodes). Missing: none (createPlayer then gives the current zone's masters).
   */
  taxi: string[];
  /**
   * The talent ranks (Player.talents, sim/talents.ts), by talent id, added to v4 without a version bump (2026-11-13, issue #1). sanitizeV4 keeps integer ids
   * with a rank 1..5 (the keys in order); createPlayer drops the ids that are not the class's and keeps `{}` when the set is not a legal spending for the level.
   * Missing: none.
   */
  talents: Record<number, number>;
  /**
   * The outing under way (sim/resume.ts), so a reload goes on from where the group stood instead of healing everyone
   * and starting a new outing from the inn (the XP being saved, that was a free heal). Added to v4 without a version
   * bump like the fields above (2026-10-23, nothing is live); missing, or its monsters unknown to the zone, a new
   * outing as before (the life still kept).
   */
  outing: OutingSave | null;
  /**
   * When the save was written (wall-clock ms, storage.ts writeSave; 0: unknown), so the UI can measure the absence and
   * have it caught up (sim/offline.ts): the sim never reads the clock. Added to v4 without a version bump like the fields
   * above (2026-10-24, nothing is live); sanitizeV4 keeps a whole number ≥ 0, 0 when missing.
   */
  savedAt: number;
}

/**
 * Where the group stood: on the road (the step being played starts over), at a meal, a ghost, on the way to the inn or to
 * another zone, or at a corpse with its loot window open (`loot`, 2026-10-24: the pile in OutingSave.loot), or waiting on a fallen member's rez or ghost run (`fallen`, the pile held), or the hero lying dead before the spirit's release (`mourn`, the pile held, `t` the time waited).
 */
export const OUTING_STATES = ['road', 'rest', 'dead', 'inn', 'travel', 'loot', 'fallen', 'mourn'] as const;
export type OutingState = (typeof OUTING_STATES)[number];

/**
 * A quest planned on the track (v121): its def's quest entry (the dump's), nothing else. The plan is rebuilt from the def when the
 * outing is put back (sim/resume.ts planQuest): its goals, names, reward, XP and reputation are the world's. (Before v121 it kept a
 * rolled objective; that shape is dropped on load, nothing was live.)
 */
export interface QuestPlanSave {
  name: string;
  quest: number;
}

/**
 * A quest of the log as saved: its dump entry and name (the plan is rebuilt from the world's def, in the quest's own zone: sim/resume.ts),
 * its progress by goal (kills, uses, places, ambushes; the bag holds the items), the deaths and the turns spent, `ready`: the meal before its
 * objective was eaten, `done`: its objective is met and it waits to be handed in.
 */
export interface QuestLogSave {
  quest: number;
  name: string;
  got: number[];
  tries: number;
  turns?: number;
  ready: boolean;
  done?: true;
}

/**
 * A step of the track: its quest by index in `plans` (a giver and its objective share one), a rare by its monster's id;
 * `meals`, the meals on the way to it (added without a version bump, 2026-10-28; missing: none).
 */
export interface OutingNodeSave {
  kind: NodeKind;
  plan?: number;
  /** A `rare` step's monster, or a fight's (the route's fight met on the way), by id. */
  mob?: string;
  /** The route's stop: its planned spot (yards of the zone), a grind at a camp, a fight met on the way and the spawn point it was met at (#481). `down` stays runtime. */
  at?: [number, number];
  grind?: true;
  met?: true;
  point?: number;
  /** A `node` step's node, by its id (`node:<entry>@<zone>`): added without a version bump (2026-11-02); a node step without it is no outing. */
  node?: string;
  /** A `chest` step's chest, by its id (`chest:<entry>@<zone>`, #545): added without a bump; a chest step without it (an old save's rolled one) is no outing. */
  chest?: string;
  /** A `pvp` step's enemy players (1-3: name, race, class, gender, role, level, gear share, ganker): added without a version bump (2026-11-03); a pvp step without them is no outing. */
  pvp?: PvpEnemy[];
  /** A `pvp` step the chat has announced (it came within view). */
  revealed?: boolean;
  ready?: boolean;
  meals?: number;
  done?: boolean;
  failed?: boolean;
}

/** The outing as saved: the track, the step reached (`at`), the quest in hand, where the group stood, and everyone's life. */
export interface OutingSave {
  /** The zone it was rolled in: elsewhere, it is dropped. */
  zone: string;
  /** The track is a route (#481), written always: an outing saved without it is the rolled track of before, dropped on load (empty `track`), and the resume starts a new route from `pos`. */
  route?: true;
  plans: QuestPlanSave[];
  track: OutingNodeSave[];
  at: number;
  /**
   * The quest log (2026-12-06, no bump): every quest the hero holds, in the order taken, whatever its zone. It replaced `task` (the one quest in
   * hand): an older save's `task` loads as a log of one (sanitize/outing.ts). A save with no outing for this zone keeps its log all the same.
   */
  log: QuestLogSave[];
  /** The quest being worked, as an index of `log`, when an objective step was under way. */
  active?: number;
  state: OutingState;
  /** Game ms into that state: the ghost run, the inn's legs, the trip (0 on the road). */
  t: number;
  /**
   * The meal under way: per kind, the percent of life (food) or mana (drink) the units eaten still have to give back, and
   * how fast (road.ts Meal). It replaced the booleans `fed` (2026-10-24, no bump): an old save's meal is none.
   */
  meal: Record<MealKind, { left: number; rate: number }>;
  hearth: boolean;
  /**
   * The hero's posture in effect when the game was saved (a line, or null for none), and their demon fallen and waiting to be summoned again
   * (the zone's `posture`, `demonGone`): at load the posture is resolved again and, if the wanted one differs, its cast is queued again, with no
   * line in the chat. Added without a version bump (2026-11-16); missing: the wanted posture, in effect at once, as before.
   */
  posture?: string | null;
  demonGone?: true;
  /** The hero let go of their body while a healer was raising them (state `fallen`): their ghost run goes on. 2026-12-04, no bump; missing: false. */
  released?: true;
  /** The death recap (sim/death-recap.ts): the last blows taken, oldest first, shown from the release popup and the ghost run. 2026-12-04, no bump; missing: none. */
  recap?: { max: number; hits: { ago: number; by: string; spell: string; amount: number; over: number; left: number }[] };
  /** The way home under way is on foot (the stone was on cooldown): the ms of that first leg (zone.ts innLeg 'walk'); 0 or missing: the stone's cast. v121, no bump. */
  walk?: number;
  /** The road walked out since the outing began, in ms of a walk on foot (zone.ts `walked`: the way home walks it back, #42); missing: 0. No bump. */
  walked?: number;
  /** Where the group stands in the zone, in yards of the world (`[x, y]`, zone.ts `at`: real walks, #285); missing: the zone's inn or flight master. 2026-12-07, no bump. */
  pos?: [number, number];
  /** The trip to a class trainer's town under way, ms (sim/zone/inn.ts startInn); missing: none. 2026-12-18, no bump. */
  train?: number;
  /** The town the night is spent in (`town:…`, sim/towns.ts); missing: the hero's home town. 2026-12-18, no bump. */
  town?: string;
  /** The night's errands are done (the Town window shut), or a landed flight's at its Town. */
  shopDone: boolean;
  /** The trip asked or under way; `to` is the hero's zone once landed (state `travel`: at its Town, or walking in). */
  /** (`lang`: the language its route's places are named in; a save in another one has its route planned again on load.) */
  travel: { to: string; auto?: boolean; route?: TravelRoute; lang?: string } | null;
  /** The hero (`ME`) and the companion, and the hunters' pets (« Familier de X »), by name: life and mana, 0..100. Partners met on the road (and their pets) don't stay. */
  life: Array<{ name: string; hp: number; mana: number }>;
  /**
   * The loot window open at a corpse or a chest (state `loot`, `t` its time open; sim/loot-window.ts), else null. Added
   * without a version bump (2026-10-24, nothing is live); missing or broken, the group walks on (the step is counted).
   */
  loot?: LootPileSave | null;
}

/** A row of a saved loot window: the coins, or an item and how many (`won`: the hero's share of usable gear). */
export type LootRowSave = { kind: 'coins'; copper: number } | { kind: 'item'; it: Item; count: number; won?: true };

/** A loot window as saved: the corpse's or the chest's name, and its rows (at most 16). */
export interface LootPileSave {
  name: string;
  /** Where the pile lies; `node` and `skin` (gathering professions) were added without a version bump (2026-11-02). */
  src: 'kill' | 'chest' | 'node' | 'skin';
  rows: LootRowSave[];
}

/** A loot history entry as saved: the player's LootEntry without its time. */
export interface LootEntrySave {
  item: Item;
  who: string;
  how: string;
  trip: number;
  kind: TripKind;
  place: string;
}

/** Fields added to v4 without a version bump: older v4 saves lack them. */
type V4Late =
  | 'gender' | 'zone' | 'questsDone' | 'questsGiven' | 'questsLater' | 'questGot' | 'questsGaveAt' | 'questChoice' | 'outingGoal' | 'wornBelow' | 'rareSeen' | 'supplies' | 'restock' | 'supplyLevel' | 'supplyPick' | 'hearthWhenOut' | 'hearthWhenFull' | 'autoRepair' | 'autoBag' | 'settings' | 'wishlist'
  | 'reputations' | 'tabards' | 'tabard' | 'potions' | 'factionItems' | 'attuned' | 'mount' | 'raidLocks' | 'calendar' | 'dkp' | 'lootLog' | 'trips' | 'achievements' | 'stats' | 'explored' | 'bossKills' | 'role' | 'respecs' | 'talents' | 'professions' | 'crafts' | 'recipes' | 'craftCds' | 'craftQueue' | 'craftOrders' | 'orderWants' | 'orderSeq' | 'spells' | 'bar' | 'formBars' | 'rares' | 'rareDown' | 'spawnDown' | 'awayHabit' | 'honor' | 'hunterPet' | 'mapOrder' | 'stable' | 'bg' | 'marksDone' | 'taxi' | 'collections' | 'posture' | 'totems' | 'poisons' | 'spellCds' | 'potionCd' | 'buffs' | 'autoBuffs' | 'keepFor' | 'dummyTries' | 'outing' | 'savedAt' | 'bags';

/** v5 before character creation: same fields, no hero (every hero was the content's default class). */
export type SaveV3 = Omit<SaveV4, 'v' | 'name' | 'race' | 'cls' | V4Late> & { v: 3 };

export type SaveSource = 'v5' | 'v4' | 'v3' | 'v2' | 'v1' | null;

/* Legacy shapes, as the prototype wrote them. Everything is optional: saves are untrusted. */

export interface ItemV2 {
  n?: string;
  q?: string;
  k?: string;
  sk?: string;
  slot?: string;
  use?: string[];
  /** Preformatted French lines: "14 - 22 Dégâts|Vitesse 3,20", "28 Armure", "+2 Intelligence"… */
  st?: string[];
  eq?: string | null;
  lv?: number;
  pr?: number;
  sc?: number;
}

export interface MemberV2 {
  n?: string;
  cls?: string;
  col?: string;
  r?: string;
  lv?: number;
  loy?: number;
  on?: boolean;
  nx?: number;
}

export interface SaveV2 {
  lvl?: number;
  xp?: number;
  gold?: number;
  rep?: number;
  bag?: ItemV2[];
  eq?: Record<string, ItemV2>;
  guild?: { name?: string; members?: MemberV2[] };
  compName?: string | null;
  /** Wall-clock deadline (Date.now() ms). */
  desUntil?: number;
  runs?: number;
  autoEq?: boolean;
}

export interface SaveV1 {
  lvl?: number;
  xp?: number;
  gold?: number;
  rep?: number;
  runs?: number;
  recruits?: Array<{ n?: string; cls?: string; col?: string; r?: string }>;
  comp?: { n?: string } | null;
}
