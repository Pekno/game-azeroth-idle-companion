import { PROFESSIONS, QUALITIES, type ProfessionId } from '../content/types.ts';
import { setOutingGoal } from './zone/goal.ts';
import { xpTotal } from './zone/summary.ts';
import type { OutingEnd, OutingGoal } from './zone/types.ts';
import { CONFIG } from './config.ts';
import { eventName } from './calendar.ts';
import type { SimEvent } from './events.ts';
import { orderLabel, type OrderEnd } from './zone/order.ts';
import type { Game } from './game.ts';
import { stopDummy } from './dummy.ts';
import { autopilot, type PilotOptions } from './headless.ts';
import { habitShare } from './habit.ts';
import { nodeById } from './flights.ts';
import { itemScore } from './items.ts';
import { grayLevel } from './levels.ts';
import { isJunk } from './player.ts';
import { nightOn } from './bg/night.ts';
import { raidBlockKind } from './raid.ts';
import { raidNightEvent, raidNightSoon } from './raid-night.ts';
import { firstDungeonLevel } from './queue.ts';
import { recipeById } from './crafting.ts';
import { profName } from './professions.ts';
import { factionById, reputationRank } from './reputation.ts';
import { fnv1a } from './rng.ts';
import { statOf } from './stats.ts';
import type { Seg } from './text.ts';
import type { DungeonHabit, Item, MissedNight, NightResult, Quality } from './types.ts';

/*
 * The offline catch-up (the roadmap's step 4, Poke'Catch's): the time the player was away, measured by the UI (the save's
 * `savedAt`, or the moment the tab was hidden: the sim never reads the clock), is played at once as the zone would have
 * played it, up to CONFIG.offline.capMs, then summed up in an OfflineReport for the summary on return. The same sim and
 * the same rules as live play, piloted by the player's own settings: outings, quests, meals, the nights at the Town with
 * the innkeeper and the Forge as they are set, deaths and ghost runs, the hearthstone, auto-travel when it is on, the
 * rares and their respawns. A planned raid night is played (raid-night.ts); a hero in a run when they left is not caught up (the run waits). Random dungeons
 * take a share of the time (the player's own habit, CONFIG.offline.dungeons.share with no history, R4): the pilot queues on the ticks where the runs' time is under the
 * share of the time played, with the player's own roll policy, recruitment and wishlist; the runs are real, at Classic's full
 * XP and loot. A run is not in the save, so one still going at the end plays on (up to `overrunMs`, then the group gives up).
 * The guild's members live meanwhile as they do live (guild.ts guildStep: their sessions, their own climb and dungeons),
 * and the absence's share comes on top at the end (guild.ts offlineMembers). Every command the pilot sends is journaled, so the
 * game's seed, its save and its journal still replay it.
 *
 * It plays in slices (beginCatchUp, playCatchUp, endCatchUp), so the UI can spread it over frames with a progress bar;
 * catchUp plays it all at once (tests, the balance script).
 */

const O = CONFIG.offline;

/** Game ms played between two drains of the events (the game keeps 2000 at most: a minute of the zone is a few dozen). */
const SLICE_MS = 60_000;

/** The highlights a report keeps: the chat's marked lines (events.ts ChatMark), the last level reached first, a faction's last rank once. */
const MAX_HIGHLIGHTS = 6;

/**
 * The pilot of an absence: the player's own settings play (the roll policy, auto-travel, the invitations their policy
 * accepts by itself, the inn's window running out its timer); nobody answers the rest (an invitation waiting for an
 * answer is declined, a partner leaving is let go), and nothing is bought: those are the player's calls.
 */
export const OFFLINE_PILOT: Readonly<PilotOptions> = { shop: 'wait', acceptInvites: false, recruit: false, kickNinjas: false, away: true, talents: false };

/** The catch-up's seed for a session's (main.ts): its own streams, so the live session after it doesn't redraw them. */
export const offlineSeed = (sessionSeed: number): number => fnv1a(`offline:${sessionSeed}`) >>> 1;

