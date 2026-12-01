import { fill, innOf, lineOf, spellById, zoneById } from '../content/index.ts';
import { isEliteRank, PROFESSIONS, QUALITIES, type SpellDef, type MobDef, type NodeDef, type ProfessionId, type MobRank, type MobShape, type QuestDef, type QuestGoal, type QuestGoalKind, type QuestReward, type QuestSummon, type SupplyTier, type ZoneDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { checkAch } from './achievements.ts';
import { autoBuyBag, bagsNews, bagUp, isBag } from './bags.ts';
import { buffsFor } from './buffs.ts';
import { craftReady, craftStep } from './crafting.ts';
import { dummyStep, stopDummy } from './dummy.ts';
import { recipeNews } from './goods.ts';
import { exploreStep } from './explore.ts';
import { stat } from './stats.ts';
import { cannibalizeHp, ghostSpeedK, restK } from './racial-world.ts';
import { castMs, castSpell, gatherNodes, gathererFor, gathererRank, gatherSkillUp, heroShort, profName, skinReq } from './professions.ts';
import { creatureUnitOf, fightCost, newFight, ttk, type Fight, type Unit } from './combat/index.ts';
import { holderOf, talentSetOf } from './combat/mods.ts';
import { castMsOf } from './combat/spells.ts';
import { pullRecords } from './combat-log.ts';
import { rezOptions, stoneGone } from './battle-rez.ts';
import { buildParty, clearPower, enemyPets, enemyUnits, foeId, HERO_ID, mateCastPct, reshiftMate, syncMates } from './combat-party.ts';
import { autoTrain, type TrainResult } from './trainer.ts';
import type { InnLeg } from './events.ts';
import type { Game } from './game.ts';
import { addContact, grayTop, joinGuild, joinK, knowMember, leaveChance, memberLeftRoad, policyRecruits, recruitBlock, registrarNews, roadReady, renownRefusal, sharedXp, stays, xpSplit } from './guild.ts';
import { blowHook, deathWear, repairBill, repairGear, type RepairResult } from './forge.ts';
import { className, otherSide } from './hero.ts';
import { deSide, honorable, isSkull, pvpChance, rollPvp, territory, type PvpEnemy } from './pvp.ts';
import { walkRegen } from './regen.ts';
import { bestSlot, canWear, isCosmetic } from './items.ts';
import { mateTalents } from './talents.ts';
import { bandMid, grayLevel, underGeared, zoneLevel } from './levels.ts';
import { currentQuest, questEntry, questOfEntry, questOver, questsFor, questsLeft, questsAnyReady, questsOpen, questsReady, questsWaitFor, questsWaitRep, repOpen, zoneProgress } from './quests.ts';
import { giveUpItems, isForQuest, rewardBlock, takeBlock, takeItems, turnInItems, wantsQuestItem } from './quest-items.ts';
import { groupedFor, questGroupEnd } from './quest-group.ts';
import { memoTravel } from './travel-memo.ts';
import { flyerName, homeWalkMs, mountK, roadK, roadShiftOf, stablesNews, stepWaitMs, travelMsOf, walkBackMs, type RoadShift } from './mount.ts';
import { emissaryNews, factionById, factionOfZone, gainReputation, killRep, ofName, questReps } from './reputation.ts';
import { instantiate, rollLoot } from './loot-table.ts';
import { atUniqueLimit, heroLooter, lootRound, noteDrop, type LootRound } from './loot-conditions.ts';
import { openLoot, type LootDrop } from './loot-window.ts';
import { companionMate, know, meMate, newMember } from './members.ts';
import { deliverOrders } from './artisans.ts';
import { addBag, addLoot, bagFull, gainXP, innSale, isJunk, itemCount, ME, mateGot, mateHas, mateNeeds, usable, worth, type InnSale } from './player.ts';
import { dressCommission, wearWaiting } from './player.ts';
import { broken } from './scale.ts';
import { anyBelow, isHeroPet, lowestHp, ofOwner, petsOf, petFull, petHeal, petsFull, petsSet, queueMateCast, revivePet } from './pet.ts';
import { applyPoison, bootPoisons, poisonsChanged, type PoisonHand } from './poisons.ts';
import { applyPosture, approachK, beastFormSpell, formOfSpell, holdMsOf, postureChanged, postureDef, postureSpell, queuePostureCast, wantedPosture } from './posture.ts';
import { stonePockets } from './stones.ts';
import { castCostPct, nextUtility, utilityOf, UTILITIES, type UtilityPick } from './uses.ts';
import { isRareRank, rareKilled, rareUp } from './rares.ts';
import { foeCost, heroKeyPinned, restFloor, bestTier, carriedTier, eatSupplies, farDamageAt, mealBill, mealBite, noMeal, outingLength, mealKinds, pickedTier, potionPocket, potionReserve, adoptPotions, isPotionKind, restock, supplyCost, supplyRate, supplyShare, tierRef, supplyKinds, supplyNews, zonePull, type Meal, type SupplyBought } from './road.ts';
import { Rng } from './rng.ts';
import { chestCoins, durOf, hasDurability, hasMana, mobXp, questLevelK, questXpBase, roundQuestXp } from './scale.ts';
import { clamp, commaSegs, listSegs, money, msg, ROLE_NOUN, thousands, type Seg } from './text.ts';
import { SLOTS, type Item, type MealKind, type Mate, type Player, type Quality, type Role, type SupplyKind, type Trait } from './types.ts';

const Z = CONFIG.zone;
const W = CONFIG.levels.window;

/** The monster's approach speed while someone hides (posture.ts), for the render's walk. */
export { approachK };

/** `loot`: the group stands at the corpse (or the chest) while its loot window is open (sim/loot-window.ts). */
export type ZonePhase = 'wait' | 'come' | 'fight' | 'die' | 'loot' | 'rest' | 'dead' | 'fallen' | 'travel' | 'inn' | 'event' | 'cast';

/**
 * Why someone casts out of a fight: a posture picked, the demon summoned again after its fall, the druid's form again after a
 * drink, a utility (Conjure Food, Life Tap, Evocation); a partner who joined takes their posture (`join`); the hero shifts into a road
 * spell for the walk (`shift`) and casts their fight posture again on arrival (`unshift`); or a gatherer works a resource node (`gather`) or the corpses (`skin`).
 */
export type CastWhy = 'pick' | 'resummon' | 'reshift' | 'utility' | 'join' | 'shift' | 'unshift' | 'gather' | 'skin' | 'poison';

/**
 * A gathering under way on the cast phase (sim/professions.ts): who gathers (the hero, else a partner), what the node asks
 * (`req`), the uses left (one cast each, the client's way), what the hero has gathered so far (`pickup`, for the loot window
 * once the last use is done), the node (a node step's), the name the pile bears and where it lies, its loot table.
 */
export interface ZoneGather {
  prof: ProfessionId;
  who: Mate;
  req: number;
  left: number;
  pickup: Pickup;
  node?: NodeDef;
  name: string;
  src: 'node' | 'skin';
  loot: string;
  /** Uses the gatherer did so far (the `gather` event's). */
  uses: number;
}

/**
 * A cast the hero will make (or is making, phase 'cast') when the group is next walking: the posture line or the utility's line,
 * the spell, how long it holds the hero (`ms`, the cast bar), `from` the walk time to go on from, `chain` the utilities already
 * played in a row at this rest (the guard of CONFIG.combat.utility.maxPerRest). Runtime: a reload drops it.
 */
export interface ZoneCast {
  line: string | null;
  spell: number;
  ms: number;
  why: CastWhy;
  from: number;
  chain?: number;
  /** A partner's cast: their posture when they join, or their demon summoned again, the group waiting (pet.ts queueMateCast). */
  who?: Mate;
  /** A poison's (why 'poison'): the hand it goes on (sim/poisons.ts). */
  hand?: PoisonHand;
  /** A gathering's (why 'gather' or 'skin'): its state; the cast is its current use. */
  gather?: ZoneGather;
}

/** A step of the outing track: a fight, a quest giver then its objective, a chest, a stranger on the road, a rare monster far out, a resource node (Mining, Herbalism). */
export const NODE_KINDS = ['fight', 'quest', 'objective', 'chest', 'adventurer', 'rare', 'node', 'pvp'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

/**
 * A quest as planned on the track (v121): the dump's own goals (QuestDef.goals), in order, with the names the lines show. A plan
 * is rebuilt from its def (planQuest), so the save keeps its entry alone (sim/resume.ts).
 */
export interface QuestPlan {
  name: string;
  /** Its def's quest entry (the dump's; −1 for a def with no id, as tests build them): its giver and its texts are read back from there (questDef). */
  quest: number;
  /** What it gives besides XP, money and reputation (its def's: Classic's rewards). */
  reward: QuestReward;
  level: number | undefined;
  /** The def it was made from (the zone's, or a test's own). */
  def: QuestDef;
  /** What it asks, line by line: empty (or only `bring` lines, the items it gave): go and see the ender. */
  goals: QuestGoal[];
  /** The name each line shows, by goal: the creature, the item, the object, the place, the escortee, the faction. */
  names: string[];
  /** Who it is turned in to: the dump's ender, else the giver. */
  ender: string;
  /** The quest's own XP and money (Classic's), else the genre's for its level. */
  xp?: number;
  money?: number;
  /** Its own reputation, by faction (Classic's; none without). */
  rep?: Record<string, number>;
}

export interface OutingNode {
  kind: NodeKind;
  /** The quest a giver hands out, and its objective. */
  plan?: QuestPlan;
  /** The rare monster a `rare` step holds (rolled with the track). */
  mob?: MobDef;
  /** The resource node a `node` step holds (rolled with the track). */
  node?: NodeDef;
  /** The enemy players a `pvp` step holds (rolled with the track on game.rng.pvp: 1-3, or a lone ganker). */
  pvp?: PvpEnemy[];
  /** A `pvp` step the chat has announced (once, when it came within view). */
  revealed?: boolean;
  /** The group got ready for its rare or its PvP step (a meal first, once). */
  ready?: boolean;
  /** Meals (eating, drinking or resting) on the way to this step or at it (startMeal): the outing bar's marks. */
  meals?: number;
  done?: boolean;
  /** An objective given up after too many deaths. */
  failed?: boolean;
}

/** The quest being done: picked up at its giver, completed by its objective. */
export interface ZoneTask {
  plan: QuestPlan;
  /**
   * Progress by goal: the kills of a `kill` line, the uses of a `use`, 1 once a place is discovered, the ambushes fought of an
   * `escort`; the items of a `loot` or `gather` line as last said in the chat (the count itself is what the bag holds: goalGot).
   */
  got: number[];
  /** Deaths on the objective. */
  tries: number;
  /** Pulls and events spent on the objective: a line that drags past CONFIG.zone.quest.maxTurns is given up. */
  turns: number;
  /** Eaten to full before starting (again). */
  ready: boolean;
  /** The owners of the place came for the gatherer: an ambush is the next fight (not saved). */
  ambush?: boolean;
  /** Its objective is met: the turn-in waits (the reward frame, a `turnin` event; a reload or a dungeon brings it back). */
  done?: boolean;
}

/**
 * `offer`: the giver's frame, once they walked up (`quest`): the task is set when it ends (« Accepter », or its time).
 * `turnin`: the reward frame, once the objective is met: the quest is done when it ends (« Terminer la quête », or its time).
 */
export type EventKind = 'quest' | 'offer' | 'turnin' | 'chest' | 'adventurer' | 'gather' | 'deliver' | 'explore';

/** Something that comes to the group on the road (phase 'event', timed by z.t). */
export interface ZoneEvent {
  kind: EventKind;
  dur: number;
  /** The adventurer met. */
  mate: Mate | null;
  /** A `gather` (an object to open or use) or `explore` event: the goal of the quest it plays. */
  goal?: number;
  /** A `gather` event's object (`object:<entry>`, drawn when it starts), or the creature a `use` is cast on (`npc:<entry>@<zone>`). */
  object?: string;
}

export interface ZoneFight {
  /** The fight engine's fight (sim/combat): the party's units and the foes', its clock, its meters and its records. */
  combat: Fight;
  /** The fight's clock in game ms (the engine plays up to it each tick). */
  t: number;
  mobs: number;
  elite: boolean;
  /** The kind of quest goal this fight is for, if any (`gather`: the ambush of a gathering). */
  obj: QuestGoalKind | null;
  /** The goal's index in the plan (−1: none, or an ambush). */
  line: number;
  /** A `rare` step's monster: a sure item when it falls. */
  rareNode: boolean;
  /** Shown in the target frame (« Vague 2/3 », « Embuscade »), or ''. */
  label: string;
  inc: 'leeroy' | 'afk' | 'gear' | null;
  who: Mate | null;
  /** Whom the front monster hits now, mirrored from the engine (combat-party.ts frontTarget): null before the first blow. */
  target: Mate | null;
  /** Unit id → the Mate it stands for (the group's and the pets': a hunter's beast, a warlock's demon): the units' life is written onto them every tick. */
  units: Map<string, Mate>;
  /** The foes' unit ids, in pull order (`foe0`…). */
  foeIds: string[];
  /** The party's expected time to kill the foes (estimate.ttk), ms: what a screen without the engine's clock would take the fight to last. */
  ttkMs: number;
  /** The engine's records pulled onto the game's ring so far (combat-log.ts pullRecords). */
  seq: number;
  /** The monster fought; null in a PvP fight (`pvp`: the enemy players, healer first, in the order of `foeIds`). */
  mob: MobDef | null;
  pvp: PvpEnemy[] | null;
  /** The enemy players' pets, in the order of `foeIds` after the players (combat-party.ts enemyPets). */
  pvpPets?: ReturnType<typeof enemyPets>;
  /** A PvP fight's honorable kills so far (the enemies killed who weren't gray to the hero). */
  honor?: number;
  /** Level rolled for this encounter (a PvP fight: the highest of the enemies'). */
  level: number;
  rank: MobRank;
  shape: MobShape;
  /** The corpses were looked at for a skinning (once, after the loot window: lootDone). */
  skinned?: boolean;
  name: string;
  color: string;
}

export interface ZoneInvite {
  mate: Mate;
  quest: string;
  t: number;
  dur: number;
}

export interface ZoneState {
  phase: ZonePhase;
  t: number;
  /** The class's posture in effect (a line of sim/posture.ts, or null for none): set when its cast ends, kept between fights and across a dungeon. */
  posture: string | null;
  /** The poison spell applied to each hand of the hero's weapons (sim/poisons.ts): set when its cast ends, kept between fights; null: bare. */
  poisons: { main: number | null; off: number | null };
  /** The cast waiting for the group to walk (a pick, a utility…) or under way (phase 'cast'), else null (sim/posture.ts, uses.ts). */
  cast: ZoneCast | null;
  /** The hero's demon fell and waits to be summoned again (pet.ts revivePet): no demon stands until the cast ends, or the night. */
  demonGone: boolean;
  /**
   * The road shift the hero has taken for this walk (a Travel Form or an Aspect of the Cheetah cast at its start, paid in mana and its global
   * cooldown) until the next step begins, else null: the walk goes at this speed (mount.ts roadK). Runtime.
   */
  shift: RoadShift | null;
  /** The step (`outing`) the shift was last decided for, taken or skipped: one decision per walk (queueShift). Runtime. */
  shiftFor: number;
  /** x of the incoming mob on the 320 px scene (the "come" phase walks it in). */
  mobX: number;
  fight: ZoneFight | null;
  /** This outing's steps, rolled when the group sets off from the inn (CONFIG.zone.outing). */
  track: OutingNode[];
  /** Steps done since the group left the inn: the index of the current one. */
  outing: number;
  /** The quest picked up on the track, until its objective is won or given up. */
  task: ZoneTask | null;
  event: ZoneEvent | null;
  /** Quests done this session (all zones). */
  quests: number;
  /** What the quests done this session gave (questReward): items by quality, food and drink (the balance script's tally, not saved). */
  rewards: QuestRewards;
  invite: ZoneInvite | null;
  /** A partner who just left and could be invited into the guild. */
  offer: Mate | null;
  /**
   * A trip asked on the world map (or taken by itself, `auto`: the zone was outgrown): it starts once the current fight
   * is over (phase 'travel', the flight). `to` is the hero's zone once landed, until the walk into the zone ends (landed).
   */
  travel: { to: string; auto?: boolean } | null;
  /** A member was just resurrected (phase 'fallen' ended): the next move is a meal, whoever is low (runtime, not saved). */
  rezzed: boolean;
  /** The hearthstone was used: the group goes back to the inn once the current fight is over. */
  hearth: boolean;
  /**
   * The way home is on foot (the Hearthstone was on its cooldown when the trip began): the ms of its first leg (the road walked out,
   * `walked`, on the hero's mount: homeWalkMs), else 0 (the stone's cast, inn.hearthMs). Read by innLeg while the phase is 'inn'.
   */
  walk: number;
  /**
   * The road walked out since the outing began, in ms of a walk on foot (every walk between two pulls or steps, the share a loot window
   * stood counted too: the group covered that road): the way home on foot walks it back (#42). Saved with the outing; a new outing starts at 0.
   */
  walked: number;
  /** A meal eaten by hand on the walk (the `eat` command) stopped the walk here: the meal over, the walk goes on from it (runtime). */
  walkFrom: number;
  /** What the hero eats and drinks at the current meal: per kind, the points still to come and their rate (zeros: nothing). */
  meal: Meal;
  /**
   * The Town window is open (the innkeeper and the blacksmith): the night waits; `t` is the time since the player's
   * last action, `sold` what the innkeeper bought back on arrival, `short` and `repairShort` whether the night's
   * restock and repair fell short for lack of gold, `repaired` what the night's repair cost, `bought` and `spent` what
   * the night's restock bought (per kind) and paid (the Town window's receipt).
   */
  shop: {
    t: number;
    sold?: InnSale;
    short?: boolean;
    repairShort?: boolean;
    /** The night's training fell short for lack of gold (trainer.ts autoTrain): the window opens on the trainer's tab. */
    trainShort?: boolean;
    /** The ranks the night's training taught, and what they cost (copper): the receipt's « sorts ». */
    trained?: number;
    trainSpent?: number;
    repaired?: number;
    bought?: SupplyBought;
    spent?: number;
    registrar?: boolean;
    emissary?: boolean;
    stables?: boolean;
    /** The goods vendor has a bag the hero can pay and would wear (bags.ts bagsNews): the window opens on his tab. */
    merchant?: boolean;
    /** The craft queue has a cast to play (crafting.ts craftReady): the window opens on the trainer of the professions and stays open while it runs. */
    crafting?: boolean;
    supplies?: SupplyKind[];
    /** The player came for this tab (the `goTown` command): the window opens on it. */
    asked?: TownPage;
  } | null;
  /** The tab the player asked the next night's Town window to open on (goTown), whatever the night has to say; runtime, not saved. */
  townAsk: TownPage | null;
  /**
   * The offers already shown this session (the registrar's, guild.ts registrarNews; the emissary's, reputation.ts
   * emissaryNews; the stables', mount.ts stablesNews; the goods vendor's, bags.ts bagsNews): the window opened for each once.
   */
  registrar: string[];
  /** This night's shop has been (or the restock done, when the window is off). */
  shopDone: boolean;
  /** Copper spent on food and drink this session (and on potions: the merchant's). */
  spent: number;
  /** Copper spent on bags this session (the vendor's: bags.ts purchase, by hand or by the night's rule). */
  bagsSpent: number;
  /** Copper paid at the Forge this session. */
  repaired: number;
}

/** The quests' rewards got: items by quality, food and drink added to the supplies. */
export interface QuestRewards {
  items: Record<Quality, number>;
  food: number;
  drink: number;
}

const noRewards = (): QuestRewards => ({ items: Object.fromEntries(QUALITIES.map((q) => [q, 0])) as Record<Quality, number>, food: 0, drink: 0 });

/** The Town window's pages: the innkeeper, the blacksmith, the goods vendor, the guild registrar, the faction's emissary, the stables, the class trainer, the professions'. */
export const TOWN_PAGES = ['inn', 'forge', 'merchant', 'guild', 'emissary', 'stables', 'trainer', 'professions', 'dummy'] as const;
export type TownPage = (typeof TOWN_PAGES)[number];

/** Why the group goes back to the inn: the end of the outing, the hearthstone, nothing left to eat, a full bag, or worn-out gear. */
export type InnWhy = 'end' | 'hearth' | 'out' | 'full' | 'worn';

/** How far ahead the bar, the tracker and the quest log show the road: the steps up to `outing.seen` past the current one. */
export const stepSeen = (z: ZoneState, i: number): boolean => i <= Math.min(z.outing, z.track.length) + Z.outing.seen;
/** How far the group is from the inn, `at` steps done: the blows of the monsters grow with it, from the first step (CONFIG.zone.far). */
export const farDamage = (z: ZoneState, at: number = z.outing): number => farDamageAt(at);

export { currentQuest, questsFor, questsLeft, questsOpen, questsReady, questsWaitFor, questsWaitRep, repOpen, zoneProgress };

/** Hearthstone cast progress (0..1) at which the group vanishes from the hunting grounds and lands at the inn. */
export const HEARTH_JUMP = 0.8;

/** How long the trip to the inn's first leg lasts, ms: the walk home along the road when the stone was on its cooldown, else the stone's cast. */
export const homeMs = (z: Pick<ZoneState, 'walk'>): number => (z.walk > 0 ? z.walk : Z.inn.hearthMs);

/**
 * Where the group is on its trip to the inn (phase 'inn'): casting the hearthstone (`hearth`) or, with the stone on its cooldown,
 * walking home along the road (`walk`), sleeping, walking back out (`walkMs`, the hero's mount's: mount.ts walkBackMs), and how
 * far into it (0..1).
 */
export function innLeg(z: ZoneState, walkMs: number = Z.inn.walkMs): { leg: InnLeg; p: number } {
  const I = Z.inn;
  const first = homeMs(z);
  if (z.t < first) return { leg: z.walk > 0 ? 'walk' : 'hearth', p: z.t / first };
  if (z.t < first + I.stayMs) return { leg: 'stay', p: (z.t - first) / I.stayMs };
  return { leg: 'back', p: Math.min(1, (z.t - first - I.stayMs) / walkMs) };
}

/** The Hearthstone's cooldown left, game ms (0: ready). Classic's hour (`world.hearthstone.cooldownMs`), ticked by Game.step. */
export const hearthLeftMs = (g: Game): number => Math.max(0, g.player.hearthCd);

/**
 * The way home on foot, while the group walks it (the stone was on its cooldown at the end of the outing): the steps walked back and
 * the ms left of that leg. Null the rest of the time (on the road, at the inn, a cast stone).
 */
export function walkHome(g: Game): { steps: number; leftMs: number } | null {
  const z = g.zone;
  if (z.phase !== 'inn' || z.walk <= 0 || z.t >= z.walk) return null;
  return { steps: z.outing, leftMs: Math.max(0, z.walk - z.t) };
}

/** The hero's trip to the inn, the walk back on their mount (what the views read). */
export const innLegOf = (g: Game): { leg: InnLeg; p: number } => innLeg(g.zone, walkBackMs(g));

/**
 * A leg of the flight to another zone (phase 'travel'): the hearthstone home, the Town's street to the flight master's
 * perch, the flight itself, the landing Town (its window), the walk into the zone. With the stone on its cooldown, the first leg is
 * the walk home along the road (`walk`: the same as the inn's, z.walk) instead of the stone's cast.
 */
export type TravelLeg = 'hearth' | 'walk' | 'town' | 'fly' | 'land' | 'back';
/** A leg of either trip, the inn's or the flight's (what the views read: legOf). */
export type TripLeg = InnLeg | TravelLeg;

/** Where each leg of the flight starts, in ms of `z.t` (the hearthstone at 0), and where the trip ends (CONFIG.zone.flight). */
export function flightMarks(flyMs: number, walkMs: number, homeMs: number = Z.inn.hearthMs): { town: number; fly: number; land: number; back: number; end: number } {
  const F = Z.flight;
  const town = homeMs;
  const fly = town + F.townMs;
  const land = fly + flyMs;
  const back = land + F.landMs;
  return { town, fly, land, back, end: back + walkMs };
}

/** The flight's marks for the hero (the flight and the walk on their mount: mount.ts travelMsOf, walkBackMs). */
export const flightMarksOf = (g: Game): ReturnType<typeof flightMarks> => flightMarks(travelMsOf(g), walkBackMs(g), homeMs(g.zone));

/** Where the group is on its flight to another zone (phase 'travel'), and how far into that leg (0..1). */
export function travelLeg(z: ZoneState, flyMs: number, walkMs: number): { leg: TravelLeg; p: number } {
  const M = flightMarks(flyMs, walkMs, homeMs(z));
  const F = Z.flight;
  if (z.t < M.town) return { leg: z.walk > 0 ? 'walk' : 'hearth', p: z.t / M.town };
  if (z.t < M.fly) return { leg: 'town', p: (z.t - M.town) / F.townMs };
  if (z.t < M.land) return { leg: 'fly', p: (z.t - M.fly) / flyMs };
  if (z.t < M.back) return { leg: 'land', p: (z.t - M.land) / F.landMs };
  return { leg: 'back', p: Math.min(1, (z.t - M.back) / walkMs) };
}

/** The hero's flight, on their mount (what the views read). */
export const travelLegOf = (g: Game): { leg: TravelLeg; p: number } => travelLeg(g.zone, travelMsOf(g), walkBackMs(g));

/** The trip under way, the inn's or the flight's (null on the road): one read for the views. */
export const legOf = (g: Game): { leg: TripLeg; p: number } | null =>
  g.zone.phase === 'inn' ? innLegOf(g) : g.zone.phase === 'travel' ? travelLegOf(g) : null;

/**
 * The hero is on their mount now (what the buff row reads): they own one and are on the road with it, between two steps (phase
 * 'wait') or walking the trip's legs (the way home on foot, the walk back out of the inn or into the new zone). Not in a fight,
 * at the inn, in the Town, on the flyer (the flight leg is the flyer's), in a dungeon or as a ghost.
 */
export function riding(g: Game): boolean {
  if (!g.player.mount || g.mode !== 'zone') return false;
  const z = g.zone;
  if (z.phase === 'wait') return true;
  if (z.phase !== 'inn' && z.phase !== 'travel') return false;
  const leg = legOf(g)?.leg;
  return leg === 'walk' || leg === 'back';
}

/** The flight has landed: the group is at the destination's Town, or walking into the zone (`z.travel.to` is the hero's zone). */
export const landed = (g: Game): boolean => !!g.zone.travel && g.zone.travel.to === g.player.zone;

/**
 * The road from the inn to the body, in ms of a walk on foot: the walk out of the inn, then every walk to a step this
 * outing (`walked`, as `homeWalkMs` reads it).
 */
export const ghostRoadMs = (g: Game): number => Z.inn.walkMs + g.zone.walked;

/**
 * The ghost runs the road from the inn back to the body at the walk's pace (issue #68): the time of `ghostRoadMs`, shorter
 * for a race with the ghost trait, and on a mount (mount.ts mountK).
 */
export const ghostRunMs = (g: Game): number => ghostRoadMs(g) / ghostSpeedK(g) / mountK(g);

/**
 * Who resurrects the fallen out of combat: a living partner of role heal, else the hero when their style heals
 * themself (a healer by spec) and they stand. Null: the dead run back from the inn (the ghost run).
 */
export function rezzer(g: Game): Mate | null {
  const me = g.group[0];
  return g.group.find((m) => !m.me && m.role === 'heal' && m.hp > 0) ?? (me.hp > 0 && g.hero.style === 'heal' ? me : null);
}

/** The body the rezzer casts on: the first of the group lying dead (the hero first; pets are not in g.group). */
export const rezBody = (g: Game): Mate | null => (rezzer(g) ? (g.group.find((m) => m.hp <= 0) ?? null) : null);

/** How long a wait of phase 'fallen' lasts: the cast under way (one body's) with a rezzer, else the ghost run. */
export const fallenMs = (g: Game): number => (rezzer(g) ? Z.death.rezCastMs : ghostRunMs(g));

/** The game time left before the group moves again (a ghost run, or every cast to come), floored at 0. */
export function waitLeftMs(g: Game): number {
  const z = g.zone;
  let left = 0;
  if (z.phase === 'dead') left = ghostRunMs(g) - z.t;
  else if (z.phase === 'fallen') left = rezzer(g) ? Z.death.rezCastMs * g.group.filter((m) => m.hp <= 0).length - z.t : ghostRunMs(g) - z.t;
  return Math.max(0, left);
}

/** The hero is a ghost: the wipe's run, or a won fight with the hero down and nobody to resurrect them. */
export const heroGhost = (g: Game): boolean => g.zone.phase === 'dead' || (g.zone.phase === 'fallen' && g.group[0].hp <= 0 && !rezzer(g));

/**
 * The zone that suits the hero best: one whose band holds their level and whose recommended gear their score reaches
 * (70 %, levels.ts underGeared), with the most quests left (the lowest band on a tie); when their gear reaches none of
 * those, the lowest of them (easier ground, never a wall); else the closest band above them; else the highest one.
 * `level`: the level it is asked for (the hero's own; a broke hero's way out asks for five below, easierZone).
 */
export function suggestZone(g: Game, level: number = g.player.level): ZoneDef {
  const L = level;
  const gs = g.gearScore();
  const zones = g.content.zones;
  // Each zone's count once a call, not once per comparison of the sorts (the balance climb's cost, issue #170).
  const counts = new Map<string, number>();
  const left = (z: ZoneDef): number => {
    let n = counts.get(z.id);
    if (n === undefined) counts.set(z.id, (n = questsReady(g, z).length));
    return n;
  };
  // The other faction's territory comes last (PvP steps are frequent there): after the own and the contested zones, the order is unchanged.
  const enemy = (z: ZoneDef) => (territory(g, z) === 'enemy' ? 1 : 0);
  const fit = zones.filter((z) => z.minLevel <= L && L <= z.maxLevel).sort((a, b) => enemy(a) - enemy(b) || left(b) - left(a) || a.maxLevel - b.maxLevel);
  const geared = fit.filter((z) => !underGeared(gs, z));
  if (geared.length) return geared[0];
  if (fit.length) return [...fit].sort((a, b) => bandMid(a) - bandMid(b) || left(b) - left(a))[0];
  const above = zones.filter((z) => z.minLevel > L).sort((a, b) => a.minLevel - b.minLevel);
  return above[0] ?? [...zones].sort((a, b) => b.maxLevel - a.maxLevel)[0];
}

/* ---------- the outing track ---------- */

const O = Z.objectives;

/** A monster or quest monster of a zone by id (`npc:<entry>@<zone>`). */
export const zoneMob = (zd: ZoneDef, id: string): MobDef | undefined => zd.mobs.find((m) => m.id === id) ?? zd.questMobs?.find((m) => m.id === id);

/** A creature's name: the zone's monster, else the world's creature (`npc:<entry>`, the zone suffix off). */
const creatureName = (g: Game, zd: ZoneDef, id: string): string => zoneMob(zd, id)?.name ?? g.content.creatures[id.replace(/@.*$/, '')]?.name ?? id;

/**
 * A quest planned against the zone as it is for this hero (v121): its def's goals in order and the names the lines show.
 * Nothing is rolled: the dump decides what is asked. Creatures, objects and items are named in English, as Classic's dump has
 * them (the dump's ObjectiveText names a kill or a use when it has one: « Peons Awoken »).
 */
export function planQuest(g: Game, def: QuestDef): QuestPlan {
  const zd = g.zoneDef();
  const goals = def.goals ?? [];
  // ObjectiveText1-4 go with the creature-or-object slots, in order (kill and use lines), when there is one for each.
  const slots = goals.filter((x) => x.kind === 'kill' || (x.kind === 'use' && (x.object || x.target)));
  const labels = def.lines && def.lines.length === slots.length ? def.lines : [];
  const names = goals.map((goal) => {
    const label = labels[slots.indexOf(goal)];
    switch (goal.kind) {
      case 'kill': return label ?? creatureName(g, zd, goal.target);
      case 'loot': case 'gather': case 'bring': return g.content.items[goal.item]?.name ?? goal.item;
      case 'use': return label ?? (goal.object ? (g.content.objects[goal.object]?.name ?? goal.object) : goal.target ? creatureName(g, zd, goal.target) : (def.lines?.[0] ?? def.name));
      case 'explore': return goal.name;
      case 'escort': return creatureName(g, zd, goal.npc);
      case 'standing': return factionById(g, goal.faction)?.name ?? goal.faction;
    }
  });
  const plan: QuestPlan = { name: def.name, quest: questEntry(def), reward: def.reward ?? {}, level: def.level, def, goals, names, ender: def.ender ?? def.giver ?? 'un voyageur' };
  if (def.xp != null) plan.xp = def.xp;
  if (def.money != null) plan.money = def.money;
  if (def.rep != null) plan.rep = def.rep;
  return plan;
}

/** The def a plan was made from (its giver, its texts), when it is still the zone's at that entry; else null. */
export function questDef(zd: ZoneDef, plan: QuestPlan): QuestDef | null {
  const d = questOfEntry(zd, plan.quest);
  return d && d.name === plan.name ? d : null;
}

/** What a line asks for, in whole: kills, uses, items; one place; the ambushes of an escort. */
export function goalNeed(goal: QuestGoal): number {
  switch (goal.kind) {
    case 'kill': case 'loot': case 'gather': case 'use': case 'bring': return goal.count;
    case 'escort': return O.escort.ambushes;
    default: return 1;
  }
}

/** How much of a line is done: an item line reads what the bag holds (Classic's rule: what a given-up attempt kept counts), the others the task's count. */
export function goalGot(g: Game, t: ZoneTask, i: number): number {
  const goal = t.plan.goals[i];
  switch (goal.kind) {
    case 'loot': case 'gather': case 'bring': return Math.min(goal.count, itemCount(g.player, goal.item));
    case 'standing': return 1;
    default: return Math.min(goalNeed(goal), t.got[i] ?? 0);
  }
}

/**
 * A line is done. A `bring` line is the items the quest gave (or its chain, its spell or the vendor made): they are in the bag
 * when it is taken, and the hand-in is the ender's; a `standing` line was met for the quest to open.
 */
export const lineMet = (g: Game, t: ZoneTask, i: number): boolean => t.plan.goals[i].kind === 'bring' || t.plan.goals[i].kind === 'standing' || goalGot(g, t, i) >= goalNeed(t.plan.goals[i]);

/** The first line still to do, or −1: the objective is met. */
export const nextLine = (g: Game, t: ZoneTask): number => t.plan.goals.findIndex((_, i) => !lineMet(g, t, i));

/** A quest with nothing to do but be handed in: no goal, or only the items it gave (its ender walks onto the road: the `deliver` event). */
export const deliverOnly = (plan: QuestPlan): boolean => plan.goals.every((x) => x.kind === 'bring');

/**
 * What the quest asks, as the giver says it (lower case, no final period): « abattre 10 × Kobold Vermin », « rapporter 8 × Tough Wolf
 * Meat », « porter [Item] à Marshal Dughan »; a quest with no goal: « parler à X ».
 */
export function objectiveText(p: QuestPlan): string {
  const parts = p.goals.map((goal, i) => {
    const n = p.names[i];
    switch (goal.kind) {
      case 'kill': return `abattre ${goal.count} × ${n}`;
      case 'loot': return `rapporter ${goal.count} × ${n}`;
      case 'gather': return `ramasser ${goal.count} × ${n}`;
      case 'use': return `utiliser ${n}${goal.count > 1 ? ` (${goal.count} fois)` : ''}`;
      case 'bring': return `porter [${n}] à ${p.ender}`;
      case 'explore': return `explorer ${n}`;
      case 'escort': return `escorter ${n} à travers ${O.escort.ambushes} embuscades`;
      case 'standing': return `gagner la confiance de ${n}`;
    }
  });
  return parts.length ? parts.join(', ') : `parler à ${p.ender}`;
}

/** One line of the tracker and the quest log: « Kobold Vermin : 7/10 », « Utiliser : X 0/1 », « Porter [X] à Y », « Escorter X : embuscade 1/2 ». */
export function goalLine(g: Game, t: ZoneTask, i: number): string {
  const goal = t.plan.goals[i];
  const n = t.plan.names[i];
  const got = goalGot(g, t, i);
  switch (goal.kind) {
    case 'kill': case 'loot': case 'gather': return `${n} : ${got}/${goal.count}`;
    case 'use': return `Utiliser : ${n} ${got}/${goal.count}`;
    case 'bring': return `Porter [${n}] à ${t.plan.ender}`;
    case 'explore': return `Explorer : ${n}`;
    case 'escort': return `Escorter ${n} : embuscade ${Math.min(got + 1, goalNeed(goal))}/${goalNeed(goal)}`;
    case 'standing': return `Réputation : ${n}`;
  }
}

/** The lines of the quest in hand (a quest with no goal: go and see the ender). */
export function objectiveLines(g: Game, t: ZoneTask): string[] {
  return t.plan.goals.length ? t.plan.goals.map((_, i) => goalLine(g, t, i)) : [`Parler à ${t.plan.ender}`];
}

/**
 * `len` steps of an outing, rolled as steps `at..at+len-1` of a track: fights, a quest giver every `questEvery` steps
 * each followed by its objective (one per part of the segment, in quest order, none of `exclude`), maybe a chest and an
 * adventurer every `per` steps, and far out (CONFIG.zone.far.rare) a fight may be the zone's rare (judged on the
 * absolute step). A whole track (`at` 0) starts with a fight; so does every segment.
 */
export function rollNodes(g: Game, at: number, len: number, exclude: readonly number[]): OutingNode[] {
  const r = g.rng.zone;
  const T = Z.outing;
  const zd = g.zoneDef();
  const nodes: OutingNode[] = Array.from({ length: len }, () => ({ kind: 'fight' as NodeKind }));
  // The zone's quests not done yet and open to the hero, once each: none, no giver (the steps stay fights). A quest put off
  // (no room in the bag, or a skull: takeBlock) isn't offered again until the hero can take it (questsReady), as it says.
  const left = questsReady(g, zd).filter((q) => !exclude.includes(questEntry(q)));
  const quests = Math.max(1, Math.floor(len / T.questEvery));
  const part = Math.floor((len - 1) / quests);
  for (let q = 0; q < Math.min(quests, left.length) && part >= 2; q++) {
    const i = 1 + q * part + r.int(part - 1);
    const plan = planQuest(g, left[q]);
    nodes[i] = { kind: 'quest', plan };
    nodes[i + 1] = { kind: 'objective', plan };
  }
  // One roll of each per `per` steps, a share of the chance for the rest (at 10 steps, one roll each).
  for (const [kind, chance] of [['chest', T.chest], ['adventurer', T.adventurer]] as const) {
    for (let u = 0; u < len / T.per; u++) {
      const free = nodes.map((n, i) => (i > 0 && n.kind === 'fight' ? i : -1)).filter((i) => i > 0);
      if (free.length && r.chance(chance * Math.min(1, len / T.per - u))) nodes[r.pick(free)] = { kind };
    }
  }
  // Far from the inn, a fight may be the zone's rare (one in reach and up), more often the further: a long outing's meeting.
  const R = Z.far.rare;
  const L = g.player.level;
  const rares = at + len > R.from + 1 ? rareMobs(zd, L, g.player) : [];
  for (let j = 0; j < len && rares.length; j++) {
    const i = at + j;
    if (i <= R.from) continue;
    if (nodes[j].kind === 'fight' && r.chance(Math.min(R.max, R.perStep * (i - R.from)))) nodes[j] = { kind: 'rare', mob: r.weighted(rares, (m) => encounterWeight(m, L)) };
  }
  // Resource nodes, for everyone like a chest: a free fight is one at the zone's real share (who gathers is decided on the spot).
  const share = nodeShare(zd);
  for (let j = 1; j < len && share > 0; j++) {
    if (nodes[j].kind === 'fight' && r.chance(share)) nodes[j] = { kind: 'node', node: r.weighted(zd.nodes, (n) => n.weight) };
  }
  // Then, on their own stream (the zone's draws above are the same with or without PvP: an own-territory track never changes):
  // a free fight step (never the first) may be enemy players (CONFIG.pvp, sim/pvp.ts).
  const c = pvpChance(g, zd);
  if (c > 0) {
    const names: string[] = [];
    for (let j = 0; j < len; j++) {
      if (at + j <= 0 || nodes[j].kind !== 'fight' || !g.rng.pvp.chance(c)) continue;
      const pvp = rollPvp(g, g.rng.pvp, names);
      pvp.forEach((e) => names.push(e.name));
      nodes[j] = { kind: 'pvp', pvp };
    }
  }
  // Last, on the gathering stream (a hero without a gathering profession draws nothing): what the zone really holds for a gatherer.
  const G = T.gatherer;
  const gr = g.rng.gather;
  for (const prof of PROFESSIONS) {
    const { pool, standing } = gatherNodes(g, prof);
    if (!pool.length) continue;
    for (let want = (Math.min(G.max, standing / G.perRoll) * len) / T.per; want > 0; want--) {
      if (!gr.chance(Math.min(1, want))) continue;
      const free = nodes.map((n, i) => (i > 0 && n.kind === 'fight' ? i : -1)).filter((i) => i > 0);
      if (free.length) nodes[gr.pick(free)] = { kind: 'node', node: gr.weighted(pool, (n) => n.weight) };
    }
  }
  return nodes;
}

/** The chance that a road step of this zone is a resource node: the zone's standing nodes among its nodes and creatures (the dump's weights, on one scale). */
export function nodeShare(zd: ZoneDef): number {
  const nodes = zd.nodes.reduce((s, n) => s + n.weight, 0);
  return nodes > 0 ? nodes / (nodes + zd.mobs.reduce((s, m) => s + (m.weight ?? 1), 0)) : 0;
}

/** The steps of a new outing, as many as the hero set. The first step is a fight. */
export const rollTrack = (g: Game): OutingNode[] => rollNodes(g, 0, g.player.outingSteps, []);

/** The lengths the outing under way can be stretched or cut to (never behind the step reached, nor its objective), or null at the inn, in flight or in a dungeon. */
export function stretchRange(g: Game): { lo: number; hi: number } | null {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase === 'inn' || z.phase === 'travel') return null;
  const O = Z.outing;
  // A giver whose offer is under way keeps its objective: the offer and the next step read its plan.
  return { lo: Math.max(O.min, z.outing + (z.track[z.outing]?.kind === 'quest' ? 2 : 1)), hi: O.max };
}

/**
 * Stretch or cut the outing under way to `n` steps (clamped to stretchRange). The track is changed in place (the walk and
 * the headless tools key on its identity); new steps are rolled past the old end, without the quests already on the
 * track. A giver left at the new last step without its objective becomes a fight. The length is kept for the next
 * outings too (`outingSteps`, as the Aventure window's stepper sets it). Returns false if nothing changed.
 */
export function stretchOuting(g: Game, n: number): boolean {
  const range = stretchRange(g);
  if (!range) return false;
  const z = g.zone;
  const N = z.track.length;
  n = Math.max(range.lo, Math.min(range.hi, Math.round(n)));
  if (range.lo > range.hi || n === N) return false;
  if (n > N) {
    const planned = z.track.flatMap((s) => (s.plan && s.plan.quest >= 0 ? [s.plan.quest] : []));
    z.track.push(...rollNodes(g, N, n - N, planned));
  } else {
    if (z.track[n - 1].kind === 'quest' && z.track[n]?.plan === z.track[n - 1].plan) z.track[n - 1] = { kind: 'fight' };
    z.track.length = n;
  }
  // A cut clamped at the step reached can fall between two of the stepper's lengths: the next outings take the nearest.
  const next = outingLength(n);
  g.player.outingSteps = next;
  const then = next === n ? ', et les prochaines aussi' : ` ; les prochaines : ${next}`;
  g.say(`${n > N ? 'Tu pousses' : 'Tu raccourcis'} la sortie : ${n} étapes avant l’auberge${then}.`, 'faint');
  g.touch('tracker', 'save', 'inventory', 'shop');
  return true;
}

/** A new outing: a fresh track from the first step, no quest in hand, the hearthstone put away. */
function newOuting(g: Game): void {
  const z = g.zone;
  g.player.trips++;
  z.outing = 0;
  z.walked = 0;
  z.task = null;
  z.event = null;
  z.hearth = false;
  z.rezzed = false;
  z.shiftFor = -1;
  z.track = rollTrack(g);
  g.touch('tracker');
}

export function createZone(g: Game): ZoneState {
  return {
    phase: 'wait',
    t: 0,
    // The posture the hero wants is in effect at boot, free (as the long buffs are at the pull); a reload drops a pending cast.
    posture: wantedPosture(g),
    poisons: bootPoisons(g),
    cast: null,
    demonGone: false,
    shift: null,
    shiftFor: -1,
    mobX: Z.pace.mobStartX,
    fight: null,
    track: rollTrack(g),
    outing: 0,
    task: null,
    event: null,
    quests: 0,
    rewards: noRewards(),
    invite: null,
    offer: null,
    travel: null,
    rezzed: false,
    hearth: false,
    walk: 0,
    walked: 0,
    walkFrom: 0,
    meal: noMeal(),
    shop: null,
    townAsk: null,
    shopDone: false,
    spent: 0,
    bagsSpent: 0,
    repaired: 0,
    registrar: [],
  };
}

/** The zone group anew: the hero, and the companion when they are free (online, not in a dungeon of their own; guild.ts). */
export function zoneGroupInit(g: Game): void {
  const me = g.group.find((m) => m.me) ?? meMate(g, g.hero.role);
  g.group = [me];
  const c = g.companion();
  if (c && roadReady(c)) g.group.push(companionMate(c));
  g.touch('party');
}

/** A partner (not the hero) of the given role in the zone group. */
export const zoneMate = (g: Game, role: Role): Mate | null => g.group.find((m) => !m.me && m.role === role) ?? null;

/* ---------- who you meet ---------- */

/** Levels away from the hero's (0 inside the range). */
/** The level a monster is met at by a hero: the hero's, held to the monster's range. */
const meetLevel = (m: MobDef, hero: number): number => Math.min(m.level[1], Math.max(m.level[0], hero));

const levelGap = (m: MobDef, hero: number): number => Math.max(m.level[0] - hero, hero - m.level[1], 0);

/**
 * The zone's monsters a hero of that level meets: those whose levels reach the hero's window. A hero the zone is gray to
 * (its top at their gray level or under: come back down to farm) meets its whole population up to the window's top, as
 * it spawns there (not the zone's odd high-level creature alone, a Ratchet Bruiser in Durotar). Normal monsters fall back
 * to the closest levels; elites don't (a red elite would never die). With the hero's player (`up`), a rare they killed
 * is left out while it is away (sim/rares.ts).
 */
export function eligibleMobs(zone: ZoneDef, hero: number, elite: boolean, up?: Pick<Player, 'rareBack'>): MobDef[] {
  const pool = zone.mobs.filter((m) => isEliteRank(m.rank) === elite && (!up || rareUp(up, m)));
  const farm = !elite && zone.maxLevel <= grayLevel(hero) ? pool.filter((m) => m.level[0] <= hero + W[1]) : [];
  if (farm.length) return farm;
  const near = pool.filter((m) => m.level[1] >= hero + W[0] && m.level[0] <= hero + W[1]);
  if (near.length || elite || !pool.length) return near;
  const best = Math.min(...pool.map((m) => levelGap(m, hero)));
  return pool.filter((m) => levelGap(m, hero) === best);
}

/** The levels a monster is met at: its range and, where they meet, the hero's window. */
function meetRange(m: MobDef, hero: number): readonly [number, number] {
  const lo = Math.max(m.level[0], hero + W[0]);
  const hi = Math.min(m.level[1], hero + W[1]);
  return lo > hi ? m.level : [lo, hi];
}

/** This encounter's level, in its meeting range. */
function rollLevel(r: Rng, m: MobDef, hero: number): number {
  const [lo, hi] = meetRange(m, hero);
  return lo + r.int(hi - lo + 1);
}

/**
 * How often a hero of that level meets a monster: its weight, × CONFIG.levels.near per level between the hero and
 * the levels it is met at (their mean). The hero meets their own level the most, a wide zone's bottom less. A monster
 * out of the hero's window (eligibleMobs' fallbacks) by its weight alone: as it spawns in the zone.
 */
export function encounterWeight(m: MobDef, hero: number): number {
  if (m.level[1] < hero + W[0] || m.level[0] > hero + W[1]) return m.weight ?? 1;
  const [lo, hi] = meetRange(m, hero);
  let k = 0;
  for (let l = lo; l <= hi; l++) k += CONFIG.levels.near ** Math.abs(l - hero);
  return ((m.weight ?? 1) * k) / (hi - lo + 1);
}

/**
 * The ordinary monster a hero of this level meets most in their zone (by encounterWeight, the first on a tie), and the
 * level it is met at that is nearest theirs: what road.ts prices a fight with (the estimate of what the gear holds).
 */
export function typicalFoe(g: Game): { mob: MobDef; level: number } {
  const L = g.player.level;
  const zd = g.zoneDef();
  const all = eligibleMobs(zd, L, false, g.player);
  const ordinary = all.filter((m) => !isRareRank(m.rank));
  const pool = ordinary.length ? ordinary : all.length ? all : zd.mobs;
  let best = pool[0];
  for (const m of pool) if (encounterWeight(m, L) > encounterWeight(best, L)) best = m;
  const [lo, hi] = meetRange(best, L);
  return { mob: best, level: Math.min(hi, Math.max(lo, L)) };
}

/**
 * The zone's rares (and rare elites) whose levels reach the hero's window: who a `rare` step (and a rare quest) can be;
 * with the hero's player (`up`), those up now (a rare killed is away for its respawn, sim/rares.ts). At the level cap,
 * every rare of the zone up to the window's top, however far under the hero (CONFIG.rare.capAll): its collection is all
 * of them.
 */
export function rareMobs(zone: ZoneDef, hero: number, up?: Pick<Player, 'rareBack'>): MobDef[] {
  const low = hero >= CONFIG.levels.max && CONFIG.rare.capAll ? -Infinity : hero + W[0];
  return zone.mobs.filter((m) => isRareRank(m.rank) && m.level[1] >= low && m.level[0] <= hero + W[1] && (!up || rareUp(up, m)));
}

/**
 * The monsters a quest still hunts: the targets (and credits) of its kill lines not done, the droppers of its loot lines not done,
 * those of them the zone holds and that are up now (a rare killed is away for its respawn: sim/rares.ts), a hidden creature never.
 * Empty: nothing to pull, the objective waits (noTarget).
 */
export function questTargets(g: Game, t: ZoneTask): MobDef[] {
  const zd = g.zoneDef();
  const ids = new Set<string>();
  t.plan.goals.forEach((goal, i) => {
    if (lineMet(g, t, i)) return;
    if (goal.kind === 'kill') {
      ids.add(goal.target);
      for (const c of goal.credit ?? []) ids.add(c);
    } else if (goal.kind === 'loot') for (const f of goal.from) ids.add(f.mob);
  });
  return [...ids].flatMap((id) => {
    const m = zoneMob(zd, id);
    return m && !m.hidden && rareUp(g.player, m) ? [m] : [];
  });
}

/** When every monster is a skull: the cheapest of them alone (the group doesn't pull the worst of a zone it can't fight; ties stay, in the zone's order). */
function cheapest(g: Game, mobs: MobDef[]): MobDef[] {
  if (mobs.length < 2) return mobs;
  const L = g.player.level;
  const cost = mobs.map((m) => foeCost(g, m.id, meetLevel(m, L)));
  const low = Math.min(...cost);
  return mobs.filter((_, i) => cost[i] === low);
}

/** A monster the hero can't take on: the estimate prices a fight against it over CONFIG.zone.objectives.maxCost × `skull` (a « skull » for them). */
export const skullFoe = (g: Game, m: MobDef): boolean => foeCost(g, m.id, meetLevel(m, g.player.level)) > O.maxCost * O.skull;

/**
 * The monsters a quest not yet done hunts, before it is taken (what questTargets reads of a task): the targets (and credits) of its
 * kill lines and the droppers of its loot lines that its progress (Player.questGot, the bag) hasn't met, those the zone holds and
 * that are up now.
 */
function questHunt(g: Game, zd: ZoneDef, def: QuestDef): MobDef[] {
  const p = g.player;
  const got = p.questGot[questEntry(def)];
  const ids = new Set<string>();
  (def.goals ?? []).forEach((goal, i) => {
    if (goal.kind === 'kill' && (got?.[i] ?? 0) < goal.count) {
      ids.add(goal.target);
      for (const c of goal.credit ?? []) ids.add(c);
    } else if (goal.kind === 'loot' && itemCount(p, goal.item) < goal.count) for (const f of goal.from) ids.add(f.mob);
  });
  return [...ids].flatMap((id) => {
    const m = zoneMob(zd, id);
    return m && !m.hidden && rareUp(p, m) ? [m] : [];
  });
}

/**
 * Why a quest isn't taken though the bag has room: every monster it hunts is a skull for the hero (skullFoe), so the group would
 * pull one it can't beat. A quest with some fair targets is taken (the pull picks those first: fightStart). Null: it can be taken.
 * It comes back by itself once the hero can (a level, better gear: the estimate moves), or once a group is called in for it.
 */
export function skullBlock(g: Game, def: QuestDef, zd: ZoneDef = g.zoneDef()): string | null {
  // A group called in for it (« Chercher un groupe », quest-group.ts) takes it on: the 2-death rule judges it from there.
  if (groupedFor(g, questEntry(def))) return null;
  const hunt = questHunt(g, zd, def);
  if (!hunt.length || hunt.some((m) => !skullFoe(g, m))) return null;
  return `${hunt[0].name} est trop fort pour toi : il faudrait un groupe.`;
}

/** What a pull is, rolled: the monster, its pack, the incident and the group's units (packRoll). Nothing of it has touched the game yet. */
interface PackRoll {
  pick: MobDef;
  elite: boolean;
  mobs: number;
  obj: QuestGoalKind | null;
  line: number;
  rareNode: boolean;
  label: string;
  inc: ZoneFight['inc'];
  who: Mate | null;
  level: number;
  rank: MobRank;
  ambush: boolean;
  /** The group's fighters (built once: the pull cut priced them, the fight is made of them). */
  party: Unit[];
  units: Map<string, Mate>;
}

/**
 * The pack the next pull is, drawn on `r`: fightStart's pick, its incidents' rolls, the monsters' level and the pull cut, with
 * no effect on the game besides `r`'s draws (no `know`, `learn`, `say`, the quest's ambush flag stays; the group's gear, made
 * once for a mate who has none, is its only write). Called on `g.rng.zone` by fightStart; `foreseePack` calls it on a copy.
 */
function packRoll(g: Game, r: Rng): PackRoll {
  const L = g.player.level;
  const tank = zoneMate(g, 'tank');
  const heal = zoneMate(g, 'heal');
  const me = g.group[0];
  const tankLike = tank ?? (g.hero.style === 'tank' ? me : null);
  const z = g.zone;
  const node = z.track[z.outing];
  const task = node?.kind === 'objective' ? z.task : null;
  const ambush = !!task?.ambush;
  const line = task && !ambush ? nextLine(g, task) : -1;
  const goal = line >= 0 ? task!.plan.goals[line] : null;
  const obj: QuestGoalKind | null = ambush ? 'gather' : goal && (goal.kind === 'kill' || goal.kind === 'loot' || goal.kind === 'escort') ? goal.kind : null;
  const huntedAll = task && (obj === 'kill' || obj === 'loot') ? questTargets(g, task) : [];
  const huntedFair = huntedAll.filter((m) => !skullFoe(g, m));
  const hunted = huntedFair.length ? huntedFair : huntedAll;
  const rareNode = node?.kind === 'rare' && !!node.mob && rareUp(g.player, node.mob) && foeCost(g, node.mob.id, meetLevel(node.mob, L)) <= O.maxCost * O.skull;
  const wild = eligibleMobs(g.zoneDef(), L, false, g.player);
  const fair = wild.filter((m) => foeCost(g, m.id, meetLevel(m, L)) <= O.maxCost * O.skull);
  const pick = hunted.length ? r.weighted(hunted, (m) => m.weight ?? 1) : rareNode ? node.mob! : r.weighted(fair.length ? fair : cheapest(g, wild), (m) => encounterWeight(m, L));
  const elite = isEliteRank(pick.rank);
  let mobs = elite ? 1 : obj === 'escort' || obj === 'gather' ? 1 : tankLike ? zonePull(g) : 1;
  const label = obj === 'escort' || obj === 'gather' ? 'Embuscade' : '';
  let inc: ZoneFight['inc'] = null;
  let who: Mate | null = null;
  const lee = g.group.find((m) => m.traits.includes('leeroy'));
  const afk = heal && heal.traits.includes('afk') ? heal : null;
  const underGear = g.group.find((m) => !m.me && m.role === 'tank' && m.traits.includes('gear')) ?? null;
  if (!elite && lee && r.chance(Z.incidents.leeroy)) {
    inc = 'leeroy';
    who = lee;
    mobs++;
  } else if (afk && r.chance(Z.incidents.afk)) {
    inc = 'afk';
    who = afk;
  } else if (underGear && r.chance(Z.incidents.gear)) {
    inc = 'gear';
    who = underGear;
  }
  const mob = pick;
  const level = rollLevel(r, mob, L);
  const rank = mob.rank ?? 'normal';
  if (isRareRank(rank)) mobs = 1;
  const { party, units } = buildParty(g, inc === 'afk' ? who : null);
  if (inc === 'gear') {
    const u = party.find((x) => units.get(x.id) === who);
    if (u) {
      u.base.armor *= CONFIG.dungeon.incidents.gear.armorK;
      u.base.hpMax = Math.max(1, Math.round(u.base.hpMax * CONFIG.dungeon.incidents.gear.hpK));
      u.hp = Math.min(u.hp, u.base.hpMax);
    }
  }
  if (!isRareRank(rank)) {
    let take = mobs - (inc === 'leeroy' ? 1 : 0);
    while (take > 1 && fightCost(party, Array.from({ length: take }, (_, i) => creatureUnitOf(g.content, mob.id, level, { id: foeId(i) })), HERO_ID) > O.maxCost) take--;
    mobs = take + (inc === 'leeroy' ? 1 : 0);
  }
  return { pick, elite, mobs, obj, line, rareNode, label, inc, who, level, rank, ambush, party, units };
}

/**
 * The next fight: a monster of the zone by weight (a tank pulls two), or the current quest
 * objective's: its pack, elite, rare, wave, ambush or collecting target. The elite needs no tank.
 */
function fightStart(g: Game): void {
  const pvp = g.zone.track[g.zone.outing];
  if (pvp?.kind === 'pvp' && pvp.pvp) return pvpFightStart(g, pvp.pvp);
  const r = g.rng.zone;
  const z = g.zone;
  const b = g.content.barks;
  const node = z.track[z.outing];
  const task = node?.kind === 'objective' ? z.task : null;
  const roll = packRoll(g, r);
  // The quest's ambush is spent once the pack is rolled (packRoll reads it, and leaves it).
  if (task) task.ambush = false;
  const { pick: mob, elite, mobs, obj, line, rareNode, label, inc, who, level, rank, party, units } = roll;
  // A pro or a carry in the group (a carry lifts the party: CONFIG.combat.mods; a pro is found out on their first fight, a carry on arrival).
  for (const m of g.group.filter((m) => m.traits.includes('pro'))) know(g, m, 'pro');
  if (inc === 'leeroy') {
    know(g, who!, 'leeroy');
    g.say(`[Groupe] ${who!.name} : ${b.leeroyZone}`, 'party');
  } else if (inc === 'afk') {
    know(g, who!, 'afk');
    g.say(`[Groupe] ${who!.name} : ${b.afk}`, 'party');
  } else if (inc === 'gear') {
    // The under-geared tank (as in a dungeon, run.ts): armor and life short for this fight.
    learn(g, who!, 'gear');
    g.say(fill(b.gearShame, { who: who!.name }), 'gold');
  }
  // The further from the inn, the harder they hit (CONFIG.zone.far.damage).
  const farK = (farDamage(z) - 1) * 100;
  const foes: Unit[] = [];
  for (let i = 0; i < mobs; i++) {
    const u = creatureUnitOf(g.content, mob.id, level, { id: foeId(i), name: mob.name });
    if (farK) u.base.damageDone.all = (u.base.damageDone.all ?? 0) + farK;
    foes.push(u);
  }
  const combat = newFight({
    content: g.content,
    rng: r.fork(),
    party,
    foes,
    log: g.combat.logOn,
    logMax: CONFIG.combat.logMax,
    potion: potionPocket(g),
    manaPotion: potionPocket(g, 'mana'),
    stones: stonePockets(g),
    buffs: buffsFor(g, HERO_ID),
    onBlow: blowHook(g),
    onFall: (u) => {
      stoneGone(g, u);
      const m = units.get(u.id);
      if (m) fall(g, zf, m);
    },
    // A fleer that got away comes back with n of its kind (CONFIG.combat.creature.reinforce): they count as the pack's.
    onReinforce: (fleer, n) => {
      for (let i = 0; i < n; i++) {
        const u = creatureUnitOf(g.content, mob.id, fleer.level, { id: foeId(zf.foeIds.length), name: mob.name });
        if (farK) u.base.damageDone.all = (u.base.damageDone.all ?? 0) + farK;
        zf.combat.addFoe(u);
        zf.foeIds.push(u.id);
        g.combat.names.set(u.id, u.name);
      }
      zf.mobs += n;
      zf.ttkMs = Math.min(CONFIG.combat.maxMs, Math.round(1000 * ttk(party, zf.combat.foes.filter((u) => u.alive))));
      g.say(`${mob.name} revient avec du renfort (${n}).`, 'faint');
    },
    ...rezOptions(g, units),
  });
  const zf: ZoneFight = {
    combat, t: 0, mobs, elite, obj, line, rareNode, label, inc, who, target: null, units, foeIds: foes.map((u) => u.id),
    ttkMs: Math.min(CONFIG.combat.maxMs, Math.round(1000 * ttk(party, foes))), seq: 0,
    mob, pvp: null, level, rank, shape: mob.shape ?? 'beast', name: mob.name, color: mob.color,
  };
  z.fight = zf;
  zf.target = frontTarget(zf);
  // The names the combat log's ids stand for (the hero is « Toi »).
  const names = g.combat.names;
  names.clear();
  for (const u of [...party, ...foes, ...combat.totems]) names.set(u.id, units.get(u.id)?.name ?? u.name);
  const you = g.group.length > 1 ? 'vous' : 'toi';
  const summon = task && line >= 0 ? summonOf(task.plan.goals[line], mob.id) : undefined;
  if (summon) g.say(summonLine(g, g.zoneDef(), summon, mob.name), 'dim');
  if (rareNode) g.say(`Un monstre rare rôde : ${mob.name}${elite ? ' (élite)' : ''} !`, 'gold');
  else if (elite) g.say(`${mob.name} se dresse devant ${you} : un élite !`, 'gold');
  else if (isRareRank(rank)) g.say(`Un monstre rare rôde : ${mob.name} !`, 'gold');
  else if (obj === 'escort') g.say(`Embuscade ! ${cap(task!.plan.names[line])} se met à l’abri.`, 'dim');
  else if (obj === 'gather') g.say(`Embuscade pendant la cueillette : ${mob.name} !`, 'dim');
  g.emit({ type: 'fight' });
}

/** What brings the creature a goal's line hunts, when it has no spawn point of its own (`summon`): null for an ordinary foe. */
function summonOf(goal: QuestGoal | undefined, mobId: string): QuestSummon | undefined {
  if (goal?.kind === 'kill') return goal.target === mobId ? goal.summon : undefined;
  if (goal?.kind === 'loot') return goal.from.find((f) => f.mob === mobId)?.summon;
  return undefined;
}

/** The chat line just before a summoned creature's fight (no delay, no draw: the pull plays as any other). */
function summonLine(g: Game, zd: ZoneDef, s: QuestSummon, name: string): Seg[] {
  if (s.by === 'quest') return [`${name} surgit.`];
  if (s.by === 'mob') return [`${s.id ? creatureName(g, zd, s.id) : 'Un monstre'} appelle ${name}.`];
  if (s.by === 'object') return [`${(s.id && g.content.objects[s.id]?.name) || 'Un objet'} : ${name} apparaît.`];
  const it = s.id ? g.content.items[s.id] : undefined;
  return it ? msg`Tu utilises ${it} : ${name} apparaît.` : [`Tu utilises un objet : ${name} apparaît.`];
}

/** What the render needs of a pack before it comes: a monster's picture and count, or the enemy players (foreseePack). */
export type PackLook = { kind: 'mob'; display: number; mob: string; mobs: number; elite: boolean } | { kind: 'pvp'; enemies: readonly PvpEnemy[] };

/**
 * The pack the walk now under way leads to, as nextStep would start it for the current step (null: the step is no pull, or
 * nextStep turns it into something else: a failed step, a node, an event, no target, a quest put off, a quest not taken, an ambush).
 * It draws nothing from the game: packRoll runs on a copy of the zone stream's state (the pull itself draws the same
 * numbers, as long as nothing moves in between), so the render can place the pack on the road before it comes.
 */
export function foreseePack(g: Game): PackLook | null {
  const z = g.zone;
  if (z.phase !== 'wait' && z.phase !== 'loot' && z.phase !== 'rest' && z.phase !== 'cast') return null;
  const node = z.track[z.outing];
  if (!node || node.failed) return null;
  if (node.kind === 'pvp') return node.pvp ? { kind: 'pvp', enemies: node.pvp } : null;
  if (node.kind === 'objective') {
    const t = z.task;
    if (!t || t.done || t.ambush || t.turns >= Z.quest.maxTurns) return null;
    const i = nextLine(g, t);
    if (i < 0) return null;
    const goal = t.plan.goals[i];
    if (goal.kind !== 'kill' && goal.kind !== 'loot' && goal.kind !== 'escort') return null;
    if (goal.kind !== 'escort') {
      if (!questTargets(g, t).length) return null;
      if (!groupedFor(g, t.plan.quest) && !questTargets(g, t).some((m) => !skullFoe(g, m))) return null;
    }
  } else if (node.kind !== 'fight' && node.kind !== 'rare') return null;
  // (buildParty makes the partners' gear when they have none: the forecast takes it back, the real pull makes it again.)
  const bare = g.group.filter((m) => !m.gear);
  let roll: PackRoll;
  try {
    roll = heroKeyPinned(g, () => packRoll(g, new Rng(g.rng.zone.state)));
  } finally {
    for (const m of bare) delete m.gear;
  }
  return { kind: 'mob', display: roll.pick.display, mob: roll.pick.id, mobs: roll.mobs, elite: roll.elite };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The faction the road's enemy players fight for: the other than the hero's. */
const enemySide = (g: Game): string => otherSide(g.content, g.player.race);

/**
 * A PvP step's fight (CONFIG.pvp): the group's units against the enemy players' (combat-party.ts enemyUnits), healer first,
 * on a fork of the pvp stream. No leeroy or AFK incident, no far-from-the-inn damage, no pull cut. Each enemy killed who isn't
 * gray to the hero is an honorable kill (the statistic, the achievements); the win gives no XP, coins or loot (pvpEnd).
 */
function pvpFightStart(g: Game, enemies: readonly PvpEnemy[]): void {
  const z = g.zone;
  const L = g.player.level;
  const ordered = [...enemies].sort((a, b) => Number(b.role === 'heal') - Number(a.role === 'heal'));
  const { party, units } = buildParty(g, null);
  const foes = enemyUnits(g, ordered);
  // A fall in the engine's opening blows (a ganker's first cast) waits until the fight exists.
  let live = false;
  let opening = 0;
  const early: Mate[] = [];
  const combat = newFight({
    content: g.content,
    rng: g.rng.pvp.fork(),
    party,
    foes,
    minding: false,
    log: g.combat.logOn,
    logMax: CONFIG.combat.logMax,
    potion: potionPocket(g),
    manaPotion: potionPocket(g, 'mana'),
    stones: stonePockets(g),
    buffs: buffsFor(g, HERO_ID),
    onBlow: blowHook(g),
    ...rezOptions(g, units),
    onFall: (u) => {
      stoneGone(g, u);
      const m = units.get(u.id);
      if (!m) return;
      if (live) fall(g, zf, m);
      else early.push(m);
    },
    onKill: (u) => {
      // (A pet is no honorable kill.)
      if (u.kind === 'pet') return;
      if (!honorable(L, u.level)) return g.say(`${u.name} meurt (gris pour toi : aucune victoire honorable).`, 'faint');
      if (live) zf.honor = (zf.honor ?? 0) + 1;
      else opening++;
      stat(g, 'honorKills');
      g.say(`${u.name} meurt : victoire honorable.`, 'gold');
      checkAch(g, 'hk');
    },
  });
  const zf: ZoneFight = {
    combat, t: 0, mobs: foes.length, elite: false, obj: null, line: -1, rareNode: false, label: '', inc: null, who: null, target: null, units,
    foeIds: foes.map((u) => u.id), ttkMs: Math.min(CONFIG.combat.maxMs, Math.round(1000 * ttk(party, foes))), seq: 0,
    mob: null, pvp: ordered, pvpPets: enemyPets(g, ordered), level: Math.max(...ordered.map((e) => e.level)), rank: 'normal', shape: 'humanoid', name: ordered[0].name, color: '#c0392b',
  };
  z.phase = 'come';
  z.t = 0;
  z.mobX = Z.pace.mobStartX;
  z.fight = zf;
  zf.target = frontTarget(zf);
  if (opening) zf.honor = opening;
  const names = g.combat.names;
  names.clear();
  for (const u of [...party, ...foes, ...combat.totems]) names.set(u.id, units.get(u.id)?.name ?? u.name);
  stat(g, 'pvpFights');
  const you = g.group.length > 1 ? 'vous' : 'toi';
  const [e] = ordered;
  if (e.ganker) g.say(`${e.name} (${className(g.content, e.cls, e.gender)} ${isSkull(L, e.level) ? '??' : e.level}) fond sur ${you} : bien plus fort que ${you} !`, 'red');
  else if (ordered.length > 1) g.say(`Des joueurs ${deSide(enemySide(g))} attaquent !`, 'red');
  else g.say(`Un joueur ${deSide(enemySide(g))} attaque !`, 'red');
  g.emit({ type: 'fight' });
  live = true;
  for (const m of early) fall(g, zf, m);
}

/**
 * A PvP fight is over, won (the enemies fell) or `fled` (the survivors rode off after CONFIG.pvp.fleeMs): the step counts as
 * passed, with no XP, reputation, coins, loot or skinning; the honorable kills were counted as the enemies fell.
 */
function pvpEnd(g: Game, f: ZoneFight, fled = false): void {
  const z = g.zone;
  closeFight(g, f);
  stat(g, 'pvpWins');
  const n = f.honor ?? 0;
  const kills = n ? `${n} victoire${n > 1 ? 's' : ''} honorable${n > 1 ? 's' : ''}` : 'aucune victoire honorable';
  if (!fled) g.say(`${f.pvp!.length > 1 ? `Les joueurs ${deSide(enemySide(g))} sont vaincus` : `Le joueur ${deSide(enemySide(g))} est vaincu`}. Aucune XP ni butin : ${kills}.`, 'gold');
  z.t = 0;
  g.touch('tracker', 'hud');
  markStep(g);
  if (g.group.some((m) => m.hp <= 0)) {
    z.phase = 'fallen';
    z.t = 0;
    fallenLine(g);
    g.touch('party');
    return;
  }
  lootDone(g);
}

/** The enemy players ride off after CONFIG.pvp.fleeMs (no healer stalemate): the step counts as won, with no more honor. */
function pvpFlee(g: Game, f: ZoneFight): void {
  g.say(`Les joueurs ${deSide(enemySide(g))} prennent la fuite.`, 'gold');
  // The fight is over for the hero, though the engine did not end it (potion.ts inFight reads `over`).
  f.combat.over = 'win';
  pvpEnd(g, f, true);
}

/**
 * A PvP step that came within view (CONFIG.zone.outing.seen steps ahead) is announced once, in red: the player who spots it can
 * hearth home before it. Read every tick, so a new outing, a stretched one and a reloaded one all say it (`revealed` is saved).
 */
function revealPvp(g: Game): void {
  const z = g.zone;
  for (let i = z.outing; i < z.track.length && stepSeen(z, i); i++) {
    const n = z.track[i];
    if (n.kind !== 'pvp' || n.revealed || n.done || n.failed) continue;
    n.revealed = true;
    const k = i - z.outing;
    const who = deSide(enemySide(g));
    g.say(k <= 0 ? `Des joueurs ${who} t’attendent sur la route.` : `Des joueurs ${who} rôdent sur la route (dans ${k} étape${k > 1 ? 's' : ''}).`, 'red');
    g.touch('tracker', 'save');
  }
}

/** A member's role in the fight: the hero's is their solo style, a partner's their role. */
export const roleOf = (g: Game, m: Mate): Role => (m.me ? g.hero.style : m.role);

/**
 * Whom the front monster hits now (the engine's threat decides): the Mate its current target stands for, else the one it
 * hit last while they stand, else the first of the group on their feet. Null when nobody stands.
 */
export function frontTarget(f: ZoneFight): Mate | null {
  for (const id of f.foeIds) {
    const foe = f.combat.units.get(id);
    if (!foe?.alive || !foe.target) continue;
    const m = f.units.get(foe.target);
    if (m && m.hp > 0) return m;
  }
  if (f.target && f.target.hp > 0) return f.target;
  for (const m of f.units.values()) if (!m.pet && m.hp > 0) return m;
  return null;
}

/** The fight is over (won or lost): its meters are the last fight's, and nobody keeps its rage. */
function closeFight(g: Game, f: ZoneFight): void {
  g.combat.fightMeters = new Map([...f.combat.units].map(([id, u]) => [id, u.meter]));
  clearPower(f.units);
}

/**
 * A member falls mid-fight (the engine's `onFall`). The hero's death costs the gear its 10 % here; the fight goes on
 * with the rest. Nobody left on their feet (the pets don't count): the wipe.
 */
function fall(g: Game, f: ZoneFight, m: Mate): void {
  m.hp = 0;
  g.touch('party');
  if (m.pet && m.creature) g.say(isHeroPet(g, m) ? 'Ton démon est mort.' : `${m.name} est mort.`, 'red');
  else if (m.pet) g.say(isHeroPet(g, m) ? 'Ton familier est mort.' : `Le familier ${ofOwner(m.owner!)} est mort.`, 'red');
  else if (m.me) {
    g.say('Tu es mort.', 'red');
    g.emit({ type: 'death' });
    stat(g, 'deaths');
    // The price of death: the Forge's bill (CONFIG.wear.death), once per death; a player's kill wears nothing (Classic's rule).
    if (f.pvp) {
      stat(g, 'pvpDeaths');
      g.say('Tué par un joueur : ton équipement ne s’use pas.', 'faint');
    } else deathWear(g);
  } else g.say(`${m.name} est ${m.gender === 'f' ? 'morte' : 'mort'}.`, 'red');
  f.target = frontTarget(f);
  if (!f.combat.party.some((u) => u.alive && u.kind !== 'pet')) death(g);
}

/** The wipe: nobody stands. The group's ghosts run back from the inn. */
function death(g: Game): void {
  const z = g.zone;
  if (z.fight) closeFight(g, z.fight);
  z.phase = 'dead';
  z.t = 0;
  g.group.forEach((m) => (m.hp = 0));
  petsSet(g, 0);
  if (g.group.length > 1) g.say('Le groupe a été vaincu.', 'red');
  ghostLine(g);
  // Killed by players: they ride off, and the step is lost (the ghost run reads the outing's step: it doesn't move).
  if (z.fight?.pvp) {
    const node = z.track[z.outing];
    if (node) node.failed = true;
    g.say(`Les joueurs ${deSide(enemySide(g))} repartent.`, 'faint');
    g.touch('tracker', 'save');
  }
  // Dying on a quest objective: start it over after the resurrection, or give it up.
  const t = z.fight?.obj ? z.task : null;
  if (!t) return;
  t.tries++;
  t.ready = false;
  // An escort starts over: its ambushes are fought again.
  const line = z.fight!.line;
  if (line >= 0 && t.plan.goals[line].kind === 'escort') t.got[line] = 0;
  if (t.tries >= Z.quest.maxTries) giveUp(g, t, `${z.fight!.name} est trop fort pour ${g.group.length > 1 ? 'ton groupe' : 'toi'}`);
  g.touch('tracker');
}

/**
 * The quest in hand is given up: said, put behind the zone's others (questOver), what was collected kept in the bag and its given item
 * gone (quest-items.ts giveUpItems), its step lost.
 */
export function giveUp(g: Game, t: ZoneTask, why: string): void {
  const z = g.zone;
  g.say(`Tu renonces à la quête « ${t.plan.name} » : ${why}.`, 'faint');
  questOver(g, t.plan.quest, true);
  giveUpItems(g, t.plan.def);
  questGroupEnd(g, t.plan.quest);
  const node = z.track[z.outing];
  if (node) node.failed = true;
  z.task = null;
  g.touch('save', 'tracker', 'inventory');
}

/** The hero's ghost sets off from the inn. */
function ghostLine(g: Game): void {
  const k = g.zone.outing;
  g.say(`Ton fantôme repart de ${innOf(g.zoneDef())} : ${k ? `${k} étape${k > 1 ? 's' : ''} de route jusqu’à ton corps…` : 'ton corps est tout près.'}`, 'faint');
}

/** « A, B et C ». */
const andList = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0]);

