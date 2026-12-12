import { zoneById, type Content } from '../../content/index.ts';
import type { Place, QuestDef, QuestGoal, Spot } from '../../content/types.ts';
import { questEntry, questZone } from '../quests.ts';
import type { Game } from '../game.ts';
import { lineMet } from './quests.ts';
import type { ZoneTask } from './types.ts';

/*
 * The real places of a quest's steps (issue #339, step 1: data only, no behaviour). A quest of the dump is listed under one zone (`questZone`: the zone whose list holds it), but its
 * steps stand where the dump says: the giver, each goal and the ender each have their own places, in the listed zone, in another zone, or outside every zone (a capital's street,
 * a city of the other continent: `Place.map`). The importer's `QuestDef.at` and each goal's `at` say it; this file reads them and does nothing else. Nothing is guessed: a step the
 * content gives no spot for is `unplaced` and says so; a step that has no place by nature (an item the quest gave, a standing) is `free`.
 * The loop's readers (`placeSpots`, `remotePlace` in walk.ts, `questTargets` in mobs.ts) read the same content for the hero's zone only; the planner of the next steps reads these.
 */

/** Where one thing stands in one zone, or on a continent outside every zone. */
export interface PlaceAt {
  /** The world's zone (`zone:<id>`), or null: the place is outside every zone's box (a capital's street). */
  zone: string | null;
  /** The continent (0 Eastern Kingdoms, 1 Kalimdor): the zone's own map, or the capital's. Null when the zone has no extent (a world with no positions). */
  map: number | null;
  /** The dump's spots, in yards (x north, y west). Never empty. */
  spots: Spot[];
}

/**
 * What kind of step a place belongs to. The giver says what it is: a creature (`giver`), a game object (`giver-object`: a wanted poster, a book), an item that drops
 * (`giver-drop`: the places the item drops) or an escortee (`giver-escort`). The goals are the quest goal's kinds, except that a loot line is a `drop` and a gather line an `object`.
 */
export type PlaceKind = 'giver' | 'giver-object' | 'giver-drop' | 'giver-escort' | 'kill' | 'drop' | 'object' | 'use' | 'explore' | 'escort' | 'bring' | 'standing' | 'ender';

/**
 * One step of a quest and where it is done.
 * - `placed`: the dump gives spots (`at` is never empty);
 * - `unplaced`: the step has a place in the game but the dump gives none (a giver with no spawn, a kill with no spawn point): `at` is empty and the loop plays it where the hero stands;
 * - `free`: the step has no place of its own (`bring`: the items the quest gave are in the bag; `standing`: met for the quest to open): `at` is empty and nothing is walked to.
 */
export interface StepPlaces {
  role: 'giver' | 'goal' | 'ender';
  kind: PlaceKind;
  /** The goal's index in `QuestDef.goals` (`role` goal only). */
  goal?: number;
  status: 'placed' | 'unplaced' | 'free';
  at: PlaceAt[];
}

/** Every step of a quest with its places, in the order they are done: the giver, the goals, the ender. */
export interface QuestPlaces {
  entry: number;
  name: string;
  /** The zone whose list holds the quest (the one `Place.zone` missing means), or undefined for a quest of no list. */
  zone: string | undefined;
  giver: StepPlaces;
  goals: StepPlaces[];
  ender: StepPlaces;
}

/** The continent of a zone of the world, or null (a zone the world lacks, or with no extent). */
export const mapOfZone = (content: Content, zone: string): number | null => zoneById(content, zone)?.extent?.map ?? null;

/** The content's places made explicit: a `Place` with no zone is the quest's own (`own`); a `Place.map` has no zone; an empty one is dropped. */
export function resolvePlaces(content: Content, places: readonly Place[] | undefined, own: string | undefined): PlaceAt[] {
  const out: PlaceAt[] = [];
  for (const p of places ?? []) {
    if (!p.at.length) continue;
    if (p.map !== undefined) out.push({ zone: null, map: p.map, spots: p.at });
    else {
      const zone = p.zone ?? own;
      if (zone) out.push({ zone, map: mapOfZone(content, zone), spots: p.at });
    }
  }
  return out;
}

const step = (content: Content, own: string | undefined, role: StepPlaces['role'], kind: PlaceKind, places: readonly Place[] | undefined, goal?: number): StepPlaces => {
  const at = resolvePlaces(content, places, own);
  return { role, kind, ...(goal !== undefined ? { goal } : {}), status: at.length ? 'placed' : 'unplaced', at };
};

const GOAL_KIND: Record<QuestGoal['kind'], PlaceKind> = { kill: 'kill', loot: 'drop', gather: 'object', use: 'use', explore: 'explore', escort: 'escort', bring: 'bring', standing: 'standing' };

/** The places of a goal's line: the goal's own `at`; a `bring` or a `standing` line has none by nature. */
function goalPlaces(content: Content, own: string | undefined, goal: QuestGoal, i: number): StepPlaces {
  const kind = GOAL_KIND[goal.kind];
  if (goal.kind === 'bring' || goal.kind === 'standing') return { role: 'goal', kind, goal: i, status: 'free', at: [] };
  return step(content, own, 'goal', kind, goal.at, i);
}