/** What an absence gave, before and after the player (and the events of the catch-up), for the summary on return. */
export interface OfflineReport {
  /** The absence measured by the UI, the game time played (at most CONFIG.offline.capMs), and whether the cap cut it. */
  absent: number;
  played: number;
  capped: boolean;
  /** The hero's level before and after, and the XP points gained (the genre's). */
  level: { from: number; to: number };
  xp: number;
  /** Copper: earned (coins, quests, chests, the innkeeper's buy-back), spent on food and drink and at the Forge, and the difference. */
  gold: { earned: number; supplies: number; repairs: number; net: number };
  quests: number;
  /** Outings ended at the Town's inn (a night each). */
  outings: number;
  /** The outings by why they ended (`outingEnd` events), the routes that fell back to a grind (the log had nothing to work: `dry`; the route was dropped: `stuck`), and the quests handed in on them. */
  ends: Record<OutingEnd, number>;
  fell: { dry: number; stuck: number };
  handedIn: number;
  /** The map order (issue #500): the label of the one pending when the absence began, and how it ended (null: still pending). */
  order: { given: string | null; ended: OrderEnd | null };
  deaths: number;
  /** The zone fights broken off (`retreat` events, #573). */
  retreats: number;
  /** The road's PvP steps (CONFIG.pvp): the fights played, the deaths in them (counted in `deaths` too) and the honorable kills. */
  pvp: { fights: number; deaths: number; hks: number; honor: number };
  /** The gold lines the week's settle said on return (honor.ts settleWeek: the standing, a rank gained or lost), empty when no week turned or no `weekId` was given. */
  settled: string[];
  /** The items the hero got and kept, by quality: worn at the end, or in the bag and not for the innkeeper. */
  items: Record<Quality, number>;
  /** The best of them (quality, then score). */
  best: Item | null;
  /** The rares killed, by monster id. */
  rares: Array<{ id: string; name: string; kills: number }>;
  /** The zones' factions the hero gained with: the points gained, the standing reached, and whether it is a new rank. */
  reputation: Array<{ id: string; name: string; gained: number; points: number; rank: string; up: boolean }>;
  /** The members who gained levels (the companion on the road with the hero, the others on their own). */
  members: Array<{ name: string; from: number; to: number }>;
  /** The courtships a rival guild's offer resolved during the absence (at most CONFIG.rivals.poach.awayMax start). */
  poached: Array<{ name: string; guild: string; outcome: 'left' | 'stayed' | 'kept' }>;
  memberLevels: number;
  /** The hero's tamed pet's level before and after, when it rose (the `petLevel` events). */
  pet?: { from: number; to: number };
  /**
   * The gathering professions the hero used or rose in (« Minage 37 → 52 »), each with what it gathered (`gathers`: the
   * nodes mined or picked, the corpses skinned); then the resource nodes the hero gathered and the corpses they skinned, in all.
   */
  professions: Array<{ id: ProfessionId; name: string; from: number; to: number; gathers: number }>;
  nodes: number;
  skins: number;
  /** The zone the absence started in and the one it ended in (auto-travel). */
  zone: { from: string; to: string };
  /**
   * The travel of the absence (issue #339), counted from the sim's own events when they happen: the zone changes (`n`, each a `travel` event, with a route or not), the flights and boat or zeppelin crossings in their routes,
   * their planned game ms, the copper of the fares paid (as the flyers took off), the changes made on foot for want of gold (`broke`), the fights met on a trip's way (`fights`), the deaths in them (`fightDeaths`), the trips given up at the death cap (`gaveUp`: `tripFight` events) and the flight masters learned (their names).
   */
  travel: { n: number; ms: number; flights: number; boats: number; fare: number; broke: number; fights: number; fightDeaths: number; gaveUp: number; learned: string[] };
  /**
   * The game ms the hero spent in a zone grey to them (its top at their gray level or under: almost no XP, zone.ts zoneMobs' farming ground),
   * and the last such zone's id ('' when none): the summary says it, with the auto-travel setting that would have moved them on (#97).
   */
  grey: { ms: number; zone: string };
  /** The hero was in the queue: it was left. */
  leftQueue: boolean;
  /** The random dungeons played meanwhile (R4): the runs that ended, how, the group's wipes, the hero's rolls that ran out unanswered, and the dungeons by name. */
  dungeons: { runs: number; done: number; gaveUp: number; kicked: number; wipes: number; rollsLapsed: number; names: Array<{ name: string; n: number }> };
  /** The guild crafters' orders whose state changed during the absence: made (`ready`), delivered (`done`) or returned (`back`). */
  orders: Array<{ member: string; recipe: string; state: 'ready' | 'done' | 'back' }>;
  /** A few of the chat's gold lines (level reached, new ranks, collections, zones completed, wishes got). */
  highlights: Seg[][];
  /** The calendar nights missed in the whole absence (a weekly series once, with its count), the raid's name resolved. */
  missed: Array<MissedNight & { name: string }>;
  /** The calendar nights played in the absence (a match of each ended), in date order, with a copy of their result. */
  nights: Array<{ id: number; kind: 'raid' | 'bg'; bg: string; name: string; at: number; tz: number; result: NightResult }>;
}

/** The player as the report compares it. */
interface Snapshot {
  level: number;
  xp: number;
  gold: number;
  spent: number;
  repaired: number;
  quests: number;
  pvp: { fights: number; deaths: number; hks: number; honor: number };
  rares: Record<string, number>;
  reputations: Record<string, number>;
  levels: Map<string, number>;
  skills: Partial<Record<ProfessionId, number>>;
  zone: string;
  orders: Map<number, string>;
}