/** The fight is won with someone down: who resurrects them, or whose ghost runs back. */
function fallenLine(g: Game): void {
  const others = g.group.filter((m) => m.hp <= 0 && !m.me).map((m) => m.name);
  const meDead = g.group[0].hp <= 0;
  const rez = rezzer(g);
  if (rez) {
    if (rez.me) g.say(`Tu ressuscites ${andList(others)}.`, 'faint');
    else if (meDead) g.say(`${rez.name} te ressuscite${others.length ? `, ainsi que ${andList(others)}` : ''}.`, 'faint');
    else g.say(`${rez.name} ressuscite ${andList(others)}.`, 'faint');
  } else if (meDead) ghostLine(g);
  else g.say(others.length > 1 ? `Les fantômes de ${andList(others)} repartent de l’auberge : le groupe les attend.` : `Le fantôme de ${others[0]} repart de l’auberge : le groupe l’attend.`, 'faint');
}

/* ---------- loot ---------- */

/**
 * What waits in the loot window for the hero (sim/loot-window.ts): loot nobody keeps (grays, trade goods, what no one in
 * the group can use), for the innkeeper, and the hero's share of usable gear (`won`).
 */
export type Pickup = LootDrop[];

/**
 * One kill's worth of a monster's loot table. Its quest rows drop (Classic's rule) while the hero holds a quest that still needs
 * the item: the bag and what the earlier kills of the fight dropped (the round's `rolled`, not in the bag yet) hold less than the line asks.
 * The rows' conditions are the hero's and a Unique item stops at the count the hero can hold (loot-conditions.ts heroLooter: the round
 * also counts the Unique copies the fight dropped, and says a cut copy's line once).
 */
