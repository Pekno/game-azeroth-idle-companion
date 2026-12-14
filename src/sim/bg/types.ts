import type { BattlegroundDef, PvpSide } from '../../content/types.ts';
import type { Rng } from '../rng.ts';
import type { Game } from '../game.ts';
import type { Fight } from '../combat/index.ts';
import type { PvpEnemy } from '../pvp.ts';
import type { Mate } from '../types.ts';

/** What a player of a match is doing. */
export type BgState = 'prep' | 'idle' | 'walk' | 'fight' | 'dead';

/** A player of a match: a PvP enemy's make (race, class, level, role, gear score) with his side, his seat and where he is. */
export interface BgPlayer extends PvpEnemy {
  team: PvpSide;
  /** His seat in his team, 0-based; the hero's team lists the hero first. */
  slot: number;
  /** The hero. */
  me?: true;
  /** One of the hero's guild's members. */
  guild?: true;
  /** A twink (sim/bg/roster.ts): the bracket's top level and a better gear score. */
  twink?: true;
  /** Life and mana, percent. */
  hp: number;
  mana: number;
  /** The id of the place he stands at, or leaves from while walking. */
  place: string;
  /** The place he walks to (`state` 'walk'); null otherwise. */
  to: string | null;
  /** The places he walks through after `to`, the last one his destination ([] when `to` is the last leg). */
  path: string[];
  /** The match time he arrives at `to`. */
  arriveAt: number;
  state: BgState;
  /** The place he has chosen to be at (his objective); null: none yet. */
  target: string | null;
  /** The match time of his last choice. */
  pickedAt: number;
  /** Killing blows and deaths in this match (counters only, no draw). */
  kills: number;
  deaths: number;
  /** The rules' counters, named by `BgRules.feats` (Arathi Basin: bases assaulted and defended; Alterac Valley has four); counters only, no draw. */
  feats: number[];
}

/** A place of the map: a base or a start; the graveyard it carries (its id in the battleground's data). */
export interface BgPlace {
  id: string;
  name: string;
  /** Yards, the dump's map. */
  at: [number, number];
  kind: 'base' | 'start' | 'flag' | 'mid';
  /** The graveyard of the place (a start's own, a base's follows its holder unless the data gives it a side), or null. */
  graveyard: { id: number; side?: PvpSide } | null;
  /** The place on the battleground's picture (the data's `PvpSpot.map`, 0..1 from its left and top). */
  map: [number, number];
}

/** A creature of the map (a guard, a captain, a marshal, a general): it fights where it stands, on its side, and keeps its life between fights. */
export interface BgNpc {
  id: string;
  /** The creature's key in the world's `creatures`. */
  npc: string;
  name: string;
  side: PvpSide;
  /** The id of the place it stands at. */
  place: string;
  kind: 'guard' | 'captain' | 'marshal' | 'general';
  /** Life, percent. */
  hp: number;
  dead: boolean;
  /** The id of the tower it guards (a guard or a marshal), if any. */
  tower?: string;
}

/** One of Alterac Valley's objectives: a tower (or bunker) to burn or a graveyard to take; its clock is `Match.bases[id]` (the same `BgBase` as Arathi Basin's bases). */
export interface AvObjective {
  /** `tower:<event id>` or `gy:<graveyard id>`: the key of `Match.bases`. */
  id: string;
  kind: 'tower' | 'graveyard';
  /** The place it stands at. */
  place: string;
  name: string;
}

/** Alterac Valley's own state in a match (`Match.av`; null in the other battlegrounds). */
export interface AvState {
  /** Every objective, in the road's order (at a place, the towers before the graveyards). */
  objectives: AvObjective[];
  /** The towers burnt to the ground, by objective id: gone for good, with their guards and marshal. */
  destroyed: Record<string, boolean>;
  /** The number of the fight a general is in (`BgFight.no`) once `bgGeneral` was emitted for it; null while he is not fought. */
  generalFight: Record<PvpSide, number | null>;
  /** What the hero's side was paid for, by event (`tower:<id>`, `captain`, `general`, `end`): counters on the match, so a quit keeps what was paid and nothing is paid twice. */
  paid: Record<string, boolean>;
}

/**
 * What the screen draws of the hero's fight (the living seated units only): rebuilt, with a new `key`, each time a unit is seated or falls,
 * so the screen's choreography starts over.
 */
export interface BgScene {
  key: object;
  /** Each hero-side unit's id (the hero, his allies, their pets) to the Mate that shows it; a stranger's is made from his player. */
  units: Map<string, Mate>;
  /** The living seated enemy players and their unit ids, in the same order (their pets are left out). */
  pvp: BgPlayer[];
  foeIds: string[];
  /** The living seated enemy NPC units' ids and what they are (empty in a match with no NPC). */
  npcs: Map<string, BgNpc>;
}

