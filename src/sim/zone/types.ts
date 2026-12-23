import type { ChestDef, MobDef, MobRank, MobShape, NodeDef, ProfessionId, QuestDef, QuestGoal, QuestGoalKind, QuestReward } from '../../content/types.ts';
import { QUALITIES } from '../../content/types.ts';
import type { enemyPets } from '../combat-party.ts';
import type { CombatRecord, Fight } from '../combat/index.ts';
import type { InnLeg } from '../events.ts';
import type { LootDrop } from '../loot-window.ts';
import type { RoadShift } from '../mount.ts';
import type { InnSale } from '../player.ts';
import type { Meal, SupplyBought } from '../road.ts';
import type { PoisonHand } from '../poisons.ts';
import type { PvpEnemy } from '../pvp.ts';
import type { Mate, Quality, SupplyKind } from '../types.ts';
import type { Route } from './path.ts';
import type { WorkPlan } from './plan.ts';


/** `loot`: the group stands at the corpse (or the chest) while its loot window is open (sim/loot-window.ts). */
export type ZonePhase = 'wait' | 'come' | 'fight' | 'die' | 'loot' | 'rest' | 'dead' | 'mourn' | 'fallen' | 'travel' | 'inn' | 'event' | 'cast';

/**
 * Why someone casts out of a fight: a posture picked, the demon summoned again after its fall, the druid's form again after a
 * drink, a utility (Conjure Food, Life Tap, Evocation); a partner who joined takes their posture (`join`); the hero shifts into a road
 * spell for the walk (`shift`) and casts their fight posture again on arrival (`unshift`); or a gatherer works a resource node (`gather`) or the corpses (`skin`).
 */
export type CastWhy = 'pick' | 'resummon' | 'reshift' | 'utility' | 'join' | 'shift' | 'unshift' | 'gather' | 'skin' | 'poison' | 'tame';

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
  /** A taming's (why 'tame'): the creature the hero tames (sim/hunter-pet.ts). */
  tame?: string;
  /** A gathering's (why 'gather' or 'skin'): its state; the cast is its current use. */
  gather?: ZoneGather;
}

/** A step of the outing track: a fight, a quest giver then its objective, a chest, a stranger on the road, a rare monster far out, a resource node (Mining, Herbalism), a town an order sends the hero to. */
export const NODE_KINDS = ['fight', 'quest', 'objective', 'chest', 'adventurer', 'rare', 'node', 'pvp', 'town'] as const;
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

/** What a walk is for (the balance report's kinds): to a quest giver's hub, to an objective, to hand in, between ordinary steps, home, the ghost's run. */
export const WALK_KINDS = ['giver', 'objective', 'handin', 'fight', 'home', 'ghost'] as const;
export type WalkKind = (typeof WALK_KINDS)[number];

/**
 * A walk of the real walks (sim/zone/walk.ts, issue #285): from where the group stood (`from`) to where the step it leads to happens (`to`), `yd` yards in a
 * straight line, planned when the group starts to walk and kept until the next one is planned (`done` once the group arrived: it then stands at `to`).
 * Runtime, never saved: a reload plans it again from the place the group stood.
 */
export interface WalkLeg {
  kind: WalkKind;
  from: [number, number];
  to: [number, number];
  yd: number;
  /** The path over the zone's walk grid (sim/zone/path.ts): its polyline, its land and water yards and the lifts it rides; `yd` is its length. Missing: the straight line from `from` to `to` (a world with no grids, a flat leg). */
  route?: Route;
  /** The step (`outing`) it was planned for. */
  step: number;
  /** No place for this step (or no positions in the world): the walk of old, 40 yards in place, `from` = `to` = where the group stands. */
  flat?: true;
  /** The monster an ordinary fight's walk leads to: the pull draws this one (fight.ts packRoll). */
  mob?: MobDef;
  /** What the walk's end does instead of starting the step: hand in what is ready where the group arrived, or restock at the vendor. */
  then?: 'handin' | 'vendor';
  /** The vendor's name (a `vendor` leg). */
  vendor?: string;
  done?: true;
  /** A « Contourner » pick's time (ms) added to this leg's walk. Runtime. */
  aroundMs?: number;
  /** What a loot window took off the start of this walk (ms, cast.ts restOrWait): its first tick comes after it. Runtime. */
  skipMs?: number;
}