function mobDrops(g: Game, f: { mob: MobDef }, round: LootRound = lootRound()): Array<{ it: Item; count: number }> {
  const out: Array<{ it: Item; count: number }> = [];
  const wants = (item: string, pending: number): boolean => wantsQuestItem(g, item, pending + (round.rolled.get(item) ?? 0));
  const drops = rollLoot(g.rng.loot, g.content, f.mob.loot, heroLooter(g, round, wants));
  for (const d of drops) {
    const it = instantiate(g.content, d.id, g.rng.loot);
    if (!it) continue;
    out.push({ it, count: d.count });
    if (it.kind === 'quest' || g.content.items[d.id]?.unique) noteDrop(round, d.id, d.count);
  }
  return out;
}

/** The hero's drop in the loot window: their own gear and the bags they would wear as `won` (auto-equip, the loot log), the rest for the innkeeper. */
function heroDrop(g: Game, it: Item, count: number, pickup: Pickup): void {
  if ((it.slot && it.quality !== 'gray' && usable(g, it)) || (it.quality !== 'gray' && bagUp(g, it))) pickup.push({ it, count: 1, won: true });
  else pickup.push({ it, count });
}

/** A partner's gear won (a roll, their turn): the loot log, and a partner on the road likes you more. */
function mateGets(g: Game, m: Mate, it: Item, how: string): void {
  addLoot(g, it, m.name, how);
  mateGot(g, m, it);
  if (m.temp) m.affinity = (m.affinity ?? Z.affinity.start) + Z.affinity.perItem;
}

