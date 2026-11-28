import type { Content } from '../content/index.ts';
import type { QuestDef, ZoneDef } from '../content/types.ts';
import type { Game } from './game.ts';
import { questOpensAt } from './levels.ts';
import { factionById, factionClosed, factionPoints, ofName, reputationRank } from './reputation.ts';
import { takeBlock } from './quest-items.ts';
import { stat } from './stats.ts';

/*
 * A zone's quest list for one hero (v120). A quest is done by its dump entry (Player.questsDone), not by a pointer in the
 * zone's list, so chains, prerequisites from another zone and the other side's quests are all the same rule:
 * - it belongs to the hero (their side and race: questFits) and its standing isn't the other side's (repBarred);
 * - open: not done, every `prev` done, one of the `prevOne` done, no other member of its `exclusive` group done, not a
 *   breadcrumb whose target is done (questBlocked: those are skipped, the list goes on past them);
 * - then the level (levels.ts questOpensAt) and the standing (repOpen) cut the list at the first quest above the hero
 *   (« waits at the first one above the hero »), as before.
 * The zone's order is kept (the importer's: level, then prerequisites first); the quests given up come back after the rest,
 * and the ones that ask a standing last.
 */

/** A quest's dump entry (« quest:123 » → 123); −1 for a def with no id (a hand-made one). */
export const questEntry = (q: QuestDef): number => (q.id ? entryOfId(q.id) : -1);

/** « quest:123 » → 123, read once per id: the quest lists run through it on every tick of a walk (issue #170). */
const entries = new Map<string, number>();
function entryOfId(id: string): number {
  let e = entries.get(id);
  if (e === undefined) entries.set(id, (e = Number(id.slice(6))));
  return e;
}

interface World {
  byId: Map<string, QuestDef>;
  /** « x:<group> » → the entries of its members. */
  groups: Map<string, number[]>;
}

const worlds = new WeakMap<Content, World>();

function worldOf(content: Content): World {
  let w = worlds.get(content);
  if (w) return w;
  w = { byId: new Map(), groups: new Map() };
  for (const z of content.zones) {
    for (const q of z.quests) {
      if (q.id) w.byId.set(q.id, q);
      if (q.exclusive) w.groups.set(q.exclusive, [...(w.groups.get(q.exclusive) ?? []), questEntry(q)]);
    }
  }
  worlds.set(content, w);
  return w;
}

/** A quest of the world by its « quest:<entry> » id. */
export const questById = (content: Content, id: string): QuestDef | undefined => worldOf(content).byId.get(id);

/** The def of a quest entry in a zone's list, or null. */
export const questOfEntry = (zone: ZoneDef, entry: number): QuestDef | null => (entry < 0 ? null : (zone.quests.find((q) => questEntry(q) === entry) ?? null));

const doneSets = new WeakMap<number[], { n: number; set: Set<number> }>();

/** The hero's done quests as a set (cached while the list doesn't grow). */
function doneSet(g: Game): Set<number> {
  const list = g.player.questsDone;
  let c = doneSets.get(list);
  if (!c || c.n !== list.length) {
    c = { n: list.length, set: new Set(list) };
    doneSets.set(list, c);
  }
  return c.set;
}

/** The hero did this quest. */
export const questDone = (g: Game, q: QuestDef): boolean => doneSet(g).has(questEntry(q));

/** The hero gave this quest up (it comes back once the rest of the zone's are done). */
export const questGivenUp = (g: Game, q: QuestDef): boolean => g.player.questsGiven.includes(questEntry(q));

/**
 * A quest given up that the hero may take again: they have gained a level since (Player.questsGaveAt; Classic: a player comes back to a
 * quest once they have outlevelled it). One given up with no level on record (an older save, a hand-set list) is back at once.
 */
export const questBack = (g: Game, entry: number): boolean => g.player.level > (g.player.questsGaveAt[entry] ?? 0);

/** The quest is the hero's: their side's (or both) and their race's (or any of the side's). */
export const questFits = (g: Game, q: QuestDef): boolean => (!q.side || q.side === g.hero.race.faction) && (!q.races || q.races.includes(g.hero.race.id));

/** A quest the zone never gives the hero: the standing it asks is with the other side's (reputation.ts factionClosed). */
const repBarred = (g: Game, q: QuestDef): boolean => !!q.minRep && factionClosed(g, q.minRep.faction);

/** The quests of a zone's list that are the hero's (their side and race, the other side's standings aside): every list the sim and the UI make goes through this. */
export const questsFor = (g: Game, zone: ZoneDef): QuestDef[] => zone.quests.filter((q) => questFits(g, q) && !repBarred(g, q));

