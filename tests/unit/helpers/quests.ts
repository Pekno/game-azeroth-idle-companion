import type { Content, QuestDef, QuestGoal, ZoneDef } from '../../../src/content/types.ts';
import type { Game } from '../../../src/sim/game.ts';
import { questEntry } from '../../../src/sim/quests.ts';
import { planQuest, type QuestPlan, type ZoneTask } from '../../../src/sim/zone.ts';

/** The entries of a list of quests. */
export const entries = (qs: readonly QuestDef[]): number[] => qs.map(questEntry);

/**
 * Marks as done the first `k` of `quests` (the zone's quests for the hero: questsFor), as the old pointer in the zone's
 * list did, and the prerequisites that lie outside the zone (another zone's quests), so that the rest of the list is open
 * when the level allows. Adds to what is done.
 */
export function doneBefore(g: Game, zd: ZoneDef, quests: readonly QuestDef[], k: number): void {
  const own = new Set(zd.quests.map(questEntry));
  const done = new Set<number>(g.player.questsDone);
  for (const q of quests.slice(0, k)) done.add(questEntry(q));
  for (const q of zd.quests) for (const id of [...(q.prev ?? []), ...(q.prevOne ?? [])]) {
    const e = Number(id.slice(6));
    if (!own.has(e)) done.add(e);
  }
  g.player.questsDone = [...done].sort((a, b) => a - b);
}

/*
 * The quests of the tests (v121): the world's own by name, and small hand-made ones (no entry: the plan's quest is −1) with the goals a
 * test needs. A real quest is better wherever the test is about how it plays (quest-kinds.test.ts); a made-up one wherever the
 * quest is only a way to have an objective on the track.
 */

/** A quest of a zone of the content by name (the first of that name). */
export function questNamed(content: Content, zone: string, name: string): QuestDef {
  const q = content.zones.find((z) => z.id === zone)?.quests.find((x) => x.name === name);
  if (!q) throw new Error(`no quest "${name}" in ${zone}`);
  return q;
}

/** A hand-made quest: a name and goals. */
export const questDefOf = (name: string, goals: QuestGoal[], over: Partial<QuestDef> = {}): QuestDef => ({ name, goals, ...over });

/** A quest to kill `count` of a monster of the zone. */
export const killDef = (mob: string, count = 1, name = 'Essai'): QuestDef => questDefOf(name, [{ kind: 'kill', target: mob, count }]);

/** The plan of a hand-made quest to kill `count` of a monster. */
export const killPlan = (g: Game, mob: string, count = 1, name = 'Essai'): QuestPlan => planQuest(g, killDef(mob, count, name));

/** A task on a plan: its progress by goal (`got`), as if just taken (in the zone `zone`, the hero's by default through `holdTask`). */
export const taskOf = (plan: QuestPlan, got: number[] = [], over: Partial<ZoneTask> = {}): ZoneTask => ({ plan, zone: '', got: plan.goals.map((_, i) => got[i] ?? 0), tries: 0, turns: 0, ready: true, ...over });

/** Puts a task in the hero's log, in the hero's zone unless it names one, and makes it the quest being worked (what a test that set `zone.task` by hand now needs). */
export function holdTask(g: Game, t: ZoneTask, active = true): ZoneTask {
  if (!t.zone) t.zone = g.player.zone;
  if (!g.zone.log.includes(t)) g.zone.log.push(t);
  if (t.plan.quest >= 0) g.player.questGot[t.plan.quest] = t.got;
  if (active) g.zone.task = t;
  return t;
}

/**
 * The giver offers this quest alone: every other quest of the zone is skipped by the player (Player.questChoice), as a test that is about one
 * quest wants. (A giver offers every quest open to the hero since the quest log, 2026-12-06.)
 */
export function onlyQuest(g: Game, def: QuestDef, zd: ZoneDef = g.zoneDef()): void {
  // (every zone's: a giver here also offers the quests other zones list whose giver stands here, `offersAt`)
  for (const z of new Set([zd, ...g.content.zones])) for (const q of z.quests) if (q.id && q !== def && q.id !== def.id) g.player.questChoice[questEntry(q)] = 'skip';
  // (and the one wanted is taken though it be grey: a test's level is whatever suits its fights)
  if (def.id) g.player.questChoice[questEntry(def)] = 'take';
  // (its prerequisites done, so that it is open)
  const prev = [...(def.prev ?? []), ...(def.prevOne ?? [])].map((id) => Number(id.slice(6))).filter((e) => !g.player.questsDone.includes(e));
  if (prev.length) g.player.questsDone = [...g.player.questsDone, ...prev].sort((a, b) => a - b);
}

/** The zone of the content by id. */
export const zoneOf = (content: Content, id: string): ZoneDef => content.zones.find((z) => z.id === id)!;

/**
 * A quest of the world with its goals replaced by killing `count` of a monster of its zone (and nothing given or paid): its giver,
 * texts and rewards stay, for the tests of the frames and the rewards, whatever the dump asks of it.
 */
export function asKill(def: QuestDef, mob: string, count = 1): QuestDef {
  const { give: _give, cost: _cost, ender: _ender, enderLook: _look, lines: _lines, ...rest } = def;
  return { ...rest, goals: [{ kind: 'kill', target: mob, count }] };
}

/** The first ordinary monster (not an elite, not a rare) of a zone: the target of a made-up kill quest. */
export const normalMob = (zd: ZoneDef): string => zd.mobs.find((m) => !m.rank || m.rank === 'normal')!.id;

/** The first elite of a zone (a mob of rank elite): the target of a made-up quest the hero may die on. */
export const eliteMob = (zd: ZoneDef): string => zd.mobs.find((m) => m.rank === 'elite')!.id;