/**
 * Group Loot's roll (CONFIG.zone.groupLoot), settled at once: a ninja Needs everything and takes it; else those who can
 * use it Need (the hero by `usable`, a partner by `mateNeeds`: it suits them and is an upgrade for their gear) and one of them wins, else everyone Greeds and anyone
 * wins (the hero's Greed on what they can't use goes to the innkeeper).
 */
function groupRoll(g: Game, it: Item, pickup: Pickup, leavers: Set<Mate>): void {
  const r = g.rng.loot;
  const nin = g.group.find((m) => m.traits.includes('ninja'));
  if (nin) {
    know(g, nin, 'ninja');
    g.say(msg`${nin.name} a fait Besoin sur ${it} et le remporte.`, 'gold', 'loot');
    addLoot(g, it, nin.name, 'Besoin (ninja)');
    mateGot(g, nin, it);
    const others = g.group.filter((m) => !m.me && m !== nin);
    g.say(`[Groupe] ${others.length ? `${r.pick(others).name} : ${g.content.barks.zoneNinjaComplaint}` : `${nin.name} : ${g.content.barks.ninjaBrag}`}`, 'party');
    nin.affinity = (nin.affinity ?? Z.affinity.start) + Z.affinity.ninja;
    return;
  }
  // A bag that adds cells is the hero's to Need; the partners model no inventory, so they never do.
  // A greedy partner Needs whatever their class can wear at their level (loot.ts), a piece no use to their role too.
  const greedy = (m: Mate): boolean => !m.me && m.traits.includes('greedy') && !!it.slot && !isBag(it) && !isCosmetic(it) && !mateHas(g, m, it) && canWear(it, g.content, m.cls, m.level ?? g.player.level, mateTalents(g, m));
  const needs = (m: Mate): boolean => (isBag(it) ? !!m.me && bagUp(g, it) : m.me ? usable(g, it) && !isCosmetic(it) : mateNeeds(g, m, it) || greedy(m));
  let need = it.slot || isBag(it) ? g.group.filter(needs) : [];
  for (const m of need) if (!m.me && m.traits.includes('greedy') && !mateNeeds(g, m, it)) learn(g, m, 'greedy', true);
  // A generous partner leaves what the hero Needs to them (the dungeon's rule): they pass, and the hero learns it.
  if (need.some((m) => m.me)) {
    for (const m of need.filter((x) => !x.me && x.traits.includes('generous') && mateNeeds(g, x, it))) {
      if (!m.known.includes('generous')) {
        learn(g, m, 'generous');
        g.say(msg`[Groupe] ${m.name} : « Prends-le, ${it} te va mieux. » (${g.content.traits.generous})`, 'party');
      }
      need = need.filter((x) => x !== m);
    }
  }
  const w = r.pick(need.length ? need : g.group);
  const how = need.length ? 'Besoin' : 'Cupidité';
  if (w.me) heroDrop(g, it, 1, pickup);
  else {
    g.say(msg`${w.name} remporte : ${it} (${how}).`, 'faint', 'loot');
    mateGets(g, w, it, how);
  }
  // A ragequitter who Needed and lost the roll may leave (the dungeon's lever); it happens once the corpse is done with.
  for (const m of need) {
    if (m === w || m.me || !(m.temp || m.comp) || !m.traits.includes('ragequit') || stays(m, false)) continue;
    if (r.chance(leaveChance(g, m, CONFIG.tags.rules.ragequit.leaveOnLostNeed ?? 0))) leavers.add(m);
  }
}

/** The player learns a tag of a partner on the road (Mate.known, and a guild member's saved record); `say` the tag's line when it is new. */
function learn(g: Game, m: Mate, tag: Trait, say = false): void {
  const gm = !m.me && (m.guild || m.comp) ? g.member(m.name) : undefined;
  if (gm) knowMember(g, gm, tag, false);
  if (m.known.includes(tag)) return;
  know(g, m, tag);
  const line = g.content.barks.tagFound[tag];
  if (say && line) g.say(fill(line, { who: m.name }), 'dim');
}

/**
 * One corpse's (or a road chest's) drops by Classic's Group Loot: alone, everything is the hero's; in a group, an item
 * of `rollFrom` or better is rolled for (groupRoll), and the rest goes to the corpse's looter, one member in turn
 * (drawn, like a dungeon's pickUp): the hero's waits in the loot window, a partner's is said in one line.
 */
export function corpseLoot(g: Game, drops: ReadonlyArray<{ it: Item; count: number }>, pickup: Pickup): void {
  if (g.group.length <= 1) {
    for (const d of drops) heroDrop(g, d.it, d.count, pickup);
    return;
  }
  const looter = g.rng.loot.pick(g.group);
  const theirs: Array<{ it: Item; n: number }> = [];
  const leavers = new Set<Mate>();
  for (const d of drops) {
    // A quest item is the hero's alone (the mates don't want it; it drops for their quest), while the quest still needs it: the
    // fight's drops waiting in the loot window count (past the count it is an ordinary drop, #164).
    if (isForQuest(g, d.it, pickup.reduce((n, w) => n + (w.it.id === d.it.id ? w.count : 0), 0))) heroDrop(g, d.it, d.count, pickup);
    else if (QUALITIES.indexOf(d.it.quality) >= QUALITIES.indexOf(Z.groupLoot.rollFrom)) groupRoll(g, d.it, pickup, leavers);
    else if (looter.me) heroDrop(g, d.it, d.count, pickup);
    else {
      theirs.push({ it: d.it, n: d.count });
      if (d.it.slot && d.it.quality !== 'gray') mateGets(g, looter, d.it, 'Ramassé');
    }
  }
  if (theirs.length) g.say([`${looter.name} reçoit `, ...listSegs(theirs), '.'], 'faint', 'loot');
  // The ragequitters who lost a Need leave in anger: a line, and no offer to recruit them.
  for (const m of leavers) {
    if (!g.group.includes(m)) continue;
    learn(g, m, 'ragequit', true);
    g.say(`[Groupe] ${m.name} : ${g.rng.loot.pick(g.content.barks.ragequitLeaves)}`, 'party');
    zoneLeave(g, m, 'a quitté le groupe.', false);
  }
}

/** The hero's part of a group's coins (Classic's: split evenly, the remainder lost). */
export const coinShare = (g: Game, copper: number): number => Math.floor(copper / Math.max(1, g.group.length));

/* ---------- quests ---------- */

/** Where the road met someone, for a contact's last meeting: the zone's name. */
const roadMeeting = (g: Game): { how: 'road'; where: string } => ({ how: 'road', where: zoneById(g.content, g.player.zone)?.name ?? g.player.zone });

/**
 * The group has fallen (a wipe: its ghost run is over, zoneStep 'dead'; a won fight with someone down is no wipe, as in a dungeon): the
 * dungeon's wipe moments on the road, one lever each, on the zone stream. A toxic partner looks for someone to blame (their line; the guild member walking along who
 * isn't toxic loses `toxic.wipeLoyalty`); a quitter tank may leave (`quitter.leaveOnWipe`, dead or alive); at most one tryharder, the
 * first whose roll succeeds (`tryhard.leaveOnWipe`). A loyal or a casual one stays (`stays`); a guild member's chance is `memberLeaveK` of
 * it. A road partner (`temp`) and the companion (`comp`) both leave: the companion loses loyalty and sulks (guild.ts memberLeftRoad).
 */
function groupFell(g: Game): void {
  const r = g.rng.zone;
  const R = CONFIG.tags.rules;
  const b = g.content.barks;
  for (const t of g.group.filter((m) => !m.me && m.traits.includes('toxic'))) {
    learn(g, t, 'toxic', true);
    g.say(`[Groupe] ${t.name} : ${r.pick(b.toxicWipe)}`, 'party');
    for (const m of g.group) {
      const gm = m !== t && !m.me && !m.traits.includes('toxic') && (m.guild || m.comp) ? g.member(m.name) : undefined;
      if (gm) gm.loyalty = clamp(gm.loyalty + (R.toxic.wipeLoyalty ?? 0), 0, 100);
    }
    g.touch('guild');
  }
  const quitter = g.group.find((m) => (m.temp || m.comp) && m.role === 'tank' && m.traits.includes('quitter') && !stays(m, true));
  if (quitter && r.chance(leaveChance(g, quitter, R.quitter.leaveOnWipe ?? 0))) {
    learn(g, quitter, 'quitter', true);
    zoneLeave(g, quitter, b.quitterLeaves);
  }
  for (const m of [...g.group]) {
    if (!(m.temp || m.comp) || !m.traits.includes('tryhard') || stays(m, true)) continue;
    if (!r.chance(leaveChance(g, m, R.tryhard.leaveOnWipe ?? 0))) continue;
    learn(g, m, 'tryhard', true);
    g.say(`[Groupe] ${m.name} : ${r.pick(b.tryhardLeaves)}`, 'party');
    zoneLeave(g, m, 'a quitté le groupe.');
    break;
  }
}

function zoneLeave(g: Game, m: Mate, text: string, offer = true): void {
  g.group = g.group.filter((x) => x !== m);
  g.say(`${m.name} ${text}`, 'dim');
  if (m.comp) {
    const gm = g.member(m.name);
    if (gm) memberLeftRoad(g, gm);
  }
  // A carry goes back to their own level, and another guild's stays in it: no one to recruit (nor one who leaves in anger: `offer` false).
  if (offer && m.forQuest == null && !m.comp && !m.known.includes('ninja') && !m.traits.includes('carry') && !m.rivalGuild) {
    // The guild's renown does not admit them: no offer (no draw), but a contact.
    if (renownRefusal(g, m)) addContact(g, m, { why: 'renown', met: roadMeeting(g) });
    else {
      g.zone.offer = m;
      answerOffer(g);
    }
  }
  g.touch('party', 'pops');
}

/**
 * « Recrutement » (settings.recruitPolicy) answers a leaving partner's offer at once, so no popup waits: `all` recruits
 * them while the roster has room (else lets them go, quietly), `good` recruits one whose good trait
 * was found out and who showed no bad one (guild.ts policyRecruits; a full list says why) and lets the others go;
 * `manual` leaves the offer to the player.
 */
function answerOffer(g: Game): void {
  const m = g.zone.offer;
  const pol = g.settings.recruitPolicy;
  if (!m || pol === 'manual') return;
  if (policyRecruits(pol, m) && (pol === 'good' || !recruitBlock(g))) recruitOffer(g);
  else dismissOffer(g);
}

/** One of a zone partner's own quests done (alongside the hero's, or on its own: markStep): one less, and they like you more. */
function partnerQuest(m: Mate): void {
  m.questsLeft = (m.questsLeft ?? 1) - 1;
  m.questSteps = 0;
  m.affinity = (m.affinity ?? Z.affinity.start) + Z.affinity.perQuest;
}

/** The level a quest counts at: its own, else the zone's band held to the hero. */
const questLevel = (g: Game, plan: QuestPlan): number => plan.level ?? zoneLevel(g.player.level, g.zoneDef());

/**
 * A quest's XP: its own (Classic's) or the genre's for its level, what it is still worth over its level (Classic's decay);
 * rounded like the game's. Nothing else: no distance, no share. Quest XP isn't shared, and a group adds nothing to it
 * (Classic's): a member along gets their own, at their level `L` (guild.ts sharedXp). `_at` (the step) is unused since
 * v121 (the distance pays no XP); it stays so the callers' argument order does.
 */
export function questXp(g: Game, plan: QuestPlan, _at: number = g.zone.outing, L: number = g.player.level): number {
  const ql = questLevel(g, plan);
  const full = plan.xp ?? questXpBase(ql);
  return roundQuestXp(full * questLevelK(L, ql));
}

/**
 * A quest's money: the dump's own (Classic's) and nothing else (issue #43, 2026-11-16): a quest the dump pays nothing
 * (about 71 % of them) pays no gold, there is no genre's table to fall back on (scale.ts `questMoney` stays for the
 * rares and the dashboard).
 */
export const questGold = (_g: Game, plan: QuestPlan): number => Math.round(plan.money ?? 0);

/**
 * Of a choice of rewards (a quest's, Classic's), the hero's pick: the biggest upgrade (items.ts bestSlot's gain), else
 * the one worth the most to sell, the first on a tie. Null when none of the ids is the world's. The template, unrolled (the reward then rolls its suffix: questReward).
 */
export function questPick(g: Game, ids: readonly string[]): Item | null {
  const items = ids.flatMap((id) => instantiate(g.content, id) ?? []);
  const gain = (it: Item) => (usable(g, it) ? (bestSlot(g.player, it, g.content)?.gain ?? 0) : 0);
  const up = items.filter((it) => gain(it) > 0);
  const by = (k: (it: Item) => number) => (a: Item | null, b: Item) => (!a || k(b) > k(a) ? b : a);
  return up.length ? up.reduce(by(gain), null) : items.reduce(by((it) => it.price), null);
}

/**
 * The food and drink a reward brings, as the hero gets them: by kind (a hero who doesn't drink gets food for the drink),
 * of the tier carried (none carried: the tier the innkeeper would sell them, Player.supplyPick's). For the frames, and
 * what questReward adds (up to CONFIG.supplies.max).
 */