/** A catch-up under way: its game, how much it plays, and what it has counted so far. */
export interface CatchUpRun {
  readonly game: Game;
  /** The player's outing goal: the absence plays « Quêtes » with the default stops and puts it back at the end (#481). */
  readonly goal: OutingGoal;
  readonly absent: number;
  /** The cap it was given, and the game ms to play (the absence, capped, in whole ticks). */
  readonly cap: number;
  readonly total: number;
  /** The wall-clock ms the absence began (the save's `savedAt`, the hide time), 0 unknown: the achievements earned meanwhile are dated from it. */
  readonly since: number;
  played: number;
  /** The share of the absence the runs may take (the player's own habit, habit.ts; CONFIG.offline.dungeons.share with no history; 0: zone only). */
  readonly share: number;
  /** The player's habit as the absence found it: the catch-up is not online play, endCatchUp puts it back. */
  readonly habit: DungeonHabit;
  /** The game ms the hero spent in a run, and the ms played past the end to finish a run (the overrun). */
  dungeonMs: number;
  /** The game ms a battleground night was on (the dungeons' share is read against the time outside it), and the ids of the nights a match of which ended. */
  nightMs: number;
  readonly nightIds: Set<number>;
  over: number;
  /**
   * The phase: the capped `road`, then the `nights` (the battleground nights past the cap, played alone, one after the other).
   * `nightNow` names the night under way for the progress bar (`i` of `n`, from 1), null outside it.
   */
  phase: 'road' | 'nights';
  nightNow: { name: string; i: number; n: number; kind: 'raid' | 'bg' } | null;
  /** The nights past the cap still to play (their id and the real-time span to play), the one under way, how many were planned, and the last clock told. */
  readonly nightPlan: Array<{ id: number; kind: 'raid' | 'bg'; start: number; end: number }>;
  nightCur: { id: number; kind: 'raid' | 'bg'; t: number; end: number; over: number; after: boolean } | null;
  nightN: number;
  nightI: number;
  nightT: number;
  /** The hero plays a night past the cap alone: no dungeon queue whatever the share. */
  alone: boolean;
  /** The game ms spent in a zone grey to the hero, and the last one (OfflineReport.grey). */
  readonly grey: { ms: number; zone: string };
  /** The travel counted so far (OfflineReport.travel), the masters by id. */
  readonly travel: { n: number; ms: number; flights: number; boats: number; fare: number; broke: number; fights: number; fightDeaths: number; gaveUp: number; learned: string[] };
  /** The level the first dungeon unlocks at (queue.ts firstDungeonLevel): under it the pilot never queues, so no red line in the chat. */
  readonly firstDungeon: number;
  readonly leftQueue: boolean;
  readonly poached: OfflineReport['poached'];
  readonly before: Snapshot;
  /** The lines the week's settle said before the catch-up (OfflineReport.settled). */
  readonly settled: string[];
  readonly got: Item[];
  deaths: number;
  retreats: number;
  outings: number;
  ends: Record<OutingEnd, number>;
  fell: { dry: number; stuck: number };
  handedIn: number;
  order: OfflineReport['order'];
  /** The hero's own gatherings (the `gather` events): nodes, and corpses skinned. */
  nodes: number;
  skins: number;
  /** The same, by profession (a node is one, a skinning counts its corpses). */
  readonly gathers: Partial<Record<ProfessionId, number>>;
  /** The runs counted so far (the `summary` events) and the hero's rolls that lapsed. */
  readonly dungeons: OfflineReport['dungeons'];
  /** The marked chat lines by what they are about (a later one replaces an earlier one there: the last level, a faction's last rank). */
  readonly highlights: Map<string, Seg[]>;
  /** The tamed pet's level at the start (0: none) and the last one a `petLevel` event said. */
  petFrom: number;
  petTo: number;
}

export { xpTotal };

function snapshot(g: Game): Snapshot {
  const p = g.player;
  return {
    level: p.level,
    xp: p.xp,
    gold: p.gold,
    spent: g.zone.spent,
    repaired: g.zone.repaired,
    quests: g.zone.quests,
    pvp: { fights: statOf(g, 'pvpFights'), deaths: statOf(g, 'pvpDeaths'), hks: statOf(g, 'honorKills'), honor: p.honor.points },
    rares: { ...p.rares },
    reputations: { ...p.reputations },
    levels: new Map(g.members.map((m) => [m.name, m.level])),
    skills: Object.fromEntries(Object.entries(p.professions).map(([id, v]) => [id, v.skill])),
    zone: p.zone,
    orders: new Map(p.craftOrders.map((o) => [o.seq, o.state])),
  };
}

/**
 * Why an absence is not caught up: under CONFIG.offline.minMs (a plain resume), or the hero in a dungeon or a raid (the
 * run waits for the player). Null when it is.
 */