/** The fight at one place (sim/bg/fights.ts): the engine's own fight, advanced with the map. */
export interface BgFight {
  place: string;
  combat: Fight;
  /** Fight time in ms. */
  t: number;
  /** The seated players by their unit's id (the pets resolve to their owner through `Unit.owner`). */
  seats: Map<string, BgPlayer>;
  /** The seated NPCs by their unit's id (empty in a match with no NPC). */
  npcs: Map<string, BgNpc>;
  /** Units made so far, for unique ids. */
  made: number;
  /** The fight's number in its match, in the ids. */
  no: number;
  /** The match time the fight has been advanced to (the hero's fight moves every tick, the others every map step). */
  at: number;
  /** The hero-side units' Mates, by unit id (the hero's and a guild member's own, their pets with them; a stranger's made from his player). */
  mates: Map<string, Mate>;
  /** The hero's fight as the screen reads it; null for any other fight, and while the hero is not seated. */
  scene: BgScene | null;
  /** The fight's records pulled onto the game's ring so far (combat-log.ts `pullRecords`). */
  seq: number;
}

/** A base's state in a match (a battleground with no base has none). */
export interface BgBase {
  /** Who holds it, or null while neutral. */
  holder: PvpSide | null;
  /** The side assaulting it (or retaking it), or null. */
  assault: PvpSide | null;
  /** Ms of the current assault left until it is held. */
  left: number;
  /** Ms a lone side has stood at it, towards the assault. */
  alone: number;
  /** The side that `alone` counts for. */
  aloneBy: PvpSide | null;
}

/** A flag's state in a match (Warsong Gulch; a battleground with no flag has none). `home`: on its stand; `carried` by an enemy player; `dropped` where its carrier fell; `back`: just captured, off its stand until it respawns. */
export interface BgFlag {
  state: 'home' | 'carried' | 'dropped' | 'back';
  /** The carrier's name while `carried`, else null. */
  carrier: string | null;
  /** The place it stands at: its room, or while dropped where it fell (while carried, the last place its carrier stood at). */
  place: string;
  /** Ms left of the drop (`dropped`) or of the respawn (`back`); 0 otherwise. */
  left: number;
  /** The carrier's deaths when he took it: a death since means he fell (the wave may have raised him within the same step). */
  deaths: number;
}

/** A match under way. Its own stream: a match never advances the game's (`Game.rng.zone`…). */
export interface Match {
  def: BattlegroundDef;
  /** The calendar night whose queue started it (sim/bg/night.ts), if any. */
  night?: number;
  rules: BgRules;
  rng: Rng;
  /** Match time in ms, from its start (the preparation included). */
  time: number;
  /** Time not yet spent in a map step. */
  acc: number;
  /** The gates are open. */
  open: boolean;
  places: BgPlace[];
  players: BgPlayer[];
  bases: Record<string, BgBase>;
  /** The creatures standing on the map (empty for a battleground with none: Arathi Basin, Warsong Gulch). */
  npcs: BgNpc[];
  /** Alterac Valley's objectives (the rules' `setup` sets them); null for the other battlegrounds. */
  av: AvState | null;
  /** Ms accumulated towards the next score tick, by side (the rules' own clock). */
  ticks: Record<PvpSide, number>;
  /** Each side's flag (the rules' `setup` sets them); null for a battleground with none. */
  flags: Record<PvpSide, BgFlag> | null;
  /** Resources by side (a battleground's captures count as its score). */
  score: Record<PvpSide, number>;
  /** The side the hero is on. */
  hero: PvpSide;
  winner: PvpSide | 'draw' | null;
  /** A base changed state since the last step: the idle players pick again (the engine clears it). */
  dirty: boolean;
  /** Fights broken off as a draw (`fight.maxMs`). */
  stalemates: number;
  /** The fights under way, one a place. */
  fights: BgFight[];
  /** Fights begun, for the units' ids. */
  fightsMade: number;
  /** The match time the gates opened (the dead's waves count from it). */
  openedAt: number;
  /** The hero's standing order (`bgOrder`): the place, and whether it was an attack (dropped once his side holds it). */
  order: { place: string; attack: boolean } | null;
  /** The times the hero's fights killed each victim (by name): honor's diminishing return, counted by match. */
  kills: Record<string, number>;
  /** The resource bonuses of honor paid to the hero so far (one for each `honor.everyScore` of his side's). */
  bonus: number;
  /** The reputation ticks paid to the hero so far (one for each `rep.arathi.everyScore` of his side's resources, sim/bg/rewards.ts). */
  repTicks: number;
  /** The honor points and kills the hero has been paid in this match. */
  honorPts: number;
  honorKills: number;
  /** A side's score has reached `arathi.nearWin` (`bgNear` emitted once). */
  near: Record<PvpSide, boolean>;
}