/** The goals of an outing (the player's one choice: Quêtes, Chasser, Récolter, Traquer). */
export const OUTING_GOALS = ['quests', 'hunt', 'gather', 'track'] as const;

/** An outing's goal: `target` is a mob id for hunt and track, a node id for gather; `count` how many to gather. */
export interface OutingGoal {
  kind: (typeof OUTING_GOALS)[number];
  target?: string;
  count?: number;
  /** « Chasser »: the camp of the target the hero hunts at (a row of the goal window); missing: its biggest. */
  at?: [number, number];
}

/** A road moment's kind (sim/zone/moments.ts, issue #482) and the picks its options carry. */
export type RoadKind = 'rare' | 'camp' | 'pack' | 'node' | 'giver' | 'help' | 'hurt';
export type RoadPick = 'skip' | 'go' | 'around' | 'fight' | 'wait' | 'on' | 'take' | 'help' | 'rest' | 'push';

/** One option of the « Sur la route » frame: its time added, risk (pips), XP and reward line, as the frame shows them. */
export interface RoadOption {
  pick: RoadPick;
  label: string;
  addMs: number;
  risk: 0 | 1 | 2 | 3;
  xp: number;
  reward: string;
  /** A node detour's worth in copper, its loot at the vendor's price (#562): read by the balance pilot only, never shown. */
  copper?: number;
}

/** The open moment: `step` the outing index it was raised for, `t` the time waited, `dur` the timer, `waitUntil` the game clock « Attendre » waits to. Runtime, never saved. */
export interface RoadMoment {
  id: number;
  kind: RoadKind;
  step: number;
  name: string;
  options: RoadOption[];
  defaultPick: RoadPick;
  t: number;
  dur: number;
  waitUntil?: number;
  /** A giver moment's quest, by its dump entry id (wave 2, issue #532). */
  quest?: string;
  /** A help moment's attacker, by monster id (wave 2, issue #532). */
  mob?: string;
}

/** What a click on a mark of the zone map orders (issue #500): a giver's quests to take, a hand-in, a quest's objective, a camp of the route, a rare, a town. */
export const ORDER_KINDS = ['giver', 'ender', 'objective', 'camp', 'rare', 'town'] as const;

/**
 * The order the player gave from the zone map (issue #500): one at a time, kept until its job is done, cancelled or the hero's third death.
 * Saved (`Player.mapOrder`); the node it puts on the outing's track is runtime.
 */
export interface MapOrder {
  /** What the click orders. */
  kind: (typeof ORDER_KINDS)[number];
  /** The zone the mark is in (the hero's own, or another one: the trip comes first). */
  zone: string;
  /** The mark's place, in yards of the zone. */
  at: [number, number];
  /** An `objective`'s quest (its dump entry), or the one a `giver` or an `ender` mark was clicked for. */
  quest?: number;
  /** A `camp`'s or a `rare`'s monster id. */
  mob?: string;
  /** A `camp`'s spawn point (an index into the zone's points). */
  point?: number;
  /** A `town`'s id (sim/towns.ts). */
  town?: string;
  /** The hero's deaths since the order was given: it ends at `death.outingMax` (kept here, the outing's own count is forgotten on a reload). */
  deaths: number;
}

/** One monster of a pack: who stands at the spawn point `point` of zone `zone` (sim/zone/spawns.ts). */
export interface PackMember {
  mob: MobDef;
  point: number;
  zone: string;
}