export function catchUpBlock(g: Game, absentMs: number, minMs: number = O.minMs): 'short' | 'dungeon' | null {
  if (!(absentMs >= minMs)) return 'short';
  if (g.mode !== 'zone' || g.run) return 'dungeon';
  return null;
}

/**
 * Starts the catch-up of `absentMs` of absence (capped at `capMs`): null when catchUpBlock says no. A queue is left (the
 * chat says it); the events not drained yet are dropped (the UI flushes them first).
 */
export function beginCatchUp(g: Game, absentMs: number, opts: CatchUpOptions = {}): CatchUpRun | null {
  if (catchUpBlock(g, absentMs, opts.minMs)) return null;
  // An absence never plays the training dummy: its fight ends here, its meters are kept (dummy.ts).
  stopDummy(g);
  const cap = opts.capMs ?? O.capMs;
  const total = Math.floor(Math.min(absentMs, cap) / CONFIG.tickMs) * CONFIG.tickMs;
  g.away = true;
  g.takeEvents();
  // The week turned while away settles first, before the snapshot: the absence's honor counts whole in the week of the return, never split.
  const settled = opts.weekId ? (g.dispatch({ type: 'week', weekId: opts.weekId }) as string[]) : [];
  g.missed = [];
  const leftQueue = !!g.queue;
  if (leftQueue) g.dispatch({ type: 'leaveQueue' });
  // A rival guild courts at most `awayMax` members in an absence.
  g.dispatch({ type: 'poachCap', left: CONFIG.rivals.poach.awayMax });
  const goal = g.player.outingGoal;
  if (goal.kind !== 'quests') setOutingGoal(g, { kind: 'quests' });
  // The level's highlight first, whenever it comes.
  const highlights = new Map<string, Seg[]>([['level', []]]);
  return { game: g, goal, absent: absentMs, cap, total, since: opts.since ?? 0, played: 0, share: opts.dungeonShare ?? (g.settings.awayDungeons ? habitShare(g.player) : 0), habit: { ...g.player.awayHabit }, dungeonMs: 0, nightMs: 0, nightIds: new Set(), over: 0, phase: 'road', nightNow: null, nightPlan: [], nightCur: null, nightN: 0, nightI: 0, nightT: 0, alone: false, grey: { ms: 0, zone: '' }, travel: { n: 0, ms: 0, flights: 0, boats: 0, fare: 0, broke: 0, fights: 0, fightDeaths: 0, gaveUp: 0, learned: [] }, firstDungeon: firstDungeonLevel(g), leftQueue, poached: [], before: snapshot(g), settled, got: [], deaths: 0, retreats: 0, outings: 0, ends: { goal: 0, full: 0, out: 0, worn: 0, hearth: 0, stuck: 0, dry: 0 }, fell: { dry: 0, stuck: 0 }, handedIn: 0, order: { given: g.player.mapOrder ? orderLabel(g, g.player.mapOrder) : null, ended: null }, nodes: 0, skins: 0, petFrom: g.player.hunterPet?.level ?? 0, petTo: 0, gathers: {}, dungeons: { runs: 0, done: 0, gaveUp: 0, kicked: 0, wipes: 0, rollsLapsed: 0, names: [] }, highlights };
}

function count(run: CatchUpRun, e: SimEvent): void {
  switch (e.type) {
    case 'death':
      run.deaths++;
      break;
    case 'retreat':
      run.retreats++;
      break;
    case 'travel': {
      const T = run.travel;
      T.n++;
      if (e.route) {
        T.ms += e.route.ms;
        T.flights += e.route.flights;
        T.boats += e.route.boats;
        if (e.route.walkedFor) T.broke++;
      }
      break;
    }
    case 'tripFight':
      run.travel.fights++;
      if (e.died) run.travel.fightDeaths++;
      if (e.gaveUp) run.travel.gaveUp++;
      break;
    case 'fare':
      run.travel.fare += e.copper;
      break;
    case 'taxiLearned':
      if (!run.travel.learned.includes(e.id)) run.travel.learned.push(e.id);
      break;
    case 'petLevel':
      run.petTo = e.level;
      break;
    case 'item':
    case 'bagWorn':
      run.got.push(e.item);
      break;
    case 'inn':
      if (e.leg === 'stay') run.outings++;
      break;
    case 'order':
      if (e.state !== 'given') run.order.ended = e.state;
      break;
    case 'outingEnd':
      run.ends[e.why]++;
      if (e.fell) run.fell[e.fell]++;
      run.handedIn += e.met.handedIn;
      break;
    case 'gather':
      if (e.who === 'me') {
        if (e.prof === 'skinning') run.skins += e.uses;
        else run.nodes++;
        run.gathers[e.prof] = (run.gathers[e.prof] ?? 0) + (e.prof === 'skinning' ? e.uses : 1);
      }
      break;
    case 'summary': {
      if (e.raid) break;
      const d = run.dungeons;
      d.runs++;
      if (e.kind === 'done') d.done++;
      else if (e.kind === 'gaveUp') d.gaveUp++;
      else d.kicked++;
      d.wipes += e.wipes;
      const row = d.names.find((x) => x.name === e.dungeon);
      if (row) row.n++;
      else d.names.push({ name: e.dungeon, n: 1 });
      break;
    }
    case 'bgEnd':
      if (e.night !== undefined) run.nightIds.add(e.night);
      break;
    case 'poach':
      run.poached.push({ name: e.name, guild: e.guild, outcome: e.outcome });
      break;
    case 'rollLapsed':
      run.dungeons.rollsLapsed++;
      break;
    case 'chat':
      if (e.mark) run.highlights.set(e.mark === 'level' ? 'level' : e.of ? `${e.mark}:${e.of}` : `${e.mark}#${run.highlights.size}`, e.segs);
      break;
  }
}