export function rewardSupplies(g: Game, R: QuestReward): Array<{ kind: MealKind; n: number; tier: SupplyTier }> {
  const p = g.player;
  const n: Record<MealKind, number> = { food: 0, drink: 0 };
  n.food += Math.max(0, R.food ?? 0);
  n[supplyKinds(g).includes('drink') ? 'drink' : 'food'] += Math.max(0, R.drink ?? 0);
  return (['food', 'drink'] as const).filter((k) => n[k] > 0).map((kind) => ({ kind, n: n[kind], tier: p.supplies[kind] ? carriedTier(g, kind) : pickedTier(g, kind) }));
}

/**
 * A quest's own reward (QuestDef.reward: Classic's), the hero's alone: the items given and the pick of
 * a choice, straight to them like a purchase (an upgrade worn, else the bag; what the class can't use is junk the
 * innkeeper buys at night); food and drink to the supplies, up to CONFIG.supplies.max (rewardSupplies).
 */
function questReward(g: Game, plan: QuestPlan): void {
  const R = plan.reward;
  const p = g.player;
  const tally = g.zone.rewards;
  const give = (it: Item | null): void => {
    if (!it) return;
    g.say(msg`Récompense : ${it}.`, 'gold', 'loot');
    addBag(g, it);
    addLoot(g, it, ME, 'Quête');
    tally.items[it.quality]++;
  };
  for (const id of R.items ?? []) give(instantiate(g.content, id, g.rng.loot));
  // The pick is among unrolled templates; only the chosen reward rolls its suffix.
  // (A Unique choice the hero holds can't be picked: the turn-in is refused when all of them are held, quest-items.ts rewardBlock.)
  const open = R.choices?.filter((id) => !atUniqueLimit(g, id));
  const chosen = open?.length ? questPick(g, open) : null;
  if (chosen) give(instantiate(g.content, chosen.id!, g.rng.loot));
  let more = false;
  for (const { kind, n, tier } of rewardSupplies(g, R)) {
    const add = Math.min(n, CONFIG.supplies.max - p.supplies[kind]);
    if (add <= 0) continue;
    p.supplyLevel[kind] = tier.level;
    p.supplies[kind] += add;
    tally[kind] += add;
    more = true;
    g.say(msg`Récompense : ${add} × ${tierRef(g.content, tier)}.`, 'gold', 'loot');
  }
  if (more || R.items?.length || R.choices?.length) g.touch('inventory', 'hud', 'save', 'tracker', 'shop');
}

/** The quest's reward, then the quest list moves on and partners count it. */
function questDone(g: Game, plan: QuestPlan): void {
  const z = g.zone;
  const p = g.player;
  const zd = g.zoneDef();
  // The ender takes the quest's items (and its cost) first: their cells are free for the reward.
  turnInItems(g, plan.def);
  const xp = questXp(g, plan);
  // At the level cap a quest pays its RewMoneyMaxLevel in place of the XP (CMaNGOS Player::RewardQuest), on top of its own money.
  const cash = questGold(g, plan) + (p.level >= CONFIG.levels.max ? (plan.def.moneyMax ?? 0) : 0);
  // Its reputation with each faction it rewards, said with the reward (at the level cap, in place of the XP).
  const repText = questReps(g, plan)
    .flatMap(({ faction, points }) => {
      const rep = gainReputation(g, faction.id, points);
      return rep ? [`+${thousands(rep)} réputation auprès ${ofName(faction.name)}`] : [];
    })
    .join(', ');
  if (p.level >= CONFIG.levels.max) {
    const reward = [repText, cash ? money(cash) : ''].filter(Boolean).join(' et ');
    g.say(`Quête terminée : ${plan.name}.${reward ? ` ${reward}.` : ''}`, 'gold');
  } else {
    gainXP(g, xp, `Quête terminée : ${plan.name}. +${thousands(xp)} XP${cash ? ` et ${money(cash)}` : ''}.`, 'gold');
    if (repText) g.say(`${repText}.`, 'faint');
  }
  // Its own reward (Classic's): after the XP, so an item for the level just reached is worn at once.
  questReward(g, plan);
  p.gold += cash;
  stat(g, 'goldQuests', cash);
  stat(g, 'questsDone');
  z.quests++;
  const wasDone = zoneProgress(g, zd)[0];
  questOver(g, plan.quest, false);
  const [done, all] = zoneProgress(g, zd);
  if (done === all && wasDone < all) g.say(`Tu as terminé toutes les quêtes ${ofName(zd.name)} !`, 'gold', undefined, 'zone');
  checkAch(g, 'quests');
  checkAch(g, 'lore', zd.id);
  for (const m of g.group) if (m.temp && m.forQuest == null) partnerQuest(m);
  // The companion did it too: its XP at their level.
  sharedXp(g, g.group, (level) => questXp(g, plan, z.outing, level));
  g.touch('party', 'tracker', 'save', 'hud');
  g.group.filter((m) => m.temp && m.forQuest == null && (m.questsLeft ?? 0) <= 0).forEach((m) => zoneLeave(g, m, g.content.barks.partnerLeaves));
  questGroupEnd(g, plan.quest);
}

/** The kills of a fight count on the quest in hand: every monster of the pull is a kill of its target or a credit (a kill line's count, capped). */
function questKills(g: Game, t: ZoneTask, mobId: string, n: number): void {
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind !== 'kill' || !(goal.target === mobId || goal.credit?.includes(mobId))) return;
    const before = t.got[i] ?? 0;
    t.got[i] = Math.min(goal.count, before + n);
    if (t.got[i] === before) return;
    g.say(`${t.plan.names[i]} : ${t.got[i]}/${goal.count}`, 'dim', 'loot');
    g.emit({ type: 'questItem', by: 'kill' });
    g.touch('tracker');
  });
}

/** What the bag holds of the quest's item lines is said when it grows (« Tough Wolf Meat : 5/8 »), once the loot is in. */
function questItemsSaid(g: Game, t: ZoneTask): void {
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind !== 'loot' && goal.kind !== 'gather') return;
    const now = goalGot(g, t, i);
    if (now <= (t.got[i] ?? 0)) return t.got[i] = now;
    t.got[i] = now;
    g.say(`${t.plan.names[i]} : ${now}/${goal.count}`, 'dim', 'loot');
    g.emit({ type: 'questItem', by: goal.kind === 'gather' ? 'object' : 'kill' });
    g.touch('tracker');
  });
}

function fightEnd(g: Game): void {
  const z = g.zone;
  const r = g.rng.zone;
  const f = z.fight!;
  if (f.pvp) return pvpEnd(g, f);
  closeFight(g, f);
  const mob = f.mob!;
  const L = g.player.level;
  // At the level cap, no XP: the kill says its reputation instead, when the zone has a faction.
  const capped = L >= CONFIG.levels.max;
  // A hero lying dead at the kill gets no XP (the genre's rule); the quest and the loot are theirs still.
  const down = g.group[0].hp <= 0;
  // Gray to the group's highest member standing: the others earn half (Classic's rule, guild.ts grayTop).
  const standing = g.group.filter((m) => m.hp > 0);
  const top = grayTop(L, standing, f.level);
  const half = top ? CONFIG.levels.grayGroup : 1;
  // Shared by the standing members' levels (Classic's group XP, CONFIG.zone.xpGroupRate); a hero down has no share. The kill is
  // CMaNGOS's XP::Gain: BaseGain × 2 for an elite × the creature's ExperienceMultiplier (xpK); no bonus for a rare, none for the distance.
  const rate = Z.xpGroupRate[standing.length] ?? Z.xpGroupRate[Z.xpGroupRate.length - 1];
  const xpK = g.content.creatures[mob.id]?.xpK ?? 1;
  const killXp = (level: number) =>
    Math.round(mobXp(level, f.level, f.elite, xpK) * f.mobs * rate * (xpSplit(L, standing, level) / Math.max(1, standing.length)) * half);
  const xp = capped || down ? 0 : killXp(L);
  const fac = factionOfZone(g);
  const rep = fac ? gainReputation(g, fac.id, killRep(g, f)) : 0;
  // Coins: the monster's own range (beasts carry none), the hero's share of them. They wait in the loot window.
  const range = mob.gold;
  const coins = coinShare(g, Math.round((range[0] + r.int(range[1] - range[0] + 1)) * f.mobs));
  const what = f.elite ? `${f.name} tombe !` : `${f.mobs > 1 ? `${f.mobs} × ${f.name} vaincus` : `${f.name} meurt`}.`;
  const halved = top ? ` (moitié : gris pour ${top.name})` : '';
  gainXP(g, xp, `${what} ${xp ? `+${thousands(xp)} XP${halved}` : capped && rep ? `+${thousands(rep)} réputation` : down ? 'Tu étais mort : aucune XP' : 'Aucune XP'}.`);
  // A member standing at the kill earns it at their level (gray to them: nothing).
  sharedXp(g, standing, killXp);
  const pickup: Pickup = [];
  const round = lootRound();
  for (let k = 0; k < f.mobs; k++) corpseLoot(g, mobDrops(g, { mob }, round), pickup);
  // The quest in hand counts the kills (its targets and their credits), wherever the pull came from.
  if (z.task && !z.task.done) questKills(g, z.task, mob.id, f.mobs);
  // A rare (a rare step's, a rare quest's, or met in an ordinary fight) is away for its respawn, and counts in the collection.
  stat(g, 'kills', f.mobs);
  if (f.elite) stat(g, 'elites', f.mobs);
  if (isRareRank(f.rank)) rareKilled(g, mob);
  if (f.inc === 'leeroy' && f.who) f.who.affinity = (f.who.affinity ?? Z.affinity.start) + Z.affinity.leeroy;
  z.t = 0;
  g.touch('tracker', 'hud');
  // The step's bookkeeping at once (the objective's progress, the step counted); what comes next waits for the loot
  // window (lootDone), which reads the bag for the items a quest asks and finds the objective met. An objective met
  // waits for its turn-in (the reward frame, after the loot window), which counts the step.
  const t = f.obj ? z.task : null;
  if (t) {
    t.turns++;
    if (f.obj === 'escort' && f.line >= 0) t.got[f.line] = (t.got[f.line] ?? 0) + 1;
    // The kills and ambushes may have met the objective already (its items, if any, are read once the loot window is closed: lootDone).
    if (nextLine(g, t) < 0) t.done = true;
  } else markStep(g);
  // The group stands at the bodies while the loot window is open (nothing to loot: on at once).
  const opened = openLoot(g, f.name, 'kill', coins, pickup);
  // Someone lies dead: the loot waits on the corpse until the resurrection or the ghost run is over (zoneStep 'fallen').
  if (g.group.some((m) => m.hp <= 0)) {
    if (opened && g.loot) g.loot.held = true;
    z.phase = 'fallen';
    z.t = 0;
    fallenLine(g);
    g.touch('party');
    return;
  }
  if (opened) {
    z.phase = 'loot';
    z.t = 0;
    return;
  }
  lootDone(g);
}

/**
 * The loot window is closed (or there was none): what the step's end leads to, from the state (nothing new is saved).
 * A quest whose objective is met: its turn-in (the reward frame). A quest in hand is its objective going on: waves and
 * ambushes don't wait for a meal, collecting may rest; else the step was counted, and the next one comes (the inn after
 * the last). The walk to it is skipped for the time the group stood there (`z.t` in the `loot` phase): it already stood.
 */
function lootDone(g: Game): void {
  const z = g.zone;
  // The corpses of a fight won are looked at once for a skinning, a cast per corpse and a second loot window (sim/professions.ts).
  const f = z.fight;
  if (f && !f.skinned && f.combat.over === 'win') {
    f.skinned = true;
    if (f.mob?.skin) {
      const req = skinReq(f.level);
      const who = gathererFor(g, 'skinning', req);
      if (who) {
        z.cast = { line: null, spell: 0, ms: 0, why: 'skin', from: 0, gather: { prof: 'skinning', who, req, left: f.mobs, pickup: [], name: f.name, src: 'skin', loot: f.mob.skin, uses: 0 } };
        return startGather(g);
      }
      if (heroShort(g, 'skinning', req)) g.say(`Il te faudrait ${profName(g.content, 'skinning')} (${req}) pour dépecer ${f.name}.`, 'faint');
    }
  }
  const stood = z.phase === 'loot' ? z.t : 0;
  // The group stood out of combat at the corpse and regenerated as in Classic, counted here once: the walk then skips that much of itself (walkSkipped) and regenerates only what it still walks.
  if (stood > 0) walkRegen(g, stood);
  const t = z.task;
  // What the bag holds is what the quest counts: said now, and the objective met when every line is (an ambush first, if the gathering drew one).
  if (t && z.track[z.outing]?.kind === 'objective' && !t.done) {
    questItemsSaid(g, t);
    if (!t.ambush && nextLine(g, t) < 0) t.done = true;
  }
  if (t?.done) return startTurnIn(g);
  // The next pull, ambush or event comes at once, unless the hero is under what it costs (restOrWait: the meal's floor).
  if (t) return restOrWait(g, stood);
  afterStep(g, stood);
}

/**
 * What the objective step `n` (the current one) plays as an event instead of a fight, from the quest's next line: a gathering or a use
 * (`gather`, with its goal), a place to discover (`explore`), the ender walking onto the road for a quest with nothing else to do
 * (`deliver`); null for a fight, a met objective (its turn-in), or any other step. The road reads it (render/walk.ts, road-nodes.ts).
 */
export function objectiveEvent(g: Game, n: OutingNode | undefined): { kind: 'gather' | 'explore' | 'deliver'; goal: number } | null {
  const z = g.zone;
  if (!n || n.kind !== 'objective' || !n.plan) return null;
  // The quest in hand when the step is the current one; else (not taken yet) the first line it will ask.
  const t = n === z.track[z.outing] ? z.task : null;
  if (t && (t.done || t.ambush)) return null;
  const i = t ? nextLine(g, t) : n.plan.goals.findIndex((x) => x.kind !== 'bring' && x.kind !== 'standing');
  if (i < 0) return deliverOnly(n.plan) ? { kind: 'deliver', goal: -1 } : null;
  const goal = n.plan.goals[i];
  return goal.kind === 'gather' || goal.kind === 'use' ? { kind: 'gather', goal: i } : goal.kind === 'explore' ? { kind: 'explore', goal: i } : null;
}

/**
 * How much of the walk to the next step a group that stood `stood` game ms at a loot window skips: that much of it,
 * except to a step it has no approach of its own to (a chest, a resource node, a gathering: the group walks there; render/walk.ts
 * stepRoad).
 */
export function walkSkipped(g: Game, stood: number): number {
  const z = g.zone;
  const n = z.track[z.outing];
  if (!n || n.kind === 'chest' || n.kind === 'node' || objectiveEvent(g, n) !== null) return 0;
  return Math.min(stood, stepWaitMs(g));
}

/**
 * Eat and drink when someone is low, else on to the next fight; `stood`: game ms the group already stood there (a loot
 * window), taken off the walk to the next step (walkSkipped).
 */
function restOrWait(g: Game, stood = 0, chain = 0): void {
  postureChanged(g);
  poisonsChanged(g);
  const z = g.zone;
  const R = Z.rest;
  revivePet(g);
  // A utility first (Conjure Food, Life Tap, Evocation: uses.ts), as a real cast, one at a time: when it ends, the rest is decided again.
  const util = !z.cast && chain < CONFIG.combat.utility.maxPerRest ? nextUtility(g) : null;
  if (util) {
    queueUtility(g, util, chain);
    z.phase = 'wait';
    z.t = 0;
    return;
  }
  // The hero sits down under what the next fight costs them (road.ts restFloor), the others under the meal's floors.
  const floor = restFloor(g, z.outing);
  const tired = z.rezzed || g.group.some((m) => m.hp < (m.me ? floor.hp : R.hpBelow)) || petsOf(g).some((p) => p.hp < R.hpBelow)
    || g.group.some((m) => hasMana(g.content, m.cls) && m.mana < (m.me ? floor.mana : R.manaBelow));
  z.t = 0;
  const rezzed = z.rezzed;
  z.rezzed = false;
  if (tired) startMeal(g, R.eatBelow, rezzed ? 'Le groupe se repose après la résurrection' : g.group.length > 1 ? 'Le groupe fait une pause' : 'Tu fais une pause');
  else {
    z.phase = 'wait';
    z.t = walkSkipped(g, stood);
    // The road the loot window stood for is road walked all the same (the way home walks it back).
    z.walked += z.t * roadK(g);
  }
}

/** Queues a utility as a real cast (phase 'cast' from the next 'wait'): its length is what the utility holds the hero. */
function queueUtility(g: Game, u: UtilityPick, chain: number): void {
  g.zone.cast = { line: u.line, spell: u.spell.id, ms: UTILITIES[u.kind].holdMs(g, u.spell), why: 'utility', from: 0, chain };
}

/** « posture défensive » from « Posture défensive »: a French name as it reads inside a sentence. */
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** What the hero says when a posture takes effect (a stance, a form, a demon, an aura, stealth…). */
function postureLine(g: Game, line: string): string {
  const fr = lineOf(g.content, g.player.cls, line).fr;
  const kind = g.hero.def.posture?.kind;
  const pet = g.hero.def.posture?.kind === 'demon' ? g.pets.get(g.group[0].name) : undefined;
  switch (kind) {
    case 'demon': {
      const name = lower((pet?.creature && g.content.minionNames[pet.creature]) || fr);
      return `Tu invoques ${/^succube/.test(name) ? 'ta' : 'ton'} ${name}.`;
    }
    case 'stance': return `Tu passes en ${lower(fr)}.`;
    case 'form': return formOfSpell(postureSpell(g, line)) === 'prowl' ? 'Tu rôderas avant chaque combat.' : `Tu prends la ${lower(fr)}.`;
    case 'stealth': return 'Tu te camoufleras avant chaque combat.';
    default: return `${fr} : en vigueur.`;
  }
}

/** What a partner says when their posture takes effect (a stance, a form, a demon, an aura, stealth…): the hero's line (postureLine) in the third person. */
function matePostureLine(g: Game, m: Mate, spell: SpellDef): string {
  const fr = lineOf(g.content, m.cls, spell.line).fr;
  switch (postureDef(g.content, m.cls)?.kind) {
    case 'demon': return `${m.name} invoque son démon.`;
    case 'stance': return `${m.name} passe en ${lower(fr)}.`;
    case 'form': return formOfSpell(spell) === 'prowl' ? `${m.name} rôdera avant chaque combat.` : `${m.name} prend la ${lower(fr)}.`;
    case 'stealth': return `${m.name} se camouflera avant chaque combat.`;
    default: return `${m.name} : ${fr}.`;
  }
}

/**
 * The hero's road shift for this walk (#55 point 4): a druid who knows Travel Form, a hunter the Aspect of the Cheetah, casts it where the
 * walk begins, paid in its mana and its global cooldown, and casts their fight posture again on arrival (queueArrival), paid too. Queued once
 * per walk (`shiftFor`); skipped (the walk goes at the normal pace) with no walk left, a mount as fast, or not the mana for both casts: nobody
 * drinks for a shift. Partners walk at the group's pace and do not shift.
 * Only when it pays (the owner, 2026-11-16, #55): the time the shift takes off what is left of the walk must be more than the global cooldowns
 * of its two casts, as a player would judge it; a druid in a form or a hunter with an aspect walks a 40-yard step on foot.
 */
function queueShift(g: Game): boolean {
  const z = g.zone;
  if (z.shift || z.shiftFor === z.outing) return false;
  z.shiftFor = z.outing;
  const me = g.group[0];
  const pick = me.hp > 0 && z.t < stepWaitMs(g) ? roadShiftOf(g) : null;
  if (!pick) return false;
  const back = z.posture ? postureSpell(g, z.posture) : null;
  if (me.mana < castCostPct(g, pick.spell) + (back ? castCostPct(g, back) : 0)) return false;
  const holder = holderOf(talentSetOf(g.content, g.player.cls, g.player.talents));
  const ms = holdMsOf(castMsOf(holder, pick.spell), pick.spell);
  const backMs = back ? holdMsOf(castMsOf(holder, back), back) : 0;
  // The walk left at the current pace, and at the shift's.
  const left = Math.max(0, stepWaitMs(g) - z.t);
  if (left - (left * mountK(g)) / pick.k <= ms + backMs) return false;
  z.cast = { line: pick.line, spell: pick.spell.id, ms, why: 'shift', from: 0 };
  return true;
}

/** The walk is over with a shift taken: the fight posture is cast again before the step begins (a posture in effect: a cast, paid). True when it was queued. */
function queueArrival(g: Game): boolean {
  const z = g.zone;
  const s = z.shift;
  if (!s || s.arrived) return false;
  s.arrived = true;
  const back = z.posture ? postureSpell(g, z.posture) : null;
  if (!back) return false;
  const ms = holdMsOf(castMsOf(holderOf(talentSetOf(g.content, g.player.cls, g.player.talents)), back), back);
  z.cast = { line: z.posture, spell: back.id, ms, why: 'unshift', from: 0 };
  return true;
}

/** The shift ends with nothing cast (the next step begins, a meal sits the hero down, the night, a flight, a dungeon). */
const dropShift = (g: Game): void => {
  g.zone.shift = null;
};

/**
 * The cast waiting is begun: the hero stops and casts it on the cast bar (phase 'cast'), after a drink if the mana is short for
 * it (the drink-first rule: « Tu bois avant d’invoquer… », the cast starts at the next wait). An instant spell (a stance, a form)
 * passes in one tick with no bar. Only the zone's walk begins it (a fight, a dungeon, a night, a flight wait). A partner's demon
 * (`c.who`) goes by the same rule, the group stopped and waiting, with no bar: the bar is the hero's.
 */
function beginCast(g: Game): void {
  const z = g.zone;
  const c = z.cast!;
  const spell = spellById(g.content, c.spell);
  const me = g.group[0];
  // A utility that waited through a night or a flight is judged again: its moment may be gone.
  if (c.why === 'utility' && !UTILITIES[utilityOf(spell)!].holds(g, spell)) {
    z.cast = null;
    return;
  }
  if (c.who) {
    const pct = mateCastPct(g, c.who, spell);
    const joining = c.why === 'join';
    // (A rest ends at 99.5 %: a cost of the whole pool, Summon Voidwalker's 100 %, is met by a full one.)
    if (c.who.mana < Math.min(pct, 99.5)) {
      z.t = 0;
      return startMeal(g, pct, joining ? `${c.who.name} boit avant de se préparer` : `${c.who.name} boit avant d’invoquer son démon`, 'drink');
    }
    // (A partner's instant posture, a stance, is just taken: no line before it.)
    if (!joining) g.say(`${c.who.name} invoque de nouveau son démon : le groupe attend.`, 'faint');
    else if (c.ms > 0) g.say(`${c.who.name} se prépare : le groupe attend.`, 'faint');
  } else {
    // A gathering costs nothing: the cast is the work itself.
    const pct = c.gather ? 0 : Math.min(100, castCostPct(g, spell));
    // Nobody drinks for a road shift: it was cast with the mana for it and for the fight posture after it; a walk that could not afford both goes on foot.
    if (c.why === 'shift' && me.mana < pct) {
      z.cast = null;
      return;
    }
    if (pct > 0 && me.mana < pct) {
      const fr = lineOf(g.content, g.player.cls, spell.line).fr;
      z.t = 0;
      return startMeal(g, pct, supplyKinds(g).includes('drink') ? `Tu bois avant de lancer ${fr}` : `Tu te reposes avant de lancer ${fr}`, 'drink');
    }
  }
  c.from = z.t;
  z.phase = 'cast';
  z.t = 0;
  if (!c.who) g.emit({ type: 'cast', spell: c.spell, ms: c.ms });
  g.touch('hud');
  if (c.ms <= 0) finishCast(g);
}