const entryOf = (id: string): number => entryOfId(id);

/** A quest the hero can no longer do, ever: another of its exclusive group is done, or the quest it is a breadcrumb for. */
function questClosed(g: Game, q: QuestDef, done: Set<number>): boolean {
  if (q.breadcrumbFor && done.has(entryOf(q.breadcrumbFor))) return true;
  if (q.exclusive) {
    const me = questEntry(q);
    if ((worldOf(g.content).groups.get(q.exclusive) ?? []).some((e) => e !== me && done.has(e))) return true;
  }
  return false;
}

/** A quest not offered yet for want of another (a prerequisite not done), or closed for good (questClosed): the list skips it. */
function questBlocked(g: Game, q: QuestDef, done: Set<number>): boolean {
  if (q.prev?.some((id) => !done.has(entryOf(id)))) return true;
  if (q.prevOne?.length && !q.prevOne.some((id) => done.has(entryOf(id)))) return true;
  return questClosed(g, q, done);
}

/** The hero's standing reaches what a quest's giver asks (QuestDef.minRep; true when it asks none). */
export const repOpen = (g: Game, q: QuestDef): boolean => !q.minRep || factionPoints(g, q.minRep.faction) >= q.minRep.min;

/** A quest's giver doesn't offer it yet: a higher level (levels.ts questOpensAt) or a standing (repOpen). */
const questShut = (g: Game, q: QuestDef): boolean => g.player.level < questOpensAt(q) || !repOpen(g, q);

/**
 * The quests a zone still has for the hero, in order: the zone's list (those not done, not blocked by a prerequisite or an
 * exclusive/breadcrumb rule), then those put off for want of room in the bag or of gold (Player.questsLater, until the hero can take them),
 * then those given up (in give-up order), then the ones that ask a standing (a faction's late
 * quests, which the others don't wait for). Each is done once: a zone whose quests are all done has no more quest givers.
 */
export function questsLeft(g: Game, zone: ZoneDef = g.zoneDef()): QuestDef[] {
  const done = doneSet(g);
  const given = g.player.questsGiven;
  const rest = questsFor(g, zone).filter((q) => !done.has(questEntry(q)) && !questBlocked(g, q, done));
  // A quest put off for want of room or gold waits behind the rest of the list until the hero can take it (takeBlock), then is back in its place.
  const later = g.player.questsLater;
  const waits = (q: QuestDef): boolean => later.includes(questEntry(q)) && takeBlock(g, q, zone) !== null;
  const main = rest.filter((q) => !q.minRep && !given.includes(questEntry(q)) && !waits(q));
  const put = later.flatMap((e) => rest.filter((q) => questEntry(q) === e && !q.minRep && !given.includes(e) && waits(q)));
  // (A quest given up is not offered again before the hero has gained a level: questBack.)
  const back = given.filter((e) => questBack(g, e)).flatMap((e) => rest.filter((q) => questEntry(q) === e));
  const tail = rest.filter((q) => q.minRep && !given.includes(questEntry(q)));
  return [...main, ...put, ...back, ...tail];
}

/**
 * The quests a zone offers the hero now: the ones left (questsLeft) up to the first that asks a higher level
 * (levels.ts questOpensAt; the list runs in that order) or a standing not reached (repOpen). The list waits there for
 * them, as it did when it moved on in order.
 */
export function questsOpen(g: Game, zone: ZoneDef = g.zoneDef()): QuestDef[] {
  const left = questsLeft(g, zone);
  const k = left.findIndex((q) => questShut(g, q));
  return k < 0 ? left : left.slice(0, k);
}

/**
 * The quests of a zone the hero can do now (what a zone with none is « dry » of: autoTravel, suggestZone): the open ones less those
 * put off that still can't be taken (no room in the bag, or a skull: takeBlock). Those given up and not back yet (questBack) aren't in the list at all.
 */
export function questsReady(g: Game, zone: ZoneDef = g.zoneDef()): QuestDef[] {
  const later = g.player.questsLater;
  return questsOpen(g, zone).filter((q) => !later.includes(questEntry(q)) || takeBlock(g, q, zone) === null);
}

/**
 * Whether questsReady has a quest, without making the lists (zone.ts autoTravel asks it on every tick of a walk, issue #170).
 * The same walk as questsLeft, questsOpen and questsReady, in their order, stopping at the first answer: the list runs main, put,
 * back, tail (questsLeft); it is cut at the first quest that waits for a level or a standing (questsOpen); a quest of it is ready
 * unless it is put off and still can't be taken (questsReady), which every quest of `put` is and none of `main`.
 */