/**
 * Plays `ms` of game time tick by tick (what `simulate` does), the pilot queueing for a random dungeon on the ticks where it
 * is time for one: the share is on, the runs' time is under the share of the time played (`offset` ms into the slice
 * included), and at least CONFIG.offline.dungeons.minLeftMs of the absence is left. With `queueing` off (the overrun) it
 * never does. Counts the ticks spent in a run. In the overrun it stops the tick the hero is back in the zone with no queue.
 */
function playSlice(run: CatchUpRun, ms: number, queueing: boolean, stop: (g: Game) => boolean = queueing ? () => false : settled): void {
  const g = run.game;
  const ticks = Math.round(ms / CONFIG.tickMs);
  const D = O.dungeons;
  const open = queueing && run.share > 0 && !run.alone;
  const queuePilot: PilotOptions = open ? { ...OFFLINE_PILOT, queue: { roles: [g.hero.role], random: true, dungeons: [] } } : OFFLINE_PILOT;
  for (let i = 0; i < ticks; i++) {
    if (stop(g)) return;
    const now = run.played + i * CONFIG.tickMs;
    // A battleground night (or its match) is the hero's own time: no dungeon queue, and its time counts neither way in the share.
    const soon = raidNightSoon(g);
    const raidSoon = !!soon && [null, 'roster', 'busy'].includes(raidBlockKind(g, g.content.raids.find((r) => r.id === soon.raidId), soon.weekId));
    const night = nightOn(g) || g.mode === 'bg' || raidSoon || !!g.run?.raid;
    if (night && g.queue) g.dispatch({ type: 'leaveQueue' });
    // A raid night's hour: start it (a blocked night journals a command only when its reason changes).
    const ev = raidNightEvent(g);
    if (ev && g.mode === 'zone' && !g.run && !g.match) {
      const kind = raidBlockKind(g, g.content.raids.find((r) => r.id === ev.raidId), ev.weekId);
      if (kind === null || kind !== ev.result?.block) {
        g.dispatch({ type: 'raidNight' });
        if ((g.run as Game['run'])?.raid) run.nightIds.add(ev.id);
      }
    }
    autopilot(g, !night && open && g.player.level >= run.firstDungeon && run.dungeonMs < run.share * (now - run.nightMs) && run.total - now >= D.minLeftMs ? queuePilot : OFFLINE_PILOT);
    g.step(CONFIG.tickMs);
    if (night) run.nightMs += CONFIG.tickMs;
    if (g.mode === 'dungeon' && !g.run?.raid) run.dungeonMs += CONFIG.tickMs;
    else if (greyZone(g)) {
      run.grey.ms += CONFIG.tickMs;
      run.grey.zone = g.player.zone;
    }
  }
}

/** The hero's zone is grey to them: its top at their gray level or under (levels.ts grayLevel; zone.ts zoneMobs farms it). */
export const greyZone = (g: Game): boolean => g.mode === 'zone' && g.zoneDef().maxLevel <= grayLevel(g.player.level);

/** The hero is back in the zone with nothing under way in the finder: the catch-up can end. */
const settled = (g: Game): boolean => g.mode === 'zone' && !g.run && !g.queue;

/**
 * The end of the absence reached: a run still going plays on, a slice per call, `played` staying at the total. A queue not
 * yet on its way is left; past CONFIG.offline.dungeons.overrunMs the group gives up (a journaled command), so the loop ends.
 */
function playOverrun(run: CatchUpRun): void {
  const g = run.game;
  if (g.queue && g.mode === 'zone' && (g.queue.phase !== 'go' || run.over >= O.dungeons.overrunMs)) g.dispatch({ type: 'leaveQueue' });
  if (g.run?.raid && run.over >= O.dungeons.overrunMs) g.dispatch({ type: 'raidLeaveAway' });
  else if (g.run && run.over >= O.dungeons.overrunMs) g.dispatch({ type: 'giveUpRun' });
  if (g.match && g.mode === 'bg' && run.over >= O.dungeons.overrunMs) g.dispatch({ type: 'bgForfeit' });
  if (settled(g)) return;
  if (run.since > 0) g.dispatch({ type: 'clock', now: run.since + run.played });
  playSlice(run, SLICE_MS, false);
  for (const e of g.takeEvents()) count(run, e);
  run.over += SLICE_MS;
}