/**
 * The cast ends: the hero's mana pays for it (its percent of their pool), then a posture is in effect (posture.ts applyPosture,
 * and a line of the chat) or a utility lands (uses.ts UTILITIES) and the rest is decided again (the next utility, the meal, the walk).
 * A partner's demon: their mana pays, it stands beside them at full life (petsOf makes it).
 */
function finishCast(g: Game): void {
  const z = g.zone;
  const c = z.cast!;
  if (c.gather) return gatherUse(g, c, c.gather);
  z.cast = null;
  const spell = spellById(g.content, c.spell);
  const me = g.group[0];
  if (c.who) {
    if (g.group.includes(c.who)) {
      c.who.mana = Math.max(0, c.who.mana - mateCastPct(g, c.who, spell));
      delete c.who.demonGone;
      // The posture is taken: they fight in it from now on, and a warlock's demon stands beside them at full life (petsOf makes it).
      g.unposed.delete(c.who.name);
      petsOf(g);
      if (c.why === 'join') g.say(matePostureLine(g, c.who, spell), 'faint');
    }
  } else me.mana = Math.max(0, me.mana - castCostPct(g, spell));
  z.phase = 'wait';
  z.t = c.from;
  g.touch('party', 'hud');
  if (c.who) return;
  // The road shift is on for this walk; on arrival the fight posture is cast again (the posture in effect never changed: only the hero's speed and, in the render, their form).
  if (c.why === 'shift') {
    z.shift = { line: c.line!, k: CONFIG.mount.roadSpells[c.line!], arrived: false };
    return;
  }
  if (c.why === 'unshift') return void g.emit({ type: 'posture', line: c.line });
  if (c.why === 'utility') {
    UTILITIES[utilityOf(spell)!].apply(g, spell);
    return restOrWait(g, 0, (c.chain ?? 0) + 1);
  }
  if (c.why === 'poison') {
    applyPoison(g, c.hand!, c.spell);
    return poisonsChanged(g);
  }
  applyPosture(g, c.line);
  if (c.line) g.say(postureLine(g, c.line), 'faint');
  poisonsChanged(g);
}

/* ---------- gathering (sim/professions.ts) ---------- */

/**
 * The first cast of a gathering that `z.cast.gather` holds: the gatherer's rank gives the spell and its cast time (the client's,
 * Mining 3.2 s, Herbalism 5 s, Skinning 2 to 3 s) and the cast bar fills once per use.
 */
function startGather(g: Game): void {
  const c = g.zone.cast!;
  const gt = c.gather!;
  const rank = gathererRank(g, gt.who, gt.prof);
  c.spell = castSpell(g.content, gt.prof, rank);
  c.ms = castMs(g.content, gt.prof, rank);
  beginCast(g);
}

/**
 * A resource node step: the hero gathers it when they have the profession at the node's skill, else a partner who can (the
 * group waits); else nobody stops: the walk to the node was the walk, the step costs no more time.
 */
function startNode(g: Game, node: OutingNode): void {
  const z = g.zone;
  const def = node.node;
  if (!def) return stepDone(g);
  const who = gathererFor(g, def.prof, def.skill);
  if (!who) {
    if (heroShort(g, def.prof, def.skill)) g.say(`${def.prof === 'mining' ? 'Un filon' : 'Une plante'} : ${def.name}. Il te faudrait ${profName(g.content, def.prof)} (${def.skill}).`, 'faint');
    stepDone(g);
    // Passed without stopping: the next step comes at the next tick (the walk to this one was the walk).
    if (z.phase === 'wait') z.t = stepWaitMs(g);
    return;
  }
  const uses = def.uses[0] + g.rng.gather.int(def.uses[1] - def.uses[0] + 1);
  z.cast = { line: null, spell: 0, ms: 0, why: 'gather', from: 0, gather: { prof: def.prof, who, req: def.skill, left: uses, pickup: [], node: def, name: def.name, src: 'node', loot: def.loot, uses: 0 } };
  startGather(g);
}

/**
 * One use of a gathering is done. The hero's own: the table rolls into the pickup (theirs alone: no Group Loot) and the skill may
 * rise. More uses left: the bar fills again at once. The last one: the hero's loot window opens (a node's step is counted
 * first), a partner's work is one line; then the step goes on.
 */
function gatherUse(g: Game, c: ZoneCast, gt: ZoneGather): void {
  const z = g.zone;
  gt.uses++;
  if (gt.who.me) {
    for (const d of rollLoot(g.rng.loot, g.content, gt.loot, heroLooter(g))) {
      const it = instantiate(g.content, d.id, g.rng.loot);
      if (it) heroDrop(g, it, d.count, gt.pickup);
    }
    gatherSkillUp(g, gt.prof, gt.req);
  }
  gt.left--;
  if (gt.left > 0) {
    z.phase = 'cast';
    z.t = 0;
    g.emit({ type: 'cast', spell: c.spell, ms: c.ms });
    g.touch('hud');
    return;
  }
  z.cast = null;
  z.phase = 'wait';
  z.t = 0;
  g.touch('party', 'hud');
  g.emit({ type: 'gather', prof: gt.prof, who: gt.who.me ? 'me' : 'mate', uses: gt.uses });
  if (gt.who.me) {
    if (gt.src === 'node') stat(g, 'nodesGathered');
    else stat(g, 'skinned', gt.uses);
    if (gt.src === 'node') markStep(g);
    if (openLoot(g, gt.name, gt.src, 0, gt.pickup)) {
      z.phase = 'loot';
      z.t = 0;
      return;
    }
    return gt.src === 'node' ? afterStep(g) : lootDone(g);
  }
  g.say(gt.src === 'node' ? `${gt.who.name} récolte ${gt.name}.` : `${gt.who.name} dépèce les corps.`, 'faint');
  if (gt.src === 'node') stepDone(g);
  else lootDone(g);
}

/**
 * A meal: the hero eats one food under `below` life and drinks one drink under `below` mana (if they spend mana) of the
 * tier they carry, a second one when the first won't take them back over rest.eatBelow (rest.unitsPerMeal at most):
 * their points come back at their tier's rate (road.ts supplyRate), the natural rest on top. Partners bring their own.
 * With nothing left for what they need and « Rentrer quand les provisions sont épuisées », the hearthstone instead.
 */
function startMeal(g: Game, below: number, lead: string, only?: MealKind): void {
  const z = g.zone;
  const p = g.player;
  const me = g.group[0];
  // Feed Pet: the pet eats from the hero's food, so the meal is judged on the lower of their lives.
  const hp = lowestHp(g);
  // (`only`: the drink before a cast. The kinds the hero needs: a warlock who taps his life drinks nothing, a mage drinks what he conjured.)
  const want: Record<MealKind, boolean> = { food: only !== 'drink' && hp < below, drink: only !== 'food' && supplyKinds(g).includes('drink') && me.mana < below };
  const has: Record<MealKind, boolean> = { food: want.food && p.supplies.food > 0, drink: want.drink && p.supplies.drink > 0 };
  // Home for provisions only if the purse can pay for some (a broke hero walks home to buy nothing, and out again after one step: they hunt on and rest as they can).
  const lacks = (k: MealKind): boolean => want[k] && !has[k];
  const canBuy = (['food', 'drink'] as const).some((k) => lacks(k) && p.gold >= supplyCost(g, k, carriedTier(g, k)));
  if (p.hearthWhenOut && (lacks('food') || lacks('drink')) && canBuy) return startInn(g, 'out');
  const { meal, eaten } = eatSupplies(g, has, { food: hp, drink: me.mana });
  // The hero sits down: a road shift is over (the walk goes on at the normal pace).
  dropShift(g);
  const missing = (want.food && !has.food) || (want.drink && !has.drink);
  if (meal.drink.left > 0) drinkDropsForm(g);
  // A partner druid who drinks leaves their form too, and pays for it again when the rest ends.
  for (const m of g.group) if (!m.me && m.mana < below && beastFormSpell(g.content, m.cls, m.role, m.level ?? p.level, mateTalents(g, m))) m.drank = true;
  z.meal = meal;
  z.phase = 'rest';
  z.t = 0;
  z.walkFrom = 0;
  const node = z.track[z.outing];
  if (node) node.meals = (node.meals ?? 0) + 1;
  const more = missing ? `. Plus rien ${want.food && !has.food ? 'à manger' : 'à boire'} : tu récupères lentement` : '';
  g.say(eaten.length ? [`${lead} : `, ...commaSegs(eaten), `${more}.`] : missing ? `${lead} sans provisions : tu récupères lentement.` : `${lead}.`, missing ? 'orange' : 'faint');
  g.emit({ type: 'rest' });
  if (eaten.length) g.touch('inventory', 'save', 'tracker');
}

/** A druid who drinks leaves his form; the rest ends, the form is cast again, paid in mana (the MVP's « payée à la première prise et après chaque boisson »). */
function drinkDropsForm(g: Game): void {
  const z = g.zone;
  if (!z.posture) return;
  const form = formOfSpell(postureSpell(g, z.posture));
  if (form !== 'bear' && form !== 'cat' && form !== 'prowl' && form !== 'moonkin') return;
  applyPosture(g, null);
  const want = wantedPosture(g);
  if (want && !z.cast) queuePostureCast(g, want, 'reshift');
}

/** Why a meal by hand is refused (eatBlock), in one French line. */
export type EatRefusal = 'none' | 'dead' | 'dungeon' | 'busy' | 'full' | 'eating';

/** Why the hero can't sit and eat (or drink) one of `kind` now, or null: the bag's tooltip and the command read it. */
export function eatBlock(g: Game, kind: MealKind): EatRefusal | null {
  const z = g.zone;
  const me = g.group[0];
  if (g.player.supplies[kind] <= 0 || (kind === 'drink' && !supplyKinds(g).includes('drink'))) return 'none';
  if (g.mode !== 'zone') return 'dungeon';
  if (!me || me.hp <= 0 || z.phase === 'dead') return 'dead';
  if (z.phase !== 'wait' && z.phase !== 'rest') return 'busy';
  if (z.phase === 'rest' && z.meal[kind].left > 0) return 'eating';
  if ((kind === 'food' ? lowestHp(g) : me.mana) >= 99.5) return 'full';
  return null;
}

export function eatRefusal(kind: MealKind, why: EatRefusal): string {
  const food = kind === 'food';
  switch (why) {
    case 'none': return food ? 'Tu n’as plus rien à manger.' : 'Tu n’as plus rien à boire.';
    case 'dead': return 'Tu ne peux pas manger : tu es mort.';
    case 'dungeon': return 'En donjon, le groupe mange entre deux combats, à son rythme.';
    case 'busy': return food ? 'Tu ne peux manger qu’en chemin, entre deux étapes.' : 'Tu ne peux boire qu’en chemin, entre deux étapes.';
    case 'eating': return food ? 'Tu manges déjà.' : 'Tu bois déjà.';
    case 'full': return food ? 'Tu es déjà en pleine forme.' : 'Ton mana est déjà au maximum.';
  }
}

/**
 * The `eat` command (#105, the owner 2026-11-13: « the player could even click the food in the bags to make the hero eat »): on the walk between
 * two pulls, the hero sits down now and eats one food (or drinks one drink) of the tier they carry, instead of waiting for rest.eatBelow. The
 * walk stops where it is and goes on from there once the rest is over (`walkFrom`); during a meal under way, the other kind is added to it.
 * It is the meal's own rest (the natural rest on top, the partners at theirs, it ends when everyone is full), and a drink drops a druid's form.
 * Refused with a red line (eatBlock). The automatic meal stays; the headless runs never send this, so the balance is the same.
 */
export function eatByHand(g: Game, kind: MealKind): void {
  const why = eatBlock(g, kind);
  if (why) return void g.say(eatRefusal(kind, why), 'red');
  const z = g.zone;
  const p = g.player;
  const tier = carriedTier(g, kind);
  const sits = z.phase === 'wait';
  if (sits) {
    dropShift(g);
    z.walkFrom = Math.min(z.t, stepWaitMs(g));
    z.meal = noMeal();
    z.phase = 'rest';
    z.t = 0;
    const node = z.track[z.outing];
    if (node) node.meals = (node.meals ?? 0) + 1;
    g.emit({ type: 'rest' });
  }
  p.supplies[kind]--;
  z.meal[kind] = { left: supplyShare(g, kind, tier), rate: supplyRate(g, kind, tier) };
  if (kind === 'drink') drinkDropsForm(g);
  const lead = kind === 'food' ? (sits ? 'Tu t’assois pour manger' : 'Tu manges aussi') : sits ? 'Tu t’assois pour boire' : 'Tu bois aussi';
  g.say(msg`${lead} : ${tierRef(g.content, tier)} (encore ${p.supplies[kind]}).`, 'faint');
  g.touch('inventory', 'save', 'tracker');
}

/** The current step is done: on to the next one, or back to the inn after the last (its night replaces the meal). */
function stepDone(g: Game): void {
  markStep(g);
  afterStep(g);
}

/** The current step is counted done (a loot window may still hold the group there: lootDone goes on). */
function markStep(g: Game): void {
  const z = g.zone;
  const node = z.track[z.outing];
  if (node) node.done = true;
  z.outing++;
  // The first step of an outing is a new one out (the statistics), and the road may show a subzone (explore.ts).
  if (z.outing === 1) stat(g, 'outings');
  exploreStep(g);
  // Partners do their own quests too: one every encounter.questSteps steps together, so a zone whose quests are all done
  // (none to share with the hero) doesn't keep them for good.
  for (const m of g.group.filter((x) => x.temp && x.forQuest == null)) {
    m.questSteps = (m.questSteps ?? 0) + 1;
    if (m.questSteps < Z.encounter.questSteps) continue;
    partnerQuest(m);
    if (m.questsLeft! <= 0) zoneLeave(g, m, g.content.barks.partnerLeaves);
    else {
      g.say(`${m.name} termine une de ses quêtes (encore ${m.questsLeft}).`, 'faint');
      g.touch('party');
    }
  }
  // The step reached is saved (sim/resume.ts): a reload goes on from there.
  g.touch('tracker', 'save');
}

/** After a step: back to the inn after the last one, else a meal or the walk to the next (`stood`: restOrWait). */
function afterStep(g: Game, stood = 0): void {
  const z = g.zone;
  if (z.outing >= z.track.length) startInn(g);
  else restOrWait(g, stood);
}

/* ---------- events on the road ---------- */

/** The next step of the track, when the group is ready: a fight, an objective, or an event. */
function nextStep(g: Game): void {
  const z = g.zone;
  dropShift(g);
  const node = z.track[z.outing];
  if (!node) return startInn(g);
  // A quest given up after its deaths: move on.
  if (node.failed) return stepDone(g);
  if (node.kind === 'fight') return startFight(g);
  if (node.kind === 'rare') {
    // The group sees it coming: a meal first if anyone is down a bit, as before an objective (not for a rare away since
    // the track was rolled: the step is an ordinary fight).
    if (!node.ready) {
      node.ready = true;
      if (node.mob && rareUp(g.player, node.mob) && (anyBelow(g, Z.rest.prepBelow) || g.group.some((m) => m.mana < Z.rest.prepBelow))) return startMeal(g, Z.rest.prepBelow, `Tu te prépares avant d’affronter ${node.mob.name}`);
    }
    return startFight(g);
  }
  if (node.kind === 'pvp') {
    // The group sees them coming: a meal first if anyone is down a bit, once (a PvP step that lost its enemies is a plain fight).
    if (!node.ready) {
      node.ready = true;
      if (node.pvp && (anyBelow(g, Z.rest.prepBelow) || g.group.some((m) => m.mana < Z.rest.prepBelow))) return startMeal(g, Z.rest.prepBelow, `Tu te prépares : des joueurs ${deSide(otherSide(g.content, g.player.race))} approchent`);
    }
    return startFight(g);
  }
  if (node.kind === 'node') return startNode(g, node);
  if (node.kind !== 'objective') return startEvent(g, node.kind);
  // Picked up from its giver; a giver skipped (travel, dungeon) leaves the objective to pick it up here (and a quest the bag or the purse can't take is put off).
  const t = z.task ?? takePlan(g, node.plan!);
  if (!t) return stepDone(g);
  // Its objective met before a reload or a dungeon called (the reward frame then open): the turn-in again.
  if (t.done) return startTurnIn(g);
  if (!t.ready) {
    t.ready = true;
    // A meal before the objective, if anyone is down a bit: it may use up supplies too.
    const below = Z.rest.prepBelow;
    if (anyBelow(g, below) || g.group.some((m) => m.mana < below)) {
      const what = objectiveText(t.plan);
      return startMeal(g, below, `Tu te prépares avant ${/^[aeéiou]/.test(what) ? 'd’' : 'de '}${what}`);
    }
  }
  if (t.turns >= Z.quest.maxTurns) return giveUp(g, t, 'cela dure trop longtemps');
  if (t.ambush) return startFight(g);
  const i = nextLine(g, t);
  // Every line met: the ender comes (a quest with nothing else to do), or the reward frame opens where the group stands.
  if (i < 0) {
    if (deliverOnly(t.plan)) return startEvent(g, 'deliver');
    t.done = true;
    return startTurnIn(g);
  }
  const goal = t.plan.goals[i];
  switch (goal.kind) {
    case 'gather': case 'use': return startEvent(g, 'gather', i);
    case 'explore': return startEvent(g, 'explore', i);
    case 'escort': return startFight(g);
    default:
      // kill, loot: its monsters; none up (a rare killed, not back yet): a turn spent, and the quest is given up after `maxTries`.
      if (!questTargets(g, t).length) return noTarget(g, t);
      // What is left of it is all skulls (it was fair when taken, or the gear broke): put off, its progress kept, until the hero can.
      if (!groupedFor(g, t.plan.quest) && !questTargets(g, t).some((m) => !skullFoe(g, m))) return putOffTask(g, t, skullBlock(g, t.plan.def)!);
      startFight(g);
  }
}

/** The quest's monsters are all away (a rare killed): the group waits a step, and gives the quest up after CONFIG.zone.quest.maxTries such turns. */
function noTarget(g: Game, t: ZoneTask): void {
  const z = g.zone;
  t.tries++;
  if (t.tries >= Z.quest.maxTries) return giveUp(g, t, 'ses cibles restent introuvables');
  g.say(`Aucune cible de « ${t.plan.name} » en vue : le groupe patiente.`, 'faint');
  z.phase = 'wait';
  z.t = 0;
  g.touch('tracker');
}

function startFight(g: Game): void {
  const z = g.zone;
  z.phase = 'come';
  z.t = 0;
  z.mobX = Z.pace.mobStartX;
  fightStart(g);
}

/** The stranger rolled: who they are and how many quests they would stay for (the draws startEvent makes, in their order). Writes nothing to the game. */
function strangerRoll(g: Game, r: Rng, dry = false): { mate: Mate; questsLeft: number } {
  const E = Z.encounter;
  const mate = newMember(g, r, r.pick(E.roles), false, true, undefined, dry);
  return { mate, questsLeft: E.quests.min + r.int(E.quests.spread) };
}

/**
 * The stranger the walk now under way leads to (null: the step is no stranger's, or no walk is under way). It draws nothing from the
 * game and writes nothing (no change flag): the roll runs on a copy of the zone stream's state, and the event draws the same numbers (the render places them on the road before they come).
 */
export function foreseeStranger(g: Game): Mate | null {
  const z = g.zone;
  if (z.phase !== 'wait' && z.phase !== 'loot' && z.phase !== 'rest' && z.phase !== 'cast') return null;
  const node = z.track[z.outing];
  if (!node || node.failed || node.kind !== 'adventurer') return null;
  // `dry`: the name is read without being taken (no `namesMet` count, no change flag): the event takes the same one.
  return strangerRoll(g, new Rng(g.rng.zone.state), true).mate;
}

/**
 * Something comes to the group on the road, or a frame waits for the player (the giver's offer, the reward at the turn-in):
 * phase 'event' until its time is up (CONFIG.zone.eventMs) or the player's command ends it (acceptQuest, completeQuest).
 * Like every step under way, an event starts over on a reload or a dungeon's return (sim/resume.ts, zoneReset): the giver
 * walks up again; an objective met keeps its counters (ZoneTask.done) and its turn-in comes again.
 */
function startEvent(g: Game, kind: EventKind, goal?: number): void {
  const z = g.zone;
  z.phase = 'event';
  z.t = 0;
  let mate: Mate | null = null;
  if (kind === 'adventurer') {
    const { mate: m, questsLeft } = strangerRoll(g, g.rng.zone);
    mate = m;
    Object.assign(mate, { hp: 100, mana: 100, questsLeft, affinity: Z.affinity.start, temp: true, known: [] });
    // A carry only stays for a quest.
    if (mate.traits.includes('carry')) mate.questsLeft = CONFIG.traits.carry.quests;
  }
  z.event = { kind, dur: Z.eventMs[kind], mate };
  if (goal !== undefined) {
    z.event.goal = goal;
    // A gathering opens one of the objects its line lists, by their chances (a single one: no draw); a use, its own object or creature.
    const line = z.task?.plan.goals[goal];
    if (line?.kind === 'gather') z.event.object = line.from.length > 1 ? g.rng.zone.weighted(line.from, (f) => Math.max(f.chance, 0.01)).object : line.from[0].object;
    else if (line?.kind === 'use') z.event.object = line.object ?? line.target;
  }
  g.touch('tracker');
}

/**
 * The quest is taken: its task, its given item in the bag (and the vendor's bought), it leaves the put-off list. The caller checked
 * the room and the gold (takeBlock).
 */
function takeQuest(g: Game, plan: QuestPlan): ZoneTask {
  const z = g.zone;
  takeItems(g, plan.def);
  g.player.questsLater = g.player.questsLater.filter((e) => e !== plan.quest);
  // What the quest counted on an earlier outing is still counted (Player.questGot: the task shares its array, so it is kept as it grows).
  const before = plan.quest >= 0 ? g.player.questGot[plan.quest] : undefined;
  const got = plan.goals.map((_, i) => before?.[i] ?? 0);
  if (plan.quest >= 0) g.player.questGot[plan.quest] = got;
  const t: ZoneTask = { plan, got, tries: 0, turns: 0, ready: false };
  z.task = t;
  // (What the bag already holds of its items is said as it is.)
  t.plan.goals.forEach((goal, i) => {
    if (goal.kind === 'loot' || goal.kind === 'gather') t.got[i] = goalGot(g, t, i);
  });
  g.say(`${before?.some((n) => n > 0) ? 'Tu reprends' : 'Nouvelle quête :'} « ${plan.name} » : ${objectiveText(plan)}.`.replace('Tu reprends «', 'Tu reprends la quête «'), 'gold');
  g.touch('tracker', 'save', 'inventory');
  return t;
}

/**
 * The quest is put off: the bag has no room for it or the purse can't pay (quest-items.ts takeBlock). It goes behind the others in the
 * zone's list (Player.questsLater) and comes back once the hero can take it.
 */
function putOff(g: Game, plan: QuestPlan, why: string): void {
  const later = g.player.questsLater;
  if (plan.quest >= 0 && !later.includes(plan.quest)) later.push(plan.quest);
  stat(g, 'questsPutOff');
  g.say(`« ${plan.name} » attendra : ${why}`, 'orange');
  questGroupEnd(g, plan.quest);
  g.touch('tracker', 'save');
}