export interface OutingNode {
  kind: NodeKind;
  /** The node an order put on the track (`MapOrder`). Runtime, never saved: the next outing and a load put it back (sim/zone/order.ts). */
  order?: true;
  /** A `town` step's town, by id (sim/towns.ts). */
  town?: string;
  /** The stop's planned spot, in yards of the zone. */
  at?: [number, number];
  /** A stop made of fights at a camp, for a goal that grinds (or a log with nothing workable). */
  grind?: true;
  /** A fight on the way that was gone around, not fought (a road moment's « Contourner », a pack the group would not pull): the outing's summary does not count it. Runtime. */
  around?: true;
  /** A giver's stop spliced in by a road moment's « Prendre la quête » (wave 2, issue #532). Runtime. */
  passing?: true;
  /** A stranger's attackers spliced in by a road moment's « Aider » (wave 2, issue #532). Runtime. */
  help?: true;
  /** The spawn point (an index into the zone's points, sim/zone/spawns.ts) a fight on the way was met at. */
  point?: number;
  /** The monsters that stand together and fight as one (a fight on the way): each is its own foe, and each of its points goes down on the win. Without it, the fight is one monster's. */
  pack?: PackMember[];
  /** A stop the player's goal made (a node to gather, the rare tracked): the route keeps it while it is the one under way. */
  goal?: true;
  /** A fight on the way, not a stop of the route. */
  met?: true;
  /** Just added to the route: the bar flashes it once. Runtime, never saved. */
  fresh?: true;
  /** Runtime only: the extras of the walk to this stop were drawn (once a stop: a walk planned again after a fight on the way draws none). */
  drawn?: true;
  /** The quest a giver hands out, and its objective. */
  plan?: QuestPlan;
  /** The rare monster a `rare` step holds (rolled with the track). */
  mob?: MobDef;
  /** The resource node a `node` step holds (rolled with the track). */
  node?: NodeDef;
  /** The treasure chest a `chest` step holds (#545: the zone's real one at its point `point`, walked to). */
  chest?: ChestDef;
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
  /** A giver's step: the quests already offered at it, so one put off or refused is not offered twice in a visit. Runtime. */
  offered?: QuestDef[];
  /** A road moment was raised for this node (once). Runtime. */
  asked?: true;
  /** The non-default pick of a road moment: the XP and gatherings at the pick, so the summary counts what it paid. Runtime. */
  roadPick?: { xp0: number; gathers0: number };
}

/**
 * A quest of the hero's log (`ZoneState.log`): picked up at a giver, worked at an objective step, handed in at a later giver step or at the inn.
 * `z.task` is the one being worked now (an entry of the log), null off an objective step.
 */
export interface ZoneTask {
  plan: QuestPlan;
  /** The zone the quest belongs to (its def's): it is worked only there; elsewhere it waits in the log and counts toward its cap. */
  zone: string;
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
  /** Its objective is met: the quest is ready, and waits in the log to be handed in (the next giver step, or the outing's end at the inn: a `turnin` event). */
  done?: boolean;
}

/**
 * `quest`: a giver's step begins, the giver walks up. Then, one after the other: a `turnin` for each ready quest of the zone, then an `offer`
 * for each quest open to the hero and not in the log, until it is full.
 * `offer`: the giver's frame for the quest in `ZoneEvent.plan`: it is taken when the frame ends (« Accepter », or its time).
 * `turnin`: the reward frame for the ready quest in `ZoneEvent.plan`: the quest is done when it ends (« Terminer la quête », or its time).
 */
export type EventKind = 'quest' | 'offer' | 'turnin' | 'chest' | 'adventurer' | 'gather' | 'deliver' | 'explore';

