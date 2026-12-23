import type { InnSale } from './player.ts';
import type { SupplyBought } from './road.ts';
import type { ChatCat, Seg, Tone } from './text.ts';
import type { ProfessionId, PvpSide, StatKey } from '../content/types.ts';
import type { ClassId, Item } from './types.ts';
import type { MatchView } from './bg/types.ts';
import type { OutingEnd, OutingGoal } from './zone/types.ts';

export type InnLeg = 'hearth' | 'walk' | 'train' | 'stay' | 'back';

/** What a level brought the hero (player.ts gainXP): life and mana (null for a class without) on the sheet, and each base stat that went up. */
export interface LevelGains {
  life: number;
  mana: number | null;
  stats: Array<[StatKey, number]>;
}

/**
 * A chat line worth recalling later (the offline catch-up's highlights, sim/offline.ts): a level reached, a new rank
 * with a zone's faction, a rares collection or a zone's quests completed, a wished item got, an achievement earned. The chat event's `of` says
 * what it is about (a faction's id for a rank): a later line of the same mark about the same thing
 * replaces it there, as a later level does.
 */
export type ChatMark = 'level' | 'rank' | 'collection' | 'zone' | 'wish' | 'ach';

/**
 * What the simulation tells the outside world. The UI drains these each frame;
 * a headless run can count them (the "timeline" of the target architecture).
 */