/** Every step of a quest (listed or not in a zone's list: a hand-made def has no zone and its places are read as the content gives them) with where it is done. */
export function questPlaces(content: Content, def: QuestDef): QuestPlaces {
  const entry = questEntry(def);
  const own = questZone(content, entry)?.id;
  const giverKind: PlaceKind = def.at?.from === 'object' ? 'giver-object' : def.at?.from === 'drop' ? 'giver-drop' : def.at?.from === 'escort' ? 'giver-escort' : 'giver';
  return {
    entry,
    name: def.name,
    zone: own,
    giver: step(content, own, 'giver', giverKind, def.at?.giver),
    goals: (def.goals ?? []).map((goal, i) => goalPlaces(content, own, goal, i)),
    ender: step(content, own, 'ender', 'ender', def.at?.ender),
  };
}

/**
 * Where the quest's next step is done, given what the hero has of it (a step of each place the step has, several goals at once when several are unmet):
 * - a quest not in the log (a def): its giver;
 * - a quest in the log, in progress: the goals not met yet (`lineMet`: a `bring` and a `standing` line are met), and where the dump gives none, the step is `unplaced`;
 * - a quest in the log with every line met, or ready (`ZoneTask.done`), or with nothing to do but be handed in: its ender.
 */
export function nextStepPlaces(g: Game, quest: QuestDef | ZoneTask): StepPlaces[] {
  const content = g.content;
  if (!('plan' in quest)) return [questPlaces(content, quest).giver];
  const t = quest;
  const all = questPlaces(content, t.plan.def);
  if (t.done) return [all.ender];
  const open = all.goals.filter((s) => !lineMet(g, t, s.goal!));
  return open.length ? open : [all.ender];
}

/** The zones a list of steps stands in, in the order met, each once; a place outside every zone has none (`mapsOf` says its continent). */
export function zonesOf(steps: readonly StepPlaces[]): string[] {
  const out: string[] = [];
  for (const s of steps) for (const p of s.at) if (p.zone && !out.includes(p.zone)) out.push(p.zone);
  return out;
}

/** The continents a list of steps stands on, each once (a zone's own, and a capital's outside every zone). */
export function mapsOf(steps: readonly StepPlaces[]): number[] {
  const out: number[] = [];
  for (const s of steps) for (const p of s.at) if (p.map !== null && !out.includes(p.map)) out.push(p.map);
  return out;
}

/** The spots of the steps that stand in one zone (what `placeSpots` reads for the hero's own). */
export const spotsIn = (steps: readonly StepPlaces[], zone: string): Spot[] => steps.flatMap((s) => s.at.filter((p) => p.zone === zone).flatMap((p) => p.spots));

/* ---------- the census of a world's quests ---------- */

/** Where a step stands against its quest's listed zone: in it, in another zone of the world (the same continent or not), outside every zone, or nowhere the dump says. */
export type Reach = 'listed' | 'otherZone' | 'otherZoneMap' | 'capital' | 'capitalMap' | 'unplaced' | 'free';
export const REACHES: readonly Reach[] = ['listed', 'otherZone', 'otherZoneMap', 'capital', 'capitalMap', 'unplaced', 'free'];

/**
 * Where a step stands against the zone that lists its quest, the nearest of its places winning: `listed` (a place in the listed zone), `otherZone` (another zone of the same
 * continent), `otherZoneMap` (a zone of the other continent), `capital` (outside every zone, on the listed zone's continent), `capitalMap` (outside every zone, on the other
 * continent), `unplaced` (the dump gives none), `free` (no place by nature).
 */
export function reachOf(content: Content, s: StepPlaces, listed: string | undefined): Reach {
  if (s.status !== 'placed') return s.status;
  const home = listed ? mapOfZone(content, listed) : null;
  if (s.at.some((p) => p.zone !== null && p.zone === listed)) return 'listed';
  if (s.at.some((p) => p.zone !== null && p.map === home)) return 'otherZone';
  if (s.at.some((p) => p.zone !== null)) return 'otherZoneMap';
  if (s.at.some((p) => p.map === home)) return 'capital';
  return 'capitalMap';
}

/** The count of steps by kind and reach, over the quests of one side (a quest of no side counts for both); `away`: the quests with a step outside their listed zone, `unplaced` those with a step the dump gives no place for. */
export type Census = Partial<Record<PlaceKind, Partial<Record<Reach, number>>>>;

export function placeCensus(content: Content, side: 'alliance' | 'horde'): { quests: number; away: number; unplaced: number; byKind: Census } {
  const byKind: Census = {};
  let quests = 0;
  let away = 0;
  let unplaced = 0;
  for (const z of content.zones) {
    for (const q of z.quests) {
      if (q.side && q.side !== side) continue;
      quests++;
      const qp = questPlaces(content, q);
      const reaches = [qp.giver, ...qp.goals, qp.ender].map((s) => {
        const r = reachOf(content, s, qp.zone);
        const row = (byKind[s.kind] ??= {});
        row[r] = (row[r] ?? 0) + 1;
        return r;
      });
      if (reaches.some((r) => r === 'otherZone' || r === 'otherZoneMap' || r === 'capital' || r === 'capitalMap')) away++;
      if (reaches.includes('unplaced')) unplaced++;
    }
  }
  return { quests, away, unplaced, byKind };
}