/**
 * Plays up to `ms` more of the catch-up, a slice at a time, counting the events. True once it has played it all and no run
 * is left going (a run crossing the end plays on, one slice per call, up to the overrun).
 */
export function playCatchUp(run: CatchUpRun, ms: number = Infinity): boolean {
  const g = run.game;
  let left = Math.min(ms, run.total - run.played);
  while (left > 0) {
    const slice = Math.min(SLICE_MS, left);
    // The clock of the slice about to be played (sim never reads the wall clock), when the absence's start is known.
    if (run.since > 0) g.dispatch({ type: 'clock', now: run.since + run.played });
    playSlice(run, slice, true);
    for (const e of g.takeEvents()) count(run, e);
    run.played += slice;
    left -= slice;
  }
  if (run.played < run.total) return false;
  while (!settled(g)) {
    playOverrun(run);
    if (ms !== Infinity) break;
  }
  if (!settled(g)) return false;
  if (run.phase === 'road') startNights(run);
  if (run.phase === 'road') return true;
  while (!playNight(run)) if (ms !== Infinity) return false;
  return true;
}

/**
 * The capped road is settled: the battleground nights past the cap are planned (the `bg` events not missed nor stopped whose window
 * ends after the cap and starts before the absence's end, in date order, the first CONFIG.calendar.awayNights), each to be played
 * from the later of its hour and the cap to the earlier of its end and the absence's. Needs the absence's start (`since`).
 */
function startNights(run: CatchUpRun): void {
  if (run.since <= 0) return;
  const g = run.game;
  const C = CONFIG.calendar;
  const from = run.since + run.total;
  const to = run.since + run.absent;
  const plan = g.player.calendar.events
    .filter((e) => (e.kind === 'bg' || (e.kind === 'raid' && !e.done && g.content.raids.some((r) => r.id === e.raidId))) && !e.missed && !e.result?.stopped && e.at + C.windowMs > from && e.at < to)
    .sort((a, b) => a.at - b.at || a.id - b.id)
    .map((e) => ({ id: e.id, kind: e.kind === 'raid' ? 'raid' as const : 'bg' as const, start: Math.max(e.at, from), end: Math.min(e.at + C.windowMs, to) }))
    .filter((n) => n.start < n.end)
    .slice(0, C.awayNights);
  if (!plan.length) return;
  run.phase = 'nights';
  run.nightPlan.push(...plan);
  run.nightN = plan.length;
  run.nightT = from;
}

/**
 * One step of the nights phase: a slice of the night under way (the clock told a slice at a time, the pilot's own, no dungeon), or
 * the match under way at its end played on (forfeited past the overrun), or the next night opened. True once every night is played.
 */
function playNight(run: CatchUpRun): boolean {
  const g = run.game;
  let cur = run.nightCur;
  if (!cur) {
    const next = run.nightPlan.shift();
    if (!next) {
      run.nightNow = null;
      run.alone = false;
      return true;
    }
    const ev = g.player.calendar.events.find((e) => e.id === next.id);
    if (!ev || ev.missed || ev.result?.stopped) return false;
    cur = run.nightCur = { id: next.id, kind: next.kind, t: Math.max(next.start, run.nightT), end: next.end, over: 0, after: false };
    run.nightNow = { name: eventName(g, ev), i: ++run.nightI, n: run.nightN, kind: next.kind };
    run.alone = true;
  }
  if (cur.kind === 'raid') return playRaidNight(run, cur);
  if (!cur.after) {
    if (cur.t < cur.end) {
      const slice = Math.min(SLICE_MS, cur.end - cur.t);
      g.dispatch({ type: 'clock', now: cur.t });
      run.nightT = cur.t;
      playSlice(run, slice, true);
      for (const e of g.takeEvents()) count(run, e);
      cur.t += slice;
      return false;
    }
    // The end of the span: the window's own end drops a queue still waiting; a match under way plays on.
    cur.after = true;
    g.dispatch({ type: 'clock', now: cur.end });
    run.nightT = cur.end;
  }
  if (g.match && g.mode === 'bg') {
    if (cur.over >= O.dungeons.overrunMs) g.dispatch({ type: 'bgForfeit' });
    playSlice(run, SLICE_MS, true, (x) => x.mode !== 'bg');
    for (const e of g.takeEvents()) count(run, e);
    cur.over += SLICE_MS;
    return false;
  }
  run.nightCur = null;
  return false;
}