/** Something that comes to the group on the road (phase 'event', timed by z.t). */
export interface ZoneEvent {
  kind: EventKind;
  dur: number;
  /** An `offer` or `turnin` event's quest: the plan the frame shows (the giver's step keeps it as `node.plan` for the road too). */
  plan?: QuestPlan;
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
  /** A pack's monsters (`OutingNode.pack`), one per foe at the pull; the fight's `mob` is the first. Unset: every foe is `mob`. */
  pack?: PackMember[];
  /** A pack's foe id → its monster and its level (reinforcements included): read with `mobOf` (sim/zone/pack.ts), never directly. */
  foeMob?: Map<string, MobDef>;
  foeLevel?: Map<string, number>;
  pvp: PvpEnemy[] | null;
  /** Unit id → the fight time it acts on its call to retreat (retreat.ts), made at the first call. Not saved. */
  retreatAt?: Map<string, number>;
  /** The foes as the last retreat check saw them: the fight time of the read, their total life and every id seen. Not saved. */
  retreatSeen?: { at: number; hp: number; ids: Set<string> };
  /** The last combat record read for the retreat's chat lines (retreat.ts `retreatLines`). Not saved. */
  retreatRead?: CombatRecord;
  /** The enemy players' pets, in the order of `foeIds` after the players (combat-party.ts enemyPets). */
  pvpPets?: ReturnType<typeof enemyPets>;
  /** A PvP fight's honorable kills so far (the enemies killed who weren't gray to the hero). */
  honor?: number;
  /** The honor those kills paid, summed. */
  honorPts?: number;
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
  /** The outing under way's start (sim/zone/summary.ts), until its end is said; null between two. Runtime. */
  sum: OutingSum | null;
  /** Why the route was dropped (the bar says it), else null. */
  stuck: string | null;
  /** The track the route made (`routeStops`): the route's rules (refresh, the fights on the way, the stuck rule) apply only while `track` is this very array, so a track set by hand is left as it is. Runtime. */
  routeTrack: OutingNode[] | null;
  /** The spawn points already met on this outing's legs (spliced in as fights on the way): a point is met once an outing. Runtime. */
  metPts: Set<number>;
  /** The open road moment (the walk, the timers and the regen stand still), else null. Runtime. */
  moment: RoadMoment | null;
  /** A window or a veil is over the screen (the UI's `screenCovered`): no road moment is raised meanwhile. Runtime. */
  covered: boolean;
  /** The time (ms) a « Contourner » pick adds to the next leg planned; ensureLeg moves it onto the leg. Runtime. */
  aroundMs: number;
  /** This outing's moments: raised, the game clock of the last, the next id. Runtime. */
  roads: { raised: number; lastAt: number; seq: number; givers: Set<string> };
  /** The game clock of the last XP gained and of the last stop reached: the stuck rule's two clocks (stops.ts `checkStuck`). Runtime. */
  lastGainAt: number;
  lastStopAt: number;
  /** The goal « Récolter »: the items gathered this outing, and the node points (sim/zone/spawns.ts `nodePoints`) already visited. Runtime. */
  gathered: number;
  nodePts: Set<number>;
  /** The goal « Traquer »: the game clock the hero began to wait for the rare at its spot (null: not waiting). Runtime. */
  waitSince: number | null;
  /** The goal « Traquer »: the rare's stop was passed this outing (killed, or the wait over). Runtime. */
  goalPassed: boolean;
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
  /**
   * Where the group stands in the zone, in yards of the world (`[x, y]`, x north, y west; saved with the outing): at its inn or flight master when it has
   * none yet. `atZone` is the zone it belongs to (runtime: a position of another zone is not read). `leg`: the walk under way or the last one walked (WalkLeg).
   */
  at: [number, number] | null;
  atZone: string | null;
  leg: WalkLeg | null;
  /** x of the incoming mob on the 320 px scene (the "come" phase walks it in). */
  mobX: number;
  fight: ZoneFight | null;
  /** This outing's steps, rolled when the group sets off from the inn (CONFIG.zone.outing). */
  track: OutingNode[];
  /** Steps done since the group left the inn: the index of the current one. */
  outing: number;
  /**
   * The quest log (sim/zone/log.ts): the quests the hero holds, at most CONFIG.zone.quest.logMax, in the order they were taken. It persists
   * across outings, nights, dungeons, flights and reloads (the outing's save). Each entry is `ZoneTask.zone`'s: only those of the hero's zone are
   * worked (the first one not `done`, in this order, at each objective step: logWork); a `done` one is ready and waits for a giver step or the
   * inn; the others of the log are of another zone and wait there. A quest leaves the log when it is handed in, given up, put off or skipped.
   */
  log: ZoneTask[];
  /**
   * The quest being worked: an entry of `log` while an objective step is under way (its fights, its events), else null. Kills and drops
   * count for every quest of the log that wants them, not only this one.
   */
  task: ZoneTask | null;
  /** The quest log's own tally this session, for the balance report (not saved): giver steps played, quests handed in, kills that paid a quest, kills that paid two or more. */
  tally: { hubs: number; handedIn: number; credited: number; shared: number };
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
  travel: { to: string; auto?: boolean; route?: TravelRoute; meets?: TripMeet[] | null; paused?: number; fight?: OutingNode; passed?: Set<number> } | null;
  /** A member was just resurrected (phase 'fallen' ended): the next move is a meal, whoever is low (runtime, not saved). */
  rezzed: boolean;
  /** The hero let go of their body during a 'fallen' wait with a rezzer: their ghost run is under way (saved with the outing while in 'fallen'). */
  released: boolean;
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
    /** The quartermaster has a rank good in reach or a Marks' quest the bags can pay (quartermaster.ts quartermasterNews): the window opens on his tab. */
    quartermaster?: boolean;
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
  /** The trip to a class trainer's town, from the home town, ms (0: none): a leg of the way home between the first leg and the night, and the same again on the way back. Saved in the outing as `train`. */
  trainMs: number;
  /** The town the night is spent in (`town:…`, sim/towns.ts): set when the way home starts (inn.ts startInn), null otherwise; saved in the outing. */
  town: string | null;
  /**
   * The offers already shown this session (the registrar's, guild.ts registrarNews; the emissary's, reputation.ts
   * emissaryNews; the stables', mount.ts stablesNews; the goods vendor's, bags.ts bagsNews): the window opened for each once.
   */
  registrar: string[];
  /** This night's shop has been (or the restock done, when the window is off). */
  shopDone: boolean;
  /** The planner is due (`plan.ts`): set at a decision point (a new outing, a hand-in, a level, an outing's end), cleared by the question. Runtime, never saved. */
  decide: boolean;
  /** The planner's last answer (the trace reads it). Runtime, never saved. */
  lastPlan: WorkPlan | null;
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

export const noRewards = (): QuestRewards => ({ items: Object.fromEntries(QUALITIES.map((q) => [q, 0])) as Record<Quality, number>, food: 0, drink: 0 });

/** The Town window's pages: the innkeeper, the blacksmith, the goods vendor, the guild registrar, the faction's emissary, the PvP quartermaster, the stables, the class trainer, the professions'. */
export const TOWN_PAGES = ['inn', 'forge', 'merchant', 'guild', 'emissary', 'quartermaster', 'stables', 'trainer', 'professions', 'dummy'] as const;
export type TownPage = (typeof TOWN_PAGES)[number];

/** Why the group goes back to the inn: the end of the outing, the hearthstone, nothing left to eat, a full bag, or worn-out gear. */
export type InnWhy = 'end' | 'hearth' | 'out' | 'full' | 'worn';

/**
 * Why an outing ended: its goal was met (`goal`: the route's last stop for « Quêtes », the count or the rare), the bags were full, the provisions ran out,
 * the gear was worn, the hearthstone was used, the route was dropped for a grind and ran out (`stuck`), or the log had nothing to work and the grind ran out (`dry`).
 */
export type OutingEnd = 'goal' | 'full' | 'out' | 'worn' | 'hearth' | 'stuck' | 'dry';

/** What the outing under way began with (the summary at its end is the difference): the game clock, the XP points (the genre's, from level 1), the gold, and the counts it adds to. Runtime. */
export interface OutingSum {
  goal: OutingGoal;
  t: number;
  xp: number;
  gold: number;
  handedIn: number;
  rares: number;
  /** The hero's own gatherings this outing (a node, a corpse skinned) and the item ids they and the fights gave. */
  gathers: number;
  loot: string[];
  /** The log had nothing to work at the start: the outing is a grind (Quêtes fell back). */
  dry: boolean;
  /** The road moments answered with a non-default pick: how many, how many paid, the XP they paid. */
  roads: { n: number; good: number; xp: number };
}

/**
 * One stretch of the way between two zones (issue #339, step 2, sim/zone/route.ts), played during the flight's `fly` leg, one after the other, one way: on foot (`walk`: across a zone's
 * grid or over the ground between zones), on a flyer over the lines the hero knows (`fly`), waiting at a dock for the transport (`wait`) and riding it (`ride`). `from` and `to` are Classic's names
 * (masters, docks, zones), `ms` its game time (a `wait` is the hero's own, from the clock), `fare` the copper of a `fly` (paid at take-off with the rest), `learn` the masters a `walk` passes
 * (learned on arrival).
 */
export interface RouteLeg {
  kind: 'walk' | 'fly' | 'wait' | 'ride';
  ms: number;
  from: string;
  to: string;
  yd?: number;
  /** A walk's two ends, in the world's yards (`from`'s place, `to`'s): what the minimap follows while the hero walks it. */
  fromAt?: [number, number];
  toAt?: [number, number];
  fare?: number;
  /** A walk from where the Hearthstone lands to the zone's flight master (#470): the first leg of a zone change when the inn and the master are apart. */
  home?: true;
  by?: 'ship' | 'zeppelin';
  /** The transport (`wait`, `ride`): its id, and the stretch's own world numbers (`TripRide`'s): the transport stands at the dock from `dockAt` of the wait (ms into the leg). */
  transport?: string;
  dockAt?: number;
  learn?: string[];
  /** A walk across a border: its stretches, each in its zone, the way the grids take it (`cross.ts`). Runtime: rebuilt with the route, never saved. */
  pieces?: Array<{ zone: string; pts: Array<[number, number]> }>;
}

/**
 * A pack a trip's walk will meet (`tripMeets`): the zone it stands in, its points (indexes in the zone's spawn points) and `at`, the trip's mark in ms from its start (`ZoneState.t`) where the walk comes within its aggro range.
 * Runtime, never saved: rebuilt from the route after a load.
 */
export interface TripMeet {
  zone: string;
  points: number[];
  at: number;
}

/** The way a trip to another zone takes, planned when the group sets off and saved with it (`ZoneState.travel.route`): the legs in order, their whole time and the fare. */
export interface TravelRoute {
  ms: number;
  fare: number;
  legs: RouteLeg[];
  /** The fare is paid (at take-off: a reload after it must not pay twice). */
  paid?: true;
  /** A flight over the known masters would have been quicker, but the purse could not pay it: the hero walked (the tally's). */
  walkedFor?: 'money';
}

/**
 * A leg of the flight to another zone (phase 'travel'): the hearthstone home, the Town's street to the flight master's
 * perch, the flight itself, the landing Town (its window), the walk into the zone. With the stone on its cooldown, the first leg is
 * the walk home along the road (`walk`: the same as the inn's, z.walk) instead of the stone's cast.
 */
export type TravelLeg = 'hearth' | 'walk' | 'town' | 'fly' | 'land' | 'back';
/** A leg of either trip, the inn's or the flight's (what the views read: legOf). */
export type TripLeg = InnLeg | TravelLeg;

/** What the render needs of a pack before it comes: a monster's picture and count, or the enemy players (foreseePack). */
export type PackLook = { kind: 'mob'; display: number; mob: string; mobs: number; elite: boolean } | { kind: 'pvp'; enemies: readonly PvpEnemy[] };

/**
 * What waits in the loot window for the hero (sim/loot-window.ts): loot nobody keeps (grays, trade goods, what no one in
 * the group can use), for the innkeeper, and the hero's share of usable gear (`won`).
 */
export type Pickup = LootDrop[];

/** Why a meal by hand is refused (eatBlock), in one French line. */
export type EatRefusal = 'none' | 'dead' | 'dungeon' | 'busy' | 'full' | 'eating';