export type SimEvent =
  | { type: 'chat'; segs: Seg[]; tone?: Tone; cat: ChatCat; mark?: ChatMark; of?: string }
  | { type: 'levelUp'; level: number; gains: LevelGains }
  /** The hero's tamed pet reached `level` (hunter-pet.ts petGainXP). */
  | { type: 'petLevel'; level: number }
  /** The hero died in the zone (the group may go on without them: a rez or a ghost run follows). */
  | { type: 'death' }
  /** A zone fight was broken off (sim/zone/retreat.ts `retreatEnd`): no kill, no loot. */
  | { type: 'retreat' }
  /** The hero got an item to keep or to wear (player.ts addBag): loot, a roll won, a purchase. */
  | { type: 'item'; item: Item }
  /** A bag was put on in a bag slot (sim/bags.ts wearBag: looted, rewarded, bought, or « Équiper »): the bag worn. */
  | { type: 'bagWorn'; item: Item }
  /** A fight started (zone or dungeon). */
  | { type: 'fight' }
  | { type: 'rest' }
  /** The hero starts a cast out of a fight (zone.ts beginCast: a posture, a utility; instant ones too): the spell's id and how long it takes. */
  | { type: 'cast'; spell: number; ms: number }
  /** A gatherer finished a node or the corpses (sim/professions.ts, zone.ts finishCast): `uses` gathered, the hero's own or a partner's. */
  | { type: 'gather'; prof: ProfessionId; who: 'me' | 'mate'; uses: number }
  /** The posture in effect changed (posture.ts applyPosture; null: none): the render's shift flash. */
  | { type: 'posture'; line: string | null }
  /** A quest item was collected or gathered. */
  /** A quest line moved (a kill counted, an item in the bag, a use, a place found): `by` what did it, for the pop over the fight. */
  | { type: 'questItem'; by?: 'kill' | 'object' }
  /** The giver walked up: their frame opens (it waits for « Accepter », or its time: zone.ts acceptQuest). */
  | { type: 'questOffer' }
  /** The objective is met: the reward frame opens (it waits for « Terminer la quête », or its time: zone.ts completeQuest). */
  | { type: 'questTurnIn' }
  /** A « Sur la route » moment is raised: the frame opens (sim/zone/moments.ts, issue #482). */
  | { type: 'roadMoment' }
  /** The outing is over: the hearthstone cast to the inn starts (`hearth`), or, with the stone on its cooldown, the walk home along the road (`walk`), the night (`stay`), the walk back out (`back`). */
  | { type: 'inn'; leg: InnLeg }
  /**
   * The outing is over, as the way home starts (sim/zone/summary.ts): the goal it had, why it ended, whether the route fell back to a grind (`dry`: the log had
   * nothing to work; `stuck`: the route was dropped), what it met (quests handed in and still in the log, the fights on the way, gatherings, rares killed),
   * its game time, the XP points and the copper it gave, and the ids of the items got.
   */
  | { type: 'outingEnd'; goal: OutingGoal; why: OutingEnd; fell: 'dry' | 'stuck' | null; met: { handedIn: number; inLog: number; fights: number; gathers: number; rares: number }; ms: number; xp: number; gold: number; loot: string[]; roads: { n: number; good: number; xp: number } }
  /** In at the inn: the innkeeper's window opens (it waits for the player, or its timer). */
  | { type: 'shop' }
  /**
   * In at the Town, every night (window or not; not on the way to a dungeon, zone.ts townErrands): what the innkeeper
   * bought back (`sold`), what the restock bought per kind and paid (`bought`, `spent`), what the Forge's night cost
   * (`repaired`), the spell ranks the trainer taught (`trained`, for `trainSpent` copper), and whether the restock, the repair or the training fell short for lack of gold.
   */
  | { type: 'errands'; sold: InnSale; bought: SupplyBought; spent: number; repaired: number; short: boolean; repairShort: boolean; trained: number; trainSpent: number; trainShort: boolean }
  | { type: 'queueFilled' }
  /** Everyone accepted: play the teleport, then dispatch `enterDungeon`. */
  | { type: 'teleport'; classes: ClassId[] }
  | { type: 'enterDungeon' }
  | { type: 'arrived'; index: number }
  /** A run's summary: how it ended, the dungeon's name and the wipes the group suffered. */
  | { type: 'summary'; kind: 'done' | 'kick' | 'gaveUp'; dungeon: string; wipes: number; raid?: true }
  /** One of the hero's rolls ran out its time unanswered and passed (loot.ts: the « Jets automatiques » is « Je décide »). */
  | { type: 'rollLapsed' }
  | { type: 'backToZone' }
  /** The charter is bought: the guild exists (the UI asks for its name). */
  | { type: 'guildFounded' }
  /** A rival guild's courtship of a member ended (rivals.ts poachStep): they left, stayed, or stayed after the hero talked to them. */
  | { type: 'poach'; name: string; guild: string; outcome: 'left' | 'stayed' | 'kept' }
  /** The flight to another zone (world map) sets off: the hearthstone home, the Town, the flight (zone.ts travelLeg). */
  | { type: 'travel'; to: string; route?: { ms: number; flights: number; boats: number; walkedFor: boolean } }
  /** A fight on a trip's way is over, one event a fight (zone/loot.ts lootDone: won; zone/fight.ts death: the hero died there, `gaveUp` when it was the outing's last death and the trip is dropped). */
  | { type: 'tripFight'; died: boolean; gaveUp: boolean }
  /** The order of the zone map (sim/zone/order.ts): given, or ended (cancelled, done, the third death, nothing progressing, its quest given up). */
  | { type: 'order'; state: 'given' | 'cancel' | 'done' | 'deaths' | 'stuck' | 'failed' }
  /** A flight master's fare was paid as the flyer took off (copper actually taken from the purse; travel.ts takeOff, discover.ts payFare). */
  | { type: 'fare'; copper: number }
  /** The hero learned a flight master (discover.ts learnNode). */
  | { type: 'taxiLearned'; id: string }
  /** The flight got there: at the landing, the destination's Town (or at once, back from a dungeon). */
  | { type: 'arrivedZone'; zone: string }
  /** An achievement was earned (sim/achievements.ts earn; never for the silent retro grant at load). */
  | { type: 'achievement'; id: string }
  /** A subzone of the zone was discovered (sim/explore.ts). */
  | { type: 'discover'; zone: string; area: string }
  /** A battleground match began (sim/bg/): the hero is in its preparation. */
  | { type: 'bgStart'; bg: string; night?: number }
  /** The battleground's wait is over: a proposal stands (`auto`: accepted by the setting). */
  | { type: 'bgProposal'; bg: string; auto: boolean }
  /** The proposal was left (`expired: false`) or ran out (`true`); no deserter. */
  | { type: 'bgDeclined'; bg: string; expired: boolean }
  /** The gates opened: the match is on. */
  | { type: 'bgGates'; bg: string }
  /** A side began to assault a base (`place`: its id; in Alterac Valley the objective's id and `name`), for `side`. */
  | { type: 'bgAssault'; bg: string; place: string; side: PvpSide; name?: string }
  /** A base is held by `side`. */
  | { type: 'bgTaken'; bg: string; place: string; side: PvpSide; name?: string }
  /** A base under assault was held again by its holder. */
  | { type: 'bgDefended'; bg: string; place: string; side: PvpSide; name?: string }
  /** An Alterac Valley tower (`tower`: its objective id, `name`) of `side` burnt to the ground. */
  | { type: 'bgTower'; bg: string; tower: string; name: string; side: PvpSide; state: 'destroyed' }
  /** The fight against `side`'s general began. */
  | { type: 'bgGeneral'; bg: string; side: PvpSide }
  /** A player of the match fell (`me`: the hero). */
  | { type: 'bgDeath'; bg: string; name: string; me: boolean }
  /** An NPC of the map fell (a guard, a captain, a marshal, a general of `side`). */
  | { type: 'bgNpcDead'; bg: string; npc: string; name: string; kind: 'guard' | 'captain' | 'marshal' | 'general'; side: PvpSide }
  /** The graveyards raised their dead. */
  | { type: 'bgWave'; bg: string }
  /** A side's score first reached `arathi.nearWin`. */
  | { type: 'bgNear'; bg: string; side: PvpSide }
  /** A player took `flag`'s side's flag (Warsong Gulch): `by` is his name. */
  | { type: 'bgFlagTaken'; bg: string; flag: PvpSide; by: string }
  /** The carrier of `flag`'s side's flag fell: it lies where he did. */
  | { type: 'bgFlagDropped'; bg: string; flag: PvpSide; by: string }
  /** `flag`'s side's flag is back on its stand: returned by a player of its side, or (`by` null) after its time on the ground. */
  | { type: 'bgFlagReturned'; bg: string; flag: PvpSide; by: string | null }
  /** `by` of `side` captured the flag of `flag`'s side. */
  | { type: 'bgCapture'; bg: string; flag: PvpSide; side: PvpSide; by: string }
  /** The match is over (`quit`: the hero left it; `score`: the hero's side and the other's). */
  | { type: 'bgEnd'; bg: string; night?: number; won: boolean; quit: boolean; score: [number, number]; view: MatchView };

/**
 * Coarse "this part of the state changed" flags, so views re-render only what moved. `talents`: the hero's talent ranks (or the spec
 * label they give) changed: the talent window redraws on it.
 */
export type Change = 'party' | 'pops' | 'inventory' | 'guild' | 'lootLog' | 'queue' | 'hud' | 'tracker' | 'save' | 'zone' | 'shop' | 'loot' | 'achievements' | 'talents' | 'honor' | 'bg';