/**
 * One step of a raid night: slices of its window until the raid is done and the hero back on the road; a raid under way at the window's
 * end plays on to the absence's end (the clock told a slice at a time), then past the overrun the hero leaves it (`raidLeaveAway`).
 * A night never started by its window's end is left (the return's clock marks it missed).
 */
function playRaidNight(run: CatchUpRun, cur: NonNullable<CatchUpRun['nightCur']>): boolean {
  const g = run.game;
  const ev = g.player.calendar.events.find((e) => e.id === cur.id);
  const abs = run.since + run.absent;
  if ((ev?.done && settled(g)) || !ev) {
    run.nightCur = null;
    return false;
  }
  if (!g.run?.raid && cur.t >= cur.end) {
    if (ev.done || cur.t >= abs) {
      if (settled(g)) {
        run.nightCur = null;
        return false;
      }
    } else {
      run.nightCur = null;
      return false;
    }
  }
  if (cur.t < abs && (cur.t < cur.end || g.run?.raid)) {
    const slice = Math.min(SLICE_MS, (g.run?.raid ? abs : cur.end) - cur.t);
    g.dispatch({ type: 'clock', now: cur.t });
    run.nightT = cur.t;
    playSlice(run, slice, true, () => false);
    for (const e of g.takeEvents()) count(run, e);
    cur.t += slice;
    return false;
  }
  // The absence's end reached with the raid still under way: it plays on a slice at a time, then the hero leaves it.
  cur.after = true;
  if (g.run?.raid) {
    if (cur.over >= O.dungeons.overrunMs) g.dispatch({ type: 'raidLeaveAway' });
    else {
      playSlice(run, SLICE_MS, false, () => false);
      for (const e of g.takeEvents()) count(run, e);
      cur.over += SLICE_MS;
    }
    return false;
  }
  if (!settled(g)) {
    playSlice(run, SLICE_MS, false, settled);
    for (const e of g.takeEvents()) count(run, e);
    return false;
  }
  run.nightCur = null;
  return false;
}