/** The quest in hand is put off (its progress kept in Player.questGot): it goes behind the zone's others and comes back once the hero can take it (quest-items.ts takeBlock). */
function putOffTask(g: Game, t: ZoneTask, why: string): void {
  const z = g.zone;
  putOff(g, t.plan, why);
  const node = z.track[z.outing];
  if (node) node.failed = true;
  z.task = null;
  g.touch('save', 'tracker', 'inventory');
}

/** Takes the objective's quest when its giver was skipped (travel, dungeon), or puts it off; null when put off. */
function takePlan(g: Game, plan: QuestPlan): ZoneTask | null {
  const why = takeBlock(g, plan.def);
  if (!why) return takeQuest(g, plan);
  putOff(g, plan, why);
  return null;
}

/** The objective is met: the giver's reward frame (the quest is done when it ends). */
function startTurnIn(g: Game): void {
  startEvent(g, 'turnin');
  g.emit({ type: 'questTurnIn' });
}

/** « Accepter » on the giver's frame (its × and Escape too): the quest is taken at once. Outside that frame, nothing. */
export function acceptQuest(g: Game): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase !== 'event' || z.event?.kind !== 'offer') return false;
  // No room in the bag, or no gold for it: the frame stays up (« Accepter » is greyed), and the quest is put off when its time runs out.
  const plan = z.track[z.outing]?.plan;
  const why = plan ? takeBlock(g, plan.def) : null;
  if (why) {
    g.say(why, 'red');
    return false;
  }
  eventEnd(g);
  return true;
}

/** « Terminer la quête » on the reward frame (its × and Escape too): the reward at once. Outside that frame, nothing. */
export function completeQuest(g: Game): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase !== 'event' || z.event?.kind !== 'turnin') return false;
  eventEnd(g);
  return true;
}

/** Halfway through: the stranger speaks. The invitation then waits for its answer while the group goes on. */
function meetAdventurer(g: Game, m: Mate): void {
  const z = g.zone;
  const pol = g.settings.invitePolicy;
  // (The quest they ask for is one of the hero's own in the zone: none in a zone with no quest for them, no invitation.)
  const mine = questsFor(g, g.zoneDef());
  if (!mine.length || g.group.length >= Z.party.max || z.invite || z.offer || g.queue?.phase === 'go' || pol === 'none' || (pol === 'support' && m.role === 'dps')) {
    g.say(`${m.name} (${m.cls}) te salue et poursuit sa route.`, 'faint');
    return;
  }
  z.invite = { mate: m, quest: g.rng.zone.pick(mine).name, t: 0, dur: Z.encounter.answerMs };
  g.touch('pops');
  if (pol !== 'manual') acceptInvite(g);
  else g.say(`${m.name} t’invite dans son groupe pour « ${z.invite.quest} ».`, 'gold');
}

function eventEnd(g: Game): void {
  const z = g.zone;
  const ev = z.event!;
  z.event = null;
  const node = z.track[z.outing];
  switch (ev.kind) {
    // The giver walked up: their frame (the quest's text and reward) waits for « Accepter », or its time.
    case 'quest':
      startEvent(g, 'offer');
      g.emit({ type: 'questOffer' });
      return;
    case 'offer': {
      const plan = node.plan!;
      const why = takeBlock(g, plan.def);
      if (!why) takeQuest(g, plan);
      else {
        // Its time ran out with no room or no gold: put off, its objective step skipped.
        putOff(g, plan, why);
        const next = z.track[z.outing + 1];
        if (next?.kind === 'objective' && next.plan === plan) next.failed = true;
      }
      return stepDone(g);
    }
    // « Terminer la quête », or its time: XP, money, reputation and the quest's own reward; the objective's step is done.
    case 'turnin': {
      const t = z.task;
      // A Unique reward the hero holds is refused (Classic's client): the quest is put off with its progress, as for a full bag.
      const why = t && rewardBlock(g, t.plan.def);
      if (t && why) return putOffTask(g, t, why), stepDone(g);
      if (t) questDone(g, t.plan);
      z.task = null;
      return stepDone(g);
    }
    case 'chest': {
      const C = Z.chest;
      const L = g.player.level;
      const lr = g.rng.loot;
      // The zone's chest: at the hero's level, never over the zone's top (a 60 back in Elwynn finds Elwynn's chests).
      const at = Math.min(L, g.zoneDef().maxLevel);
      const copper = coinShare(g, Math.max(1, Math.round(chestCoins(at) * (1 - C.spread / 2 + lr.next() * C.spread))));
      g.say('Tu ouvres un coffre au bord du chemin.', 'gold', 'loot');
      const pickup: Pickup = [];
      if (lr.chance(C.item)) {
        // One kill's worth of the table of a monster of the zone the hero could meet.
        const mob = lr.weighted(eligibleMobs(g.zoneDef(), L, false), (m) => encounterWeight(m, L));
        corpseLoot(g, mobDrops(g, { mob }), pickup);
      }
      g.touch('hud');
      markStep(g);
      // Its coins and its item wait in the loot window, the open chest left on the road.
      if (openLoot(g, 'Coffre', 'chest', copper, pickup)) {
        z.phase = 'loot';
        z.t = 0;
        return;
      }
      return afterStep(g);
    }
    case 'adventurer':
      return stepDone(g);
    // A gathering or a use of the quest: the object is opened (its own loot table rolls the quest item, while the quest asks for it), and
    // the owners of the place may come for the gatherer.
    case 'gather': {
      const t = z.task!;
      const i = ev.goal ?? -1;
      const goal = t.plan.goals[i];
      t.turns++;
      const pickup: Pickup = [];
      let from = t.plan.names[i] ?? '';
      if (goal?.kind === 'use') {
        t.got[i] = (t.got[i] ?? 0) + 1;
        g.say(`${t.plan.names[i]} ${Math.min(t.got[i], goal.count)}/${goal.count}`, 'dim', 'loot');
        g.emit({ type: 'questItem', by: 'object' });
      } else if (goal?.kind === 'gather') {
        const obj = ev.object ? g.content.objects[ev.object] : undefined;
        from = obj?.name ?? from;
        const round = lootRound();
        const wants = (item: string, pending: number): boolean => wantsQuestItem(g, item, pending + (round.rolled.get(item) ?? 0));
        for (const d of obj?.loot ? rollLoot(g.rng.loot, g.content, obj.loot, heroLooter(g, round, wants)) : []) {
          const it = instantiate(g.content, d.id, g.rng.loot);
          if (!it) continue;
          if (it.kind === 'quest' || g.content.items[d.id]?.unique) noteDrop(round, d.id, d.count);
          heroDrop(g, it, d.count, pickup);
        }
      }
      // Sometimes the owners of the place disagree.
      if (g.rng.zone.chance(O.gather.ambush)) t.ambush = true;
      // The loot window of the object (its items wait for the rule or the click), then on: the bag's count decides (lootDone).
      if (pickup.length && openLoot(g, from, 'node', 0, pickup)) {
        z.phase = 'loot';
        z.t = 0;
        return;
      }
      return objectDone(g, t);
    }
    // A place discovered: the quest's line is done.
    case 'explore': {
      const t = z.task!;
      const i = ev.goal ?? -1;
      t.turns++;
      if (i >= 0) t.got[i] = 1;
      g.say(`Découverte : ${t.plan.names[i] ?? ''}`, 'gold');
      g.emit({ type: 'questItem', by: 'object' });
      return objectDone(g, t);
    }
    // The ender walked onto the road: the quest is handed in to them (the reward frame names them).
    case 'deliver': {
      const t = z.task!;
      t.done = true;
      return startTurnIn(g);
    }
  }
}

/** An event of the objective is over (no loot window open): the turn-in if every line is met, else the next turn at once (the walk is skipped). */
function objectDone(g: Game, t: ZoneTask): void {
  const z = g.zone;
  questItemsSaid(g, t);
  if (!t.ambush && nextLine(g, t) < 0) t.done = true;
  if (t.done) return startTurnIn(g);
  z.phase = 'wait';
  z.t = Z.pace.waitMs;
}

/* ---------- the inn ---------- */

/** The hearthstones cast home, as the chat says it: the hero's alone, or the group's. */
const stonesText = (g: Game): string => (g.group.length > 1 ? 'le groupe utilise ses pierres de foyer' : 'tu utilises ta pierre de foyer');

/**
 * Back to the inn for the night: after the outing's last step, by the hearthstone, or with nothing
 * left to eat. The group casts its hearthstones there (zoneStep plays the legs); `outing` stays
 * where it was until dawn.
 */
function startInn(g: Game, why: InnWhy = 'end'): void {
  const z = g.zone;
  // The way home is walked at the mount's pace (a road shift is cast at a step's walk, not on these legs).
  dropShift(g);
  z.phase = 'inn';
  z.t = 0;
  z.task = null;
  z.hearth = false;
  z.rezzed = false;
  z.shopDone = false;
  z.meal = noMeal();
  const inn = innOf(g.zoneDef());
  const stones = stonesText(g);
  const at = `étape ${z.outing}/${z.track.length}`;
  // The Hearthstone is on its hour's cooldown (Classic's): the group walks back the road it walked out, every walk between two pulls
  // (#42; shorter on a mount: homeWalkMs); a cast starts the cooldown. A long enough outing always ends on a ready stone.
  if (hearthLeftMs(g) > 0) {
    z.walk = homeWalkMs(g);
    const mins = Math.ceil(hearthLeftMs(g) / 60_000);
    const group = g.group.length > 1;
    const lead = why === 'end' ? 'Fin de la sortie' : why === 'out' ? 'Plus de provisions' : why === 'full' ? 'Sac plein' : why === 'worn' ? 'Équipement abîmé' : 'Retour';
    g.say(
      `${lead} : la pierre de foyer n’est pas prête (${mins} min), ${group ? 'le groupe rentre' : 'tu rentres'} à pied à ${inn} (${at}).`,
      why === 'out' || why === 'full' || why === 'worn' ? 'orange' : 'dim',
    );
    g.emit({ type: 'inn', leg: 'walk' });
    stat(g, 'walksHome');
    g.touch('tracker', 'inventory');
    return;
  }
  z.walk = 0;
  g.player.hearthCd = g.content.hearthstone.cooldownMs;
  g.say(
    why === 'end' ? `Fin de la sortie : ${stones} pour rentrer à ${inn}.`
    : why === 'out' ? `Plus de provisions : ${stones} pour rentrer à ${inn} (${at}).`
    : why === 'full' ? `Sac plein : ${stones} pour rentrer à ${inn} (${at}).`
    : why === 'worn' ? `Équipement abîmé : ${stones} pour rentrer à ${inn} et passer à la forge (${at}).`
    : `${cap(stones)} pour rentrer à ${inn} (${at}).`,
    why === 'out' || why === 'full' || why === 'worn' ? 'orange' : 'dim',
  );
  g.emit({ type: 'inn', leg: 'hearth' });
  stat(g, 'hearths');
  g.touch('tracker', 'inventory');
}

/**
 * The night's business at the Town, in this order: a better potion in the bag than the one carried takes over the stack (the
 * lower tier sold back: road.ts adoptPotions); the loot sold (what it sells for pays for the supplies, then for the repairs); the
 * food and the drink (what it bought, `bought`, for `spent`); the Forge with « Réparer automatiquement » (before the food and the
 * drink when the gold can't pay both its bill and theirs, road.ts mealBill: the food took a poor hero's last copper and the gear
 * went unpaid for dozens of nights, issue #187); the potions, healing and
 * mana, with what is left over a reserve (road.ts potionReserve: a luxury next to the gear, bought after the repairs: the potions
 * of the 50s ate the Forge's gold and the gear broke); the trainer; and last the bag, « Acheter chaque nuit un plus grand sac »
 * (bags.ts autoBuyBag), with what the potions' reserve leaves. A potion short of gold doesn't open the Town window.
 */
function errands(g: Game): { sold: InnSale; short: boolean; bought: SupplyBought; spent: number; fix: RepairResult | false | null; train: TrainResult } {
  g.zone.shopDone = true;
  adoptPotions(g);
  const sold = innSale(g);
  deliverOrders(g);
  // Short of gold for both (the owner, 2026-11-16): the Forge first; else the provisions first (22 Oct 2026).
  const forgeFirst = g.player.autoRepair && g.player.gold < repairBill(g) + mealBill(g);
  const early = forgeFirst ? repairGear(g, true) : null;
  const meals = restock(g, mealKinds(g));
  const fix = forgeFirst ? early : g.player.autoRepair ? repairGear(g, true) : null;
  const potions = restock(g, supplyKinds(g).filter(isPotionKind), potionReserve(g));
  // The trainer, then the bag: what is left of the gold buys the new ranks (trainer.ts autoTrain), then the biggest bag it can pay.
  const train = autoTrain(g);
  autoBuyBag(g, potionReserve(g));
  return { sold, short: meals.short, bought: { ...meals.bought, ...potions.bought }, spent: meals.spent + potions.spent, fix, train };
}

/**
 * Called into a dungeon on the way to the Town (the hearthstone cast, the night not begun: dungeon after dungeon, a
 * trip home for worn gear), or landed at another zone's Town before its window opened: the group still does its
 * business there first, the window left shut. Not on the way to the flight master: the departure has no errands.
 */
export function townErrands(g: Game): void {
  if ((g.zone.phase === 'inn' || landed(g)) && !g.zone.shopDone) errands(g);
}

/**
 * In at the Town: the innkeeper buys back the junk and restocks the supplies, then the blacksmith repairs the gear
 * (« Réparer automatiquement chaque nuit », as far as the gold goes); the Town window opens when the restock or the
 * repair fell short for lack of gold, or every night with « Ouvrir la boutique chaque nuit »; landed at another zone's
 * Town (`always`), every time.
 */
function openShop(g: Game, always = false): void {
  const z = g.zone;
  // The news (the innkeeper's new food or drink; the charter, a place, a tier, a faction's good, a mount or a bag the hero can
  // now afford), once a session each.
  const fresh = (news: string | null): boolean => {
    if (!news || z.registrar.includes(news)) return false;
    z.registrar.push(news);
    return true;
  };
  // Before the restock: with « Toujours la meilleure », it takes the new tier tonight.
  const news = supplyNews(g).filter(fresh);
  const supplies = news.map((n) => n.split(':')[1] as SupplyKind);
  // (The innkeeper's food and drink, the merchant's potions: each said by its seller.)
  for (const [who, kinds] of [['L’aubergiste', supplies.filter((k) => !isPotionKind(k))], ['Le marchand', supplies.filter(isPotionKind)]] as const) {
    if (kinds.length) g.say(`${who} a du nouveau à ton niveau : ${kinds.map((k) => bestTier(g.content, k, g.player.level).name).join(', ')}.`, 'gold', 'loot');
  }
  const { sold, short, bought, spent, fix, train } = errands(g);
  const repairShort = !!fix && fix.short;
  const repaired = fix ? fix.spent : 0;
  // What the night cost, every night the group spends at the Town (the title card says it when the window stays shut).
  g.emit({ type: 'errands', sold, bought, spent, repaired, short, repairShort, trained: train.trained.length, trainSpent: train.spent, trainShort: train.short });
  const registrar = fresh(registrarNews(g));
  // The emissary's tabard, then its recipes (a new rank that opens one is news again), each marked once.
  const tabardNews = fresh(emissaryNews(g));
  const recipes = fresh(recipeNews(g));
  const emissary = tabardNews || recipes;
  const stables = fresh(stablesNews(g));
  const merchant = fresh(bagsNews(g));
  // A craft waiting in the queue plays at the Town: the window opens for it (crafting.ts).
  const crafting = craftReady(g);
  // The player came for a tab (goTown): this night's window is theirs, and the ask is spent.
  const asked = z.townAsk;
  z.townAsk = null;
  if (!always && !asked && !g.settings.innShop && !short && !repairShort && !train.short && !registrar && !emissary && !stables && !merchant && !crafting && !supplies.length) return;
  z.shop = { t: 0, sold, short, repairShort, trainShort: train.short, trained: train.trained.length, trainSpent: train.spent, repaired, bought, spent, registrar, emissary, stables, merchant, crafting, supplies, ...(asked ? { asked } : {}) };
  g.emit({ type: 'shop' });
  // The bag too: its « Vendre » works while the window is open.
  g.touch('shop', 'tracker', 'inventory');
}

/** « Repartir », or the shop's timer: the night goes on. */
export function closeShop(g: Game): void {
  const z = g.zone;
  if (!z.shop) return;
  z.shop = null;
  // A cast under way is dropped: nothing was spent (crafting.ts). The training dummy is in the window: it stops, its meters are kept (dummy.ts).
  g.craftCast = null;
  stopDummy(g);
  // The arrival window of a flight: a mount bought there shortens the flight's marks under the frozen clock, so the
  // landing goes on from the window's moment, not from wherever the new marks put `t` (the walk out, then in).
  if (z.phase === 'travel' && landed(g)) {
    const at = flightMarksOf(g).land + Z.flight.landMs * Z.flight.shopAt;
    if (z.t > at + CONFIG.tickMs) z.t = at;
  }
  g.touch('shop', 'tracker', 'inventory');
}

function innStep(g: Game, dt: number): void {
  const z = g.zone;
  const I = Z.inn;
  const night = homeMs(z);
  const dawn = night + I.stayMs;
  const crossed = (at: number) => z.t >= at && z.t - dt < at;
  const group = g.group.length > 1;
  if (crossed(night)) {
    g.say(`${group ? 'Le groupe passe' : 'Tu passes'} la nuit à ${innOf(g.zoneDef())}.`, 'faint');
    g.emit({ type: 'inn', leg: 'stay' });
  }
  // Inside: the innkeeper, before going up to sleep.
  if (!z.shopDone && z.t >= night + I.stayMs * I.shopAt) openShop(g);
  if (z.t >= night && z.t < dawn) {
    // A night's sleep: everyone is full by dawn, whatever they came in with.
    const k = (dt * 100) / I.stayMs;
    g.group.forEach((m) => {
      m.hp = Math.min(100, m.hp + k);
      m.mana = Math.min(100, m.mana + k);
    });
    petHeal(g, k);
  }
  if (crossed(dawn)) {
    g.group.forEach((m) => {
      m.hp = 100;
      m.mana = 100;
    });
    petFull(g);
    // A trip asked during the night: from the inn's door to the flight master, no second hearthstone and no walk back
    // (the landing rolls the new outing).
    if (z.travel) {
      setOff(g, true);
      return;
    }
    newOuting(g);
    g.say(`Bien reposé, ${group ? 'le groupe repart' : 'tu repars'} en chasse.`, 'faint');
    g.emit({ type: 'inn', leg: 'back' });
    g.touch('tracker');
  }
  if (z.t >= dawn + walkBackMs(g)) {
    z.phase = 'wait';
    z.t = 0;
    z.walk = 0;
  }
}

/* ---------- travel (world map): the flight ---------- */

/*
 * « Voyager ici » is WoW's flight, in phase 'travel', its five legs read from `z.t` alone (travelLeg, flightMarks):
 * `hearth`, the hearthstones home to the Town (inn.hearthMs); `town`, the street to the flight master's perch
 * (flight.townMs); `fly`, the flight on the side's flyer (travelMs / mountK; mount.ts flyerOf); `land`, the destination's
 * Town, where the hero's zone switches (landing) and the Town window opens every time (its errands; the sim waits while
 * it is open); `back`, the walk into the zone (inn.walkMs / mountK). No fee, no errands at the departure, no `inn` event
 * (the offline report counts those as outings). A trip asked during the night leaves from the inn's door at dawn.
 */

/**
 * « Voyager ici » on the world map. The trip starts after the current fight (or rest, or night), as a flight from the
 * Town. Refused in a dungeon, while teleporting, and to the zone the hero is headed for. Once landed (at the
 * destination's Town, or walking into the zone), another zone flies again from this Town; on the way there, the flight
 * changes its destination, but not back to the zone left behind.
 */
export function travelTo(g: Game, zoneId: string): boolean {
  const z = g.zone;
  const zd = zoneById(g.content, zoneId);
  if (!zd || g.mode !== 'zone' || g.queue?.phase === 'go') return false;
  if (z.phase === 'travel') {
    if (landed(g)) {
      // Already here; else the Town window shuts and the group goes back to the flight master's perch.
      if (zoneId === g.player.zone) return false;
      closeShop(g);
      z.travel = { to: zoneId };
      z.t = flightMarksOf(g).town;
      z.shopDone = false;
      g.say(`Tu repars : direction ${zd.name}.`, 'dim');
      g.touch('tracker', 'inventory', 'save');
      return true;
    }
    if (zoneId === z.travel?.to) return false;
    // The hearthstones are cast: the flight goes somewhere, and `to` the hero's own zone would read as landed.
    if (zoneId === g.player.zone) {
      g.say(`Tu es déjà en route pour ${zoneById(g.content, z.travel!.to)!.name} : attends d’atterrir.`, 'dim');
      return false;
    }
    z.travel = { to: zoneId };
    g.say(`Tu changes de route : direction ${zd.name}.`, 'dim');
    g.touch('tracker', 'save');
    return true;
  }
  if (zoneId === g.player.zone) {
    if (!z.travel) return false;
    z.travel = null;
    g.say('Tu restes où tu es.', 'dim');
    g.touch('tracker', 'save');
    return true;
  }
  // Saved at once, like the flight as it sets off (setOff): a page closed without its last save still comes back with
  // the trip, not on the road it left.
  z.travel = { to: zoneId };
  if (z.phase !== 'wait') g.say(`Tu prendras le vol pour ${zd.name} dès que possible.`, 'dim');
  g.touch('tracker', 'save');
  return true;
}

/**
 * The flight sets off: by hearthstone to the Town, then to the flight master; `fromTown`, a trip asked during the
 * night, from the inn's door at dawn (the Town leg at flight.fromTownAt, past the landing flash).
 */
function setOff(g: Game, fromTown = false): void {
  const z = g.zone;
  dropShift(g);
  const F = Z.flight;
  const auto = !!z.travel!.auto;
  const to = zoneById(g.content, z.travel!.to)!;
  if (z.invite) {
    g.say(`Tu déclines l’invitation de ${z.invite.mate.name} : tu pars.`, 'faint');
    z.invite = null;
  }
  g.group.filter((m) => m.temp).forEach((m) => zoneLeave(g, m, 'reste ici. « Bonne route ! »'));
  stat(g, 'flights');
  z.phase = 'travel';
  // From the Town's door (a night asked): no stone, no walk. Else the Hearthstone takes the group to the Town and its hour starts; on its
  // cooldown the group walks home along the road first (the inn's way home on foot: the road walked out, homeWalkMs).
  const walked = !fromTown && hearthLeftMs(g) > 0;
  z.walk = walked ? homeWalkMs(g) : 0;
  if (!fromTown && !walked) g.player.hearthCd = g.content.hearthstone.cooldownMs;
  z.t = fromTown ? flightMarksOf(g).town + F.fromTownAt * F.townMs : 0;
  z.hearth = false;
  z.rezzed = false;
  // A quest in hand stays undone: it comes back next time here.
  z.task = null;
  // The destination's errands are still to come.
  z.shopDone = false;
  z.meal = noMeal();
  const band = `niveau ${to.minLevel} à ${to.maxLevel}`;
  const stones = walked ? `${g.group.length > 1 ? 'le groupe rentre' : 'tu rentres'} à pied (pierre de foyer prête dans ${Math.ceil(hearthLeftMs(g) / 60_000)} min)` : stonesText(g);
  g.say(
    fromTown ? `Bien reposé, ${g.group.length > 1 ? 'le groupe rejoint' : 'tu rejoins'} le maître de vol : direction ${to.name} (${band}).`
    : auto ? `${g.zoneDef().name} est trop facile pour toi : ${stones} pour rejoindre le maître de vol, direction ${to.name} (${band}).`
    : `${cap(stones)} pour rejoindre le maître de vol : direction ${to.name} (${band}).`,
    'gold',
  );
  g.emit({ type: 'travel', to: to.id });
  g.touch('party', 'pops', 'tracker', 'inventory', 'save');
}