/** One battleground's rules, as data and functions: the engine knows none. */
export interface BgRules {
  /** The places of the map for `def` (the engine knows none: see map.ts `withGraveyards`). */
  places(def: BattlegroundDef): BgPlace[];
  /** The place ids walked through from `from` to `to`, ending with `to`; absent: the straight line `[to]`. */
  route?(match: Match, from: string, to: string): string[];
  /** The place an aim id (an objective that moves, such as `flag:horde`) stands for now; null: `aim` is a plain place id. */
  locate?(match: Match, p: BgPlayer, aim: string): string | null;
  /** A place the player must go to, before any pick; null: none. */
  forced?(match: Match, p: BgPlayer): string | null;
  /** Most players `side` seats in the fight `bf` when it faces an NPC; absent: `fight.max`. */
  seats?(match: Match, bf: BgFight, side: PvpSide): number;
  /** Whether living enemy NPCs at `place` stop a walker of `side`; absent: they do. */
  blocks?(match: Match, place: string, side: PvpSide): boolean;
  /** Whether the player walks on foot, with no mount. */
  onFoot?(match: Match, p: BgPlayer): boolean;
  /** Whether the rules put `p` first: seated before the hero and the healers, even past `fight.max`, and gone for first by both sides (`Unit.prey`). */
  first?(match: Match, p: BgPlayer): boolean;
  /** Sets the bases and the score of a new match. */
  setup(match: Match, g: Game): void;
  /** Advances the rules by `dt` ms of the map (the bases, the score). */
  step(g: Game, match: Match, dt: number): void;
  /** The place `p` should go to, by the game's sense of the objective. */
  goodMove(match: Match, p: BgPlayer): string;
  /** The winning side, 'draw' for a match the rules end with no winner, or null while it goes on. */
  winner(match: Match): PvpSide | 'draw' | null;
  /** The ids of the counters of `BgPlayer.feats` (the window names them). */
  readonly feats: readonly string[];
  /** What the score pays the hero (honor, reputation), called each tick. */
  paid(g: Game, match: Match): void;
  /** What a win pays the hero at the match's end (called once by bgEnd, only for a win). */
  won?(g: Game, match: Match): void;
  /** What the end of a match that was neither quit nor forfeited pays the hero, win or loss (called once by bgEnd, before its event). */
  ended?(g: Game, match: Match): void;
  /** Whether an order on `aim` (a place id, or an aim such as `flag:horde`) is allowed, and whether it is an attack; null: refused. */
  canOrder(match: Match, aim: string): { attack: boolean } | null;
  /** Whether the standing order is done (dropped by the engine). */
  orderDone(match: Match, order: { place: string; attack: boolean }): boolean;
  /** The side whose graveyard a place's is (a base's follows its holder). */
  graveyardSide(match: Match, place: BgPlace): PvpSide | null;
}

/** What the window reads: a read-only snapshot of a match (sim/bg/engine.ts `matchView`). */
export interface MatchView {
  bg: string;
  time: number;
  open: boolean;
  hero: PvpSide;
  score: Record<PvpSide, number>;
  winner: PvpSide | 'draw' | null;
  /** The ids of the counters of each player's `feats`. */
  feats: readonly string[];
  places: ReadonlyArray<{ id: string; name: string; kind: 'base' | 'start' | 'flag' | 'mid'; map: [number, number] }>;
  order: { place: string; attack: boolean } | null;
  /** Ms until the gates open (0 once open). */
  prepLeft: number;
  /** Ms until the graveyards' next wave (0 before the gates open). */
  nextWave: number;
  honorPts: number;
  honorKills: number;
  players: ReadonlyArray<{
    name: string; team: PvpSide; slot: number; state: BgState; place: string; to: string | null; target: string | null; me: boolean;
    cls: string; level: number; guild: boolean; kills: number; deaths: number; feats: number[];
    /** Map fractions: his place's, or the point on the line to `to` by the share of the walk done. */
    pos: [number, number];
    /** For a dead player, the id of the place whose graveyard raises him; null otherwise. */
    rise: string | null;
  }>;
  /** Each side's flag and where it is drawn (the room's, the carrier's, the drop's); null when the battleground has none. */
  flags: Record<PvpSide, { state: BgFlag['state']; carrier: string | null; place: string; left: number; pos: [number, number] }> | null;
  bases: ReadonlyArray<{ place: string; holder: PvpSide | null; assault: PvpSide | null; left: number }>;
  /** Alterac Valley's objectives and creatures as the window reads them; null for the other battlegrounds. */
  av: AvView | null;
}

/** Alterac Valley in a `MatchView`: per side what is left of its defence, per place what stands there. */
export interface AvView {
  sides: Record<PvpSide, { towers: number; captain: boolean; marshals: number; general: boolean }>;
  /** Every place of the road holding an objective or a creature, in the road's order. */
  places: ReadonlyArray<{
    place: string;
    objectives: ReadonlyArray<{ id: string; kind: 'tower' | 'graveyard'; name: string; holder: PvpSide | null; assault: PvpSide | null; left: number; destroyed: boolean; guards: { alive: number; total: number } }>;
    /** The captains and generals here (the guards are counted in their tower's objective, the marshals in `sides`). */
    npcs: ReadonlyArray<{ kind: 'captain' | 'general'; name: string; side: PvpSide; alive: boolean; hp: number }>;
    /** The players of each side standing here. */
    here: Record<PvpSide, number>;
    /** A fight against a captain or a general is on here: each side's players seated, and its limit (« 9 / 15 »); null otherwise. */
    seated: Record<PvpSide, { n: number; max: number }> | null;
  }>;
}