/** Ends the catch-up: the guild's members progress for the time played (a journaled command), and the report. */
export function endCatchUp(run: CatchUpRun): OfflineReport {
  const g = run.game;
  const p = g.player;
  const b = run.before;
  g.dispatch({ type: 'poachCap', left: null });
  if (run.goal.kind !== 'quests') setOutingGoal(g, run.goal);
  g.dispatch({ type: 'guildAway', hours: run.played / 3_600_000 });
  // The nights played, copied before the return's clock rolls the calendar over.
  const nights: OfflineReport['nights'] = p.calendar.events
    .filter((e) => run.nightIds.has(e.id) && e.result)
    .sort((a, b) => a.at - b.at)
    .map((e) => ({ id: e.id, kind: e.kind, bg: e.bg ?? '', name: eventName(g, e), at: e.at, tz: e.tz, result: JSON.parse(JSON.stringify(e.result)) as NightResult }));
  // The real moment of the return: every calendar night of the whole absence is rolled over, the cap or not (a raid night's raid was started by `raidNight` while its hour was played, never here).
  if (run.since > 0) g.dispatch({ type: 'clock', now: run.since + run.absent });
  // A weekly series rolled over in two clocks (a slice's, then the return's) is one entry: its counts add up, from its first night.
  const missed: OfflineReport['missed'] = [];
  for (const m of g.missed) {
    const same = m.repeat ? missed.find((x) => x.repeat && x.kind === m.kind && x.raidId === m.raidId && x.bg === m.bg && x.tz === m.tz && (m.at - x.at) % (7 * 86_400_000) === 0) : undefined;
    if (same) { same.n += m.n; same.at = Math.min(same.at, m.at); } else missed.push({ ...m, name: eventName(g, m) });
  }
  g.missed = [];
  g.away = false;
  p.awayHabit = { ...run.habit };
  g.takeEvents();
  // What the hero got and still has: worn (a bag too), or in the bag and not for the innkeeper. The bag holds copies (player.ts
  // bagPut) and worn items wear: each item got is matched with one owned that reads the same but for those.
  const worn = new Set([...Object.values(p.equipment), ...p.bags]);
  const owned = new Map<string, Item[]>();
  for (const it of [...worn, ...p.bag]) if (it) owned.set(sameness(it), [...(owned.get(sameness(it)) ?? []), it]);
  const kept = run.got.filter((it) => {
    const list = owned.get(sameness(it)) ?? [];
    const k = list.findIndex((o) => worn.has(o) || !isJunk(g, o));
    if (k < 0) return false;
    list.splice(k, 1);
    return true;
  });
  const items = Object.fromEntries(QUALITIES.map((q) => [q, 0])) as Record<Quality, number>;
  for (const it of kept) items[it.quality]++;
  const rank = (q: Quality) => QUALITIES.indexOf(q);
  const best = kept.reduce<Item | null>((a, it) => (!a || rank(it.quality) > rank(a.quality) || (it.quality === a.quality && itemScore(it) > itemScore(a)) ? it : a), null);
  const mobName = (id: string) => g.content.zones.flatMap((z) => z.mobs).find((m) => m.id === id)?.name ?? id;
  const rares = Object.entries(p.rares)
    .map(([id, n]) => ({ id, name: mobName(id), kills: n - (b.rares[id] ?? 0) }))
    .filter((r) => r.kills > 0);
  const reputation = Object.entries(p.reputations).flatMap(([id, points]) => {
    const was = b.reputations[id] ?? 0;
    if (points <= was) return [];
    const now = reputationRank(points);
    return [{ id, name: factionById(g, id)?.name ?? id, gained: points - was, points, rank: now.name, up: now.id !== reputationRank(was).id }];
  });
  const members = g.members.flatMap((m) => {
    const from = b.levels.get(m.name);
    return from !== undefined && m.level > from ? [{ name: m.name, from, to: m.level }] : [];
  });
  // A profession learned during the absence has no before: it is not counted, and one forgotten has no after.
  const professions = PROFESSIONS.flatMap((id) => {
    const from = b.skills[id];
    const to = p.professions[id]?.skill;
    const gathers = run.gathers[id] ?? 0;
    return from !== undefined && to !== undefined && (to > from || gathers > 0) ? [{ id, name: profName(g.content, id), from, to, gathers }] : [];
  });
  // The orders whose state changed (a delivered one may have left the list since: it is `done`, a returned one `back`).
  const orders = p.craftOrders.flatMap((o) => {
    const was = b.orders.get(o.seq);
    return o.state !== 'cast' && was !== o.state ? [{ member: o.member, recipe: recipeById(g.content, o.recipe)?.name ?? o.recipe, state: o.state }] : [];
  });
  const supplies = g.zone.spent - b.spent;
  const repairs = g.zone.repaired - b.repaired;
  const net = p.gold - b.gold;
  const highlights = [...run.highlights.values()].filter((s) => s.length).slice(0, MAX_HIGHLIGHTS);
  return {
    absent: run.absent,
    played: run.played,
    capped: run.absent > run.cap,
    level: { from: b.level, to: p.level },
    xp: Math.round(xpTotal(p.level, p.xp) - xpTotal(b.level, b.xp)),
    gold: { earned: net + supplies + repairs, supplies, repairs, net },
    quests: g.zone.quests - b.quests,
    outings: run.outings,
    ends: { ...run.ends },
    fell: { ...run.fell },
    handedIn: run.handedIn,
    order: { ...run.order },
    deaths: run.deaths,
    retreats: run.retreats,
    pvp: { fights: statOf(g, 'pvpFights') - b.pvp.fights, deaths: statOf(g, 'pvpDeaths') - b.pvp.deaths, hks: statOf(g, 'honorKills') - b.pvp.hks, honor: p.honor.points - b.pvp.honor },
    settled: [...run.settled],
    items,
    best,
    rares,
    reputation,
    members,
    memberLevels: members.reduce((s, m) => s + m.to - m.from, 0),
    professions,
    nodes: run.nodes,
    skins: run.skins,
    ...(run.petTo > run.petFrom && run.petFrom ? { pet: { from: run.petFrom, to: run.petTo } } : {}),
    zone: { from: b.zone, to: p.zone },
    travel: { ...run.travel, learned: run.travel.learned.map((id) => nodeById(g.content, id)?.name ?? id) },
    grey: { ...run.grey },
    poached: run.poached,
    leftQueue: run.leftQueue,
    dungeons: { ...run.dungeons, names: run.dungeons.names.map((x) => ({ ...x })) },
    orders,
    highlights,
    missed,
    nights,
  };
}

/** An item as it reads but for its stack count, its durability and its cell in the bag (a bag copy, a worn piece, are the same item). */
const sameness = (it: Item): string => JSON.stringify({ ...it, count: undefined, dur: undefined, cell: undefined });

/** Overrides for tests and tools: the cap and the minimum (CONFIG.offline's by default). */
export interface CatchUpOptions {
  capMs?: number;
  minMs?: number;
  /** The wall-clock ms the absence began: the achievements earned meanwhile are dated from it (a `clock` command per slice). */
  since?: number;
  /** The share of the absence played in random dungeons (default: the player's habit, habit.ts, when the hero's « Donjons en mon absence » is on, else 0). */
  dungeonShare?: number;
  /** The game's week now (the raid lockout's, ui/raid.ts thisWeek): a `week` command settles the honor week that ended before the absence is played. */
  weekId?: string;
}

/** The whole catch-up at once: null when catchUpBlock says no (too short, or in a dungeon). */
export function catchUp(g: Game, ms: number, opts: CatchUpOptions = {}): OfflineReport | null {
  const run = beginCatchUp(g, ms, opts);
  if (!run) return null;
  playCatchUp(run);
  return endCatchUp(run);
}