/** At the flight master's perch: the flyer takes off (the `fly` leg). */
function takeOff(g: Game): void {
  const to = zoneById(g.content, g.zone.travel!.to)!;
  g.say(`${g.group.length > 1 ? 'Le groupe s’envole' : 'Tu t’envoles'} vers ${to.name} à dos de ${flyerName(g)}.`, 'faint');
  g.touch('tracker');
}

/**
 * The flight lands at the destination's Town (the `land` leg): the hero's zone switches and a new outing is rolled
 * there; `z.travel` stays until the walk into the zone ends (landed).
 */
function landing(g: Game): void {
  const to = g.zone.travel!.to;
  g.player.zone = to;
  newOuting(g);
  const zd = g.zoneDef();
  const [done, all] = zoneProgress(g, zd);
  const wait = questsOpen(g, zd).length ? null : questsWaitFor(g, zd);
  const rep = questsOpen(g, zd).length ? null : questsWaitRep(g, zd);
  const quests = !questsLeft(g, zd).length ? 'Tu as déjà fait toutes ses quêtes.' : wait ? `Ses prochaines quêtes demandent le niveau ${wait}.` : rep ? `Ses prochaines quêtes demandent ${rep}.` : done ? `Quêtes faites ici : ${done}/${all}.` : `${all} quêtes t’attendent.`;
  g.say(`Tu arrives : ${zd.name}. ${quests}`, 'gold');
  g.emit({ type: 'arrivedZone', zone: to });
  g.touch('zone', 'tracker', 'save', 'hud');
}

/** The walk into the zone is over: on the road, the trip done (the hearthstone usable again). */
function travelEnd(g: Game): void {
  const z = g.zone;
  z.travel = null;
  z.walk = 0;
  z.phase = 'wait';
  z.t = 0;
  g.touch('tracker', 'save', 'inventory');
}

/** The trip done at once (back from a dungeon: zoneReset): landed there if the flight hadn't, and on the road. */
function arrive(g: Game): void {
  if (!landed(g)) landing(g);
  travelEnd(g);
}

/** A tick of the flight (phase 'travel', the Town window shut): its legs' marks crossed. */
function travelStep(g: Game, dt: number): void {
  const z = g.zone;
  const F = Z.flight;
  const M = flightMarksOf(g);
  // The road rests you too, and the flight.
  const base = (dt / 1000) * Z.rest.perSecond;
  g.group.forEach((m) => {
    m.hp = Math.min(100, m.hp + base);
    m.mana = Math.min(100, m.mana + base);
  });
  petHeal(g, base);
  if (z.t >= M.fly && z.t - dt < M.fly) takeOff(g);
  // Not on a crossing: a resumed save and the dawn's shortcut start past marks.
  if (!landed(g) && z.t >= M.land) landing(g);
  if (landed(g) && !z.shopDone && z.t >= M.land + F.landMs * F.shopAt) {
    openShop(g, true);
    return;
  }
  if (z.t >= M.end) travelEnd(g);
}

/** « Voyager quand la zone devient trop facile » (the world map). */
export function setAutoTravel(g: Game, on: boolean): void {
  g.settings.autoTravel = on;
  g.touch('save', 'tracker');
}

/**
 * With « Voyager quand la zone devient trop facile », a hero over the zone's band or with no quest left open here, idle on
 * the road (between two steps, no trip asked, not on the way to a dungeon), sets off by themselves for the zone that suits them.
 */
function autoTravel(g: Game): void {
  const z = g.zone;
  if (!g.settings.autoTravel || z.phase !== 'wait' || z.travel || g.mode !== 'zone' || g.queue?.phase === 'go') return;
  // The question changes nothing: the hero's key for the fights' estimates is built once for all of it (road.ts heroKeyPinned).
  const to = memoTravel(g, () => heroKeyPinned(g, () => autoTravelTo(g)));
  if (to) z.travel = { to, auto: true };
}

/** Where autoTravel sends the hero now, or null: a question only, nothing in the game changes. */
function autoTravelTo(g: Game): string | null {
  const zd = g.zoneDef();
  // A broke hero (broken gear, nothing to pay the Forge): the usual rule waits, they go where they can earn it back (poor).
  if (poor(g)) return easierZone(g)?.id ?? null;
  // Over the band: the zone that suits them. Within it, but with no quest open to them left here (the dump's chains and sides
  // leave some zones empty for a hero): a zone of their level that has some, never the other side's.
  const L = g.player.level;
  const over = L > zd.maxLevel;
  // Within the band with a quest ready here, nobody sets off: the zone that suits them isn't asked. It lists the quests of
  // every zone of the band, and this runs every tick of a walk (the balance climb spent 90 % of its time there, issue #170).
  const ready = !over && questsAnyReady(g, zd);
  if (ready) return null;
  // Dry here and within the band: they leave only for another zone of the band, not the other side's, with a quest ready. When
  // there is none, suggestZone's answer can't send them anywhere: it isn't asked.
  if (!over && !g.content.zones.some((z) => z.id !== zd.id && z.minLevel <= L && L <= z.maxLevel && territory(g, z) !== 'enemy' && questsAnyReady(g, z))) return null;
  const next = suggestZone(g);
  if (next.id === g.player.zone) return null;
  const dry = !ready && next.minLevel <= L && L <= next.maxLevel && territory(g, next) !== 'enemy' && questsReady(g, next).length > 0;
  return over || dry ? next.id : null;
}

/** What the hero could pay the Forge with at the inn now: their gold and the junk the innkeeper buys (innSale), in copper. */
const purse = (g: Game): number => g.player.gold + g.player.bag.reduce((s, it) => s + (isJunk(g, it) ? worth(it) : 0), 0);

/**
 * The hero is broke (issue #66): a worn piece is broken (no durability left: it counts for nothing) and their gold plus the junk
 * they carry falls short of the Forge's bill. Read from the state each time, nothing saved: the night's repair, a sale or a
 * quest reward ends it.
 */
export function poor(g: Game): boolean {
  const p = g.player;
  return SLOTS.some((k) => broken(p.equipment[k])) && purse(g) < repairBill(g);
}

/**
 * The zone a broke hero goes to: the one suggestZone picks for a level five lower (never under 1), when it is not the zone they
 * are in and its band lies lower than this one's. Null when there is none.
 */
function easierZone(g: Game): ZoneDef | null {
  const zd = g.zoneDef();
  const next = suggestZone(g, Math.max(1, g.player.level - CONFIG.repair.poorLevels));
  return next.id !== zd.id && bandMid(next) < bandMid(zd) ? next : null;
}

/** The spells of poverty the hero was told of (not saved: a reload says it again, once). */
const poorSaid = new WeakSet<Game>();

/**
 * Without « Voyager quand la zone devient trop facile », a broke hero is told once, per spell of poverty, that an easier zone
 * would help (with it, autoTravel sends them there). The spell ends when they are not broke any more.
 */
function poorLine(g: Game): void {
  if (g.settings.autoTravel) return;
  if (!poor(g)) return void poorSaid.delete(g);
  if (poorSaid.has(g) || g.zone.phase !== 'wait') return;
  const to = easierZone(g);
  if (!to) return;
  poorSaid.add(g);
  g.say(`Ton équipement est cassé et tu n’as pas de quoi le réparer : une zone plus facile (${to.name}) t’aiderait à te refaire.`, 'orange');
}

/* ---------- the hearthstone (the bag) ---------- */

/**
 * The hearthstone: the group goes back to the inn once the current fight (event, resurrection) is
 * over; the outing ends there. Used again before that, it is put away. Refused in a dungeon, on the
 * way to the inn or to another zone.
 */
export function useHearth(g: Game): boolean {
  const no = hearthBlocked(g);
  if (no) {
    g.say(no, 'red');
    return false;
  }
  return askHome(g);
}

/** The group goes home once the current fight is over (or puts the stone away): the hearthstone's own flag, whatever its cooldown (on cooldown the trip is on foot). */
function askHome(g: Game): boolean {
  const z = g.zone;
  z.hearth = !z.hearth;
  g.touch('tracker', 'inventory');
  if (!z.hearth) g.say('Tu ranges ta pierre de foyer.', 'faint');
  else if (z.phase === 'dead' || z.phase === 'fallen') g.say(`Tu utiliseras ta pierre de foyer dès que tu seras ressuscité.`, 'dim');
  else if (z.phase === 'come' || z.phase === 'fight' || z.phase === 'die') g.say(`Tu utiliseras ta pierre de foyer après ce combat.`, 'dim');
  else if (z.phase === 'event' || z.phase === 'loot') g.say(`Tu utiliseras ta pierre de foyer dans un instant.`, 'dim');
  return true;
}

/**
 * « Aller aux écuries » and the like (the `goTown` command, the absence summary's goals, sim/goals.ts): home by hearthstone, and the
 * Town window opens on that tab. With the hearthstone blocked (already at the inn, on a flight), the next night or landing opens it.
 * Refused with the window already open (the UI shows the tab itself) or in a dungeon.
 */
export function goTown(g: Game, tab: TownPage): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.shop || !TOWN_PAGES.includes(tab)) return false;
  z.townAsk = tab;
  if (!z.hearth && !homeBlocked(g)) askHome(g);
  return true;
}

/**
 * Why the hearthstone can't be cast by hand right now (in a dungeon, on the way to the inn or to another zone, or still on its
 * hour's cooldown: « Ta pierre de foyer n'est pas prête (23 min). », minutes rounded up), or null.
 */
export function hearthBlocked(g: Game): string | null {
  const no = homeBlocked(g);
  if (no) return no;
  const left = hearthLeftMs(g);
  return left > 0 ? `Ta pierre de foyer n’est pas prête (${Math.ceil(left / 60_000)} min).` : null;
}

/** Why the group can't go home right now (in a dungeon, already at the inn, on a flight), or null: on cooldown it goes on foot. */
function homeBlocked(g: Game): string | null {
  const z = g.zone;
  if (g.mode !== 'zone' || g.queue?.phase === 'go') return 'Ta pierre de foyer ne marche pas ici.';
  if (z.phase === 'inn') return `Tu es déjà à ${innOf(g.zoneDef())}.`;
  if (z.phase === 'travel' || z.travel) return 'Tu es en route pour une autre zone.';
  return null;
}

/**
 * « Rentrer quand le sac est plein »: no slot left, and junk in it for the innkeeper. A bag full of what the
 * hero keeps stays out of it: the inn wouldn't empty it, and the group would go home after every fight.
 */
export function homeFull(g: Game): boolean {
  const p = g.player;
  return p.hearthWhenFull && bagFull(g) && p.bag.some((it) => isJunk(g, it)) && !homeBlocked(g);
}

/**
 * « Réparer automatiquement chaque nuit » also takes worn gear home before it breaks (an item under
 * CONFIG.repair.homeBelow: dungeon after dungeon, the nights at the Town are skipped): by hearthstone, once the gold and
 * the junk for the innkeeper pay the Forge's bill. Short of it, the group hunts on: it would go home after every fight.
 */
export function homeWorn(g: Game): boolean {
  const p = g.player;
  if (!p.autoRepair || homeBlocked(g)) return false;
  if (!SLOTS.some((k) => { const it = p.equipment[k]; return !!it && hasDurability(it) && durOf(it) < CONFIG.repair.homeBelow; })) return false;
  return purse(g) >= repairBill(g);
}

/* ---------- invitations (from the adventurers met on the track) ---------- */

export function acceptInvite(g: Game): void {
  const v = g.zone.invite;
  if (!v) return;
  g.zone.invite = null;
  g.group.push(v.mate);
  // The partner takes their posture, a real cast, when the group next walks (pet.ts queueMateCast).
  g.unposed.add(v.mate.name);
  stat(g, 'groups');
  g.say(`Tu rejoins le groupe de ${v.mate.name} (${v.mate.cls}, ${ROLE_NOUN[v.mate.role]}) pour « ${v.quest} ».`, 'gold');
  // A carry shows at once: their level says it all.
  if (v.mate.traits.includes('carry')) {
    know(g, v.mate, 'carry');
    g.say(`${v.mate.name} est niveau ${v.mate.level} : ${g.content.traits.carry}, le temps d’une quête.`, 'gold');
  }
  g.touch('party', 'pops', 'tracker');
}

export function declineInvite(g: Game, expired = false): void {
  const v = g.zone.invite;
  if (!v) return;
  g.zone.invite = null;
  g.say(expired ? `L’invitation de ${v.mate.name} a expiré.` : `Tu as décliné l’invitation de ${v.mate.name}.`, 'faint');
  g.touch('pops');
}

/** "Inviter dans la guilde" on a partner who just left. */
export function recruitOffer(g: Game): void {
  const m = g.zone.offer;
  if (!m) return;
  // A full roster: refused, with the reason.
  const full = recruitBlock(g);
  if (full) {
    g.zone.offer = null;
    addContact(g, m, { met: roadMeeting(g) });
    g.say(full, 'red', 'guild');
    g.touch('pops');
    return;
  }
  // The renown rule is the same as the dungeon's: no draw.
  const why = renownRefusal(g, m);
  if (why) {
    g.zone.offer = null;
    g.say(`${m.name} décline : ${why}.`, 'red');
    addContact(g, m, { why: 'renown', met: roadMeeting(g) });
    g.touch('pops');
    return;
  }
  const C = CONFIG.guild.recruit;
  // A hopper says yes more easily (CONFIG.tags.rules.hopper.joinK).
  const ch = clamp(joinK(m) * clamp((g.player.rep - C.repPivot) / C.repDiv + ((m.affinity ?? Z.affinity.start) - C.zone.pivot) / C.zone.div, C.min, C.max), C.min, C.max);
  g.zone.offer = null;
  g.touch('pops');
  if (g.rng.zone.chance(ch)) joinGuild(g, m, true);
  else {
    g.say(`${m.name} décline : ${g.content.barks.recruitDecline}`, 'red');
    addContact(g, m, { why: 'declined', met: roadMeeting(g) });
  }
}

export function dismissOffer(g: Game): void {
  // A partner who leaves without joining is kept as a contact.
  if (g.zone.offer) addContact(g, g.zone.offer, { met: roadMeeting(g) });
  g.zone.offer = null;
  g.touch('pops');
}

/**
 * Back from a dungeon: hero and companion only, full health, on the road where the group left it: the step reached, the
 * quest in hand, the hearthstone asked; the step being played when the dungeon called starts over (its fight, its
 * visitor). Called in on the way to the Town, the night is over (its errands were done then: townErrands): a new
 * outing. A trip asked before the run, or a flight under way when it was called in, is done by now: no flight, the
 * group in the new zone (landed there if it hadn't, its Town's errands done on the way in if it had: townErrands).
 */
export function zoneReset(g: Game): void {
  const z = g.zone;
  // A fight dropped on the way (a dungeon called in): nobody keeps its rage.
  if (z.fight) clearPower(z.fight.units);
  // A gathering under way is dropped (its step starts over, its corpses are left); a posture's or a utility's cast stays.
  if (z.cast?.gather) z.cast = null;
  zoneGroupInit(g);
  g.group[0].hp = 100;
  g.group[0].mana = 100;
  petFull(g);
  const home = z.phase === 'inn' && z.t < homeMs(z) + Z.inn.stayMs;
  // A loot window was settled on the way in (queue.ts enterDungeon, run.ts backToZone): none is left open.
  g.loot = null;
  g.craftCast = null;
  stopDummy(g);
  Object.assign(z, { phase: 'wait', t: 0, walk: 0, fight: null, event: null, invite: null, offer: null, shop: null, shopDone: false, meal: noMeal(), rezzed: false, shift: null, shiftFor: -1 });
  if (home) newOuting(g);
  if (z.travel) arrive(g);
  g.touch('party', 'pops', 'tracker');
}

export function zoneStep(g: Game, dt: number): void {
  const z = g.zone;
  // The armor upgrades that came in during a fight are worn once it is over (player.ts wearWaiting).
  wearWaiting(g);
  dressCommission(g);
  const P = Z.pace;
  // At the innkeeper's, the night waits for the player (or the window's timer).
  const shopping = z.shop !== null;
  if (z.shop) {
    z.shop.t += dt;
    // The Town's crafting plays while the window is open, and the window doesn't time out while a cast runs (a real pause); the player can close it.
    // (So does the training dummy's fight, which can run beside a cast: dummy.ts.)
    const casting = craftStep(g, dt);
    const training = dummyStep(g, dt);
    if (casting || training) z.shop.t = 0;
    else if (z.shop.t >= Z.inn.shopMs) closeShop(g);
  } else {
    z.t += dt;
    // (The window is gone by another road than closeShop: the dummy goes with it.)
    if (g.dummy.fight) stopDummy(g);
  }
  if (z.invite) {
    z.invite.t += dt;
    if (z.invite.t >= z.invite.dur) declineInvite(g, true);
  }
  autoTravel(g);
  poorLine(g);
  revealPvp(g);
  if (z.travel && (z.phase === 'wait' || z.phase === 'rest')) setOff(g);
  else if (z.phase === 'wait' || z.phase === 'rest') {
    if (z.hearth) startInn(g, 'hearth');
    else if (homeFull(g)) startInn(g, 'full');
    else if (homeWorn(g)) startInn(g, 'worn');
  }
  switch (z.phase) {
    case 'wait':
      // A cast waiting (a posture picked, a partner's posture on joining, a demon to summon again, a utility) begins before the walk goes on (beginCast);
      // then the hero's road shift for the walk, once (queueShift).
      if (z.cast || queueMateCast(g) || queueShift(g)) {
        beginCast(g);
        break;
      }
      // On a mount, the road between two steps goes by faster (mount.ts). The walk regenerates life and mana (regen.ts).
      walkRegen(g, dt);
      // The road walked out, on foot's scale (the way home walks it back: homeWalkMs): this tick's share of the walk, so a whole walk
      // adds exactly zone.pace.waitMs.
      z.walked += Math.max(0, Math.min(z.t, stepWaitMs(g)) - Math.max(0, z.t - dt)) * roadK(g);
      if (z.t > stepWaitMs(g)) {
        // The walk's end: the shift's fight posture is cast again first (queueArrival), then the step begins.
        if (queueArrival(g)) {
          beginCast(g);
          break;
        }
        nextStep(g);
      }
      break;
    case 'event': {
      const ev = z.event!;
      if (ev.mate && z.t >= ev.dur / 2 && z.t - dt < ev.dur / 2) meetAdventurer(g, ev.mate);
      if (z.t >= ev.dur) eventEnd(g);
      break;
    }
    case 'cast':
      // The hero casts on the cast bar, or a partner summons their demon (the walk stopped); the cast ends at its length, or is gone (a dungeon reset it).
      if (!z.cast) {
        z.phase = 'wait';
        z.t = 0;
      } else if (z.t >= z.cast.ms) finishCast(g);
      break;
    case 'come':
      // A stealthed rogue walks up to the monster slower (posture.ts approachK).
      z.mobX -= dt * P.mobSpeed * approachK(g);
      if (z.mobX <= P.mobStopX) {
        z.mobX = P.mobStopX;
        z.phase = 'fight';
        z.t = 0;
      }
      break;
    case 'fight': {
      const f = z.fight!;
      f.t += dt;
      f.combat.advance(f.t);
      f.seq = pullRecords(g.combat, f.combat, f.seq, (t) => g.say(t, 'dim'));
      // The wipe came (the last fall: death) and put the group in its ghost run.
      if (z.phase !== 'fight') break;
      syncMates(f.units, f.combat);
      f.target = frontTarget(f);
      // The enemy players ride off when the fight drags on (CONFIG.pvp.fleeMs).
      if (f.pvp && !f.combat.over && f.t >= CONFIG.pvp.fleeMs) {
        pvpFlee(g, f);
        break;
      }
      if (f.combat.over === 'win') {
        z.phase = 'die';
        z.t = 0;
      }
      break;
    }
    case 'die':
      if (z.t > P.dieMs) fightEnd(g);
      break;
    case 'loot':
      // The loot window closed (taken, or its time up and the rule applied): on with the step's end.
      if (!g.loot) lootDone(g);
      break;
    case 'rest': {
      // Partners eat their own; the hero recovers what the units eaten still have, at their rate, and the natural rest
      // always (the racial speeds both, not the points).
      const s = dt / 1000;
      const fast = s * Z.rest.perSecond;
      const perk = restK(g);
      const slow = s * Z.rest.natural * perk;
      const take = (k: MealKind): number => mealBite(z.meal, k, perk, s);
      const food = take('food');
      // The pet's life comes back at the hero's rate: the food and the natural rest.
      petHeal(g, food + slow, fast);
      g.group.forEach((m) => {
        if (m.me) {
          m.hp = Math.min(100, m.hp + food + slow + cannibalizeHp(g, dt, m.hp));
          m.mana = Math.min(100, m.mana + take('drink') + slow);
        } else {
          m.hp = Math.min(100, m.hp + fast);
          m.mana = Math.min(100, m.mana + fast);
        }
      });
      if (g.group.every((m) => m.hp >= 99.5 && m.mana >= 99.5) && petsFull(g)) {
        z.phase = 'wait';
        // A meal eaten by hand on the walk: the walk goes on from where it stopped (eatByHand).
        z.t = z.walkFrom;
        z.walkFrom = 0;
        z.meal = noMeal();
        for (const m of g.group) {
          if (!m.drank) continue;
          delete m.drank;
          reshiftMate(g, m);
        }
      }
      break;
    }
    case 'travel':
      // At the destination's Town window, the flight waits for the player (or the window's timer), as the night does.
      if (!shopping) travelStep(g, dt);
      break;
    case 'inn':
      if (!shopping) innStep(g, dt);
      break;
    case 'fallen':
      if (z.t > fallenMs(g)) {
        // A rezzer raises one body a cast; the next cast starts while someone still lies. Without one, the ghost run raises every dead
        // (an invitation accepted meanwhile adds a mate at full life). A won fight is no wipe: groupFell waits for the group's fall.
        const body = rezBody(g);
        for (const m of body ? [body] : g.group.filter((m) => m.hp <= 0)) {
          m.hp = Z.death.rezAt;
          m.mana = Z.death.rezAt;
        }
        g.touch('party');
        if (body && g.group.some((m) => m.hp <= 0)) {
          z.t = 0;
          break;
        }
        z.rezzed = true;
        // The pile waits no more: the loot window opens (or the step goes on without one).
        if (g.loot?.held) {
          g.loot.held = false;
          g.touch('loot');
          z.phase = 'loot';
          z.t = 0;
        } else lootDone(g);
      }
      break;
    case 'dead':
      if (z.t > ghostRunMs(g)) {
        g.group.forEach((m) => {
          m.hp = Z.death.rezAt;
          m.mana = Z.death.rezAt;
        });
        petsSet(g, Z.death.rezAt);
        groupFell(g);
        // The hearthstone used while a ghost: home at once, the meal waits for the inn.
        if (z.hearth) startInn(g, 'hearth');
        else startMeal(g, Z.rest.eatBelow, 'Tu ressuscites et te reposes');
      }
      break;
  }
}