export function questsAnyReady(g: Game, zone: ZoneDef = g.zoneDef()): boolean {
  const done = doneSet(g);
  const given = g.player.questsGiven;
  const later = g.player.questsLater;
  const rest = questsFor(g, zone).filter((q) => !done.has(questEntry(q)) && !questBlocked(g, q, done));
  const waits = (q: QuestDef): boolean => later.includes(questEntry(q)) && takeBlock(g, q, zone) !== null;
  // main: its first quest decides (every quest of main is ready).
  for (const q of rest) if (!q.minRep && !given.includes(questEntry(q)) && !waits(q)) return !questShut(g, q);
  // put (main is empty): never ready, but one that waits for a level cuts the list there.
  for (const e of later) for (const q of rest) if (questEntry(q) === e && !q.minRep && !given.includes(e) && waits(q) && questShut(g, q)) return false;
  // back, then tail: the first that waits cuts the list, the first ready answers.
  const ready = (q: QuestDef): boolean => !later.includes(questEntry(q)) || takeBlock(g, q, zone) === null;
  for (const e of given) {
    if (!questBack(g, e)) continue;
    for (const q of rest) {
      if (questEntry(q) !== e) continue;
      if (questShut(g, q)) return false;
      if (ready(q)) return true;
    }
  }
  for (const q of rest) {
    if (!q.minRep || given.includes(questEntry(q))) continue;
    if (questShut(g, q)) return false;
    if (ready(q)) return true;
  }
  return false;
}

/** The level the list waits for (questsOpen): the next quest's, once the open ones are done; null when none waits, or a standing does (questsWaitRep). */
export function questsWaitFor(g: Game, zone: ZoneDef = g.zoneDef()): number | null {
  const q = questsLeft(g, zone).find((x) => questShut(g, x));
  if (!q) return null;
  const at = questOpensAt(q);
  return g.player.level < at ? at : null;
}

/**
 * The standing the list waits for (questsOpen) when that, not a level, holds its next quest: « d’être Honoré auprès
 * d’Argent Dawn », as « Ses prochaines quêtes demandent… » ends; null otherwise.
 */
export function questsWaitRep(g: Game, zone: ZoneDef = g.zoneDef()): string | null {
  const q = questsLeft(g, zone).find((x) => questShut(g, x));
  const need = !q || questsWaitFor(g, zone) !== null ? undefined : q.minRep;
  return need ? `d’être ${reputationRank(need.min).name} auprès ${ofName(factionById(g, need.faction)?.name ?? need.faction)}` : null;
}

/** The next quest the hero will be given in a zone, or null while none is open to them (questsOpen) or all are done. */
export function currentQuest(g: Game, zone: ZoneDef = g.zoneDef()): QuestDef | null {
  return questsOpen(g, zone)[0] ?? null;
}

/**
 * Quests done in a zone (not those given up), out of its total for the hero: their own (questsFor) that are done or can
 * still be (an exclusive group's others and a breadcrumb past its target are not counted once closed).
 */
export function zoneProgress(g: Game, zone: ZoneDef): [number, number] {
  const done = doneSet(g);
  const mine = questsFor(g, zone);
  const did = mine.filter((q) => done.has(questEntry(q))).length;
  return [did, mine.filter((q) => done.has(questEntry(q)) || !questClosed(g, q, done)).length];
}

/**
 * A quest of the zone's list done or given up (a plan that isn't the zone's, entry −1, changes nothing). One given up
 * waits behind the list, to come back once the rest are done; done, it leaves that wait.
 */
export function questOver(g: Game, entry: number, gaveUp: boolean): void {
  const p = g.player;
  if (gaveUp) stat(g, 'questsGivenUp');
  if (entry < 0) return;
  p.questsLater = p.questsLater.filter((e) => e !== entry);
  // (What a quest done or given up had counted is over: taken again, it starts from nothing but the items in the bag.)
  delete p.questGot[entry];
  p.questsGiven = p.questsGiven.filter((e) => e !== entry);
  delete p.questsGaveAt[entry];
  if (gaveUp) {
    p.questsGiven.push(entry);
    p.questsGaveAt[entry] = p.level;
    return;
  }
  if (p.questsDone.includes(entry)) return;
  // Sorted, and a new array: doneSet's cache follows its length.
  p.questsDone.push(entry);
  p.questsDone.sort((a, b) => a - b);
}
