import { tr } from '../../i18n/index.ts';
import { zoneById } from '../../content/index.ts';
import type { Place, QuestDef, Spot, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { questDone as questIsDone, questById, questEntry, questFits, questGrey, questLogged, questUnblocked, questZone, questsFor } from '../quests.ts';
import { giveUpItems } from '../quest-items.ts';
import { groupedFor, questGroupEnd } from '../quest-group.ts';
import { zoneLevel } from '../levels.ts';
import { deliverOnly, giveUp, nextLine, planQuest, putOffTask, questItemsSaid, questXp, startTurnIn } from './quests.ts';
import { nearHere, placeSpots, realWalks, startHandIn, yardsTo } from './walk.ts';
import { workable } from './danger.ts';
import { enderHere, listedZone, offersAt } from './where.ts';
import { questTargets, skullFoe } from './mobs.ts';
import { questCamps } from './spawns.ts';
import { startEvent } from './events.ts';
import { afterStep, markStep, stepDone } from './step.ts';
import { startInn } from './inn.ts';
import type { OutingNode, QuestPlan, ZoneTask } from './types.ts';

const Z = CONFIG.zone;

/*
 * The quest log (2026-12-06, issue #24). The hero holds up to CONFIG.zone.quest.logMax quests (`ZoneState.log`, in the order taken), whatever
 * their zone; the log outlives the outing, the night, a dungeon, a flight and a reload (the outing's save). A giver's step hands in every ready
 * quest of the zone, then offers every quest open to the hero that the log doesn't hold, until it is full; an objective step works the first
 * quest of the zone not done yet, and every kill and drop counts for all the quests of the log that want it; a quest met waits, ready, for the
 * next giver step or the outing's end at the inn. `ZoneState.task` is the quest an objective step is working (an entry of the log).
 */

/** The log is full: no giver offers a quest. */
export const logFull = (g: Game): boolean => g.zone.log.length >= Z.quest.logMax;

/** The log's entry for a plan: the same quest by its dump entry, or the same def (a hand-made quest has no entry). */
export const logTask = (g: Game, plan: QuestPlan): ZoneTask | undefined => g.zone.log.find((t) => t.plan === plan || t.plan.def === plan.def || (plan.quest >= 0 && t.plan.quest === plan.quest));

/** The quest belongs to the zone the hero is in: only those are worked and handed in here. */
const here = (g: Game, t: ZoneTask): boolean => t.zone === g.player.zone;

/** The quests met and waiting to be handed in whose ender stands in the hero's zone (`where.ts`: a quest of another zone is handed in where its ender is; one whose ender stands elsewhere waits for the planner to bring the hero there), in log order. */
export const logReady = (g: Game): ZoneTask[] => g.zone.log.filter((t) => t.done && enderHere(g, t.plan.def, t.zone));

/** The ender's spots of a ready quest of the log, read in the quest's own zone (a quest of another zone is handed in here when its ender stands here). */
const taskEnder = (g: Game, t: ZoneTask): Spot[] => enderSpots(g, t.plan.def, t.zone);

/** A quest leaves the log (handed in, given up, put off, skipped); if it was being worked, nothing is. */
export function logDrop(g: Game, t: ZoneTask): void {
  const z = g.zone;
  const i = z.log.indexOf(t);
  if (i >= 0) z.log.splice(i, 1);
  if (z.task === t) z.task = null;
  g.touch('tracker', 'save');
}

/** The level a quest of the log counts at: its own, else its zone's band held to the hero (the one the quest's colour is read by). */
const taskLevel = (g: Game, t: ZoneTask): number => {
  if (t.plan.level !== undefined) return t.plan.level;
  const zd = zoneById(g.content, t.zone);
  return zd ? zoneLevel(g.player.level, zd) : g.player.level;
};

/**
 * What is left of the quest is all skulls for the hero (every monster it hunts, `skullFoe`): the pull would be one it can't beat. Not a quest a group was
 * called in for, nor one whose next line is not a kill or a loot, nor one with no target up (that one waits, `noTarget`). `zd`: the zone whose monsters it hunts (the hero's; the planner judges a quest of another
 * zone by that zone's own, so a quest is skulled or not wherever he stands: read from the zone he is in only, two zones with a skulled quest each looked workable from afar and traded him back and forth, 80 times a seed).
 */
export function skulled(g: Game, t: ZoneTask, zd: ZoneDef = g.zoneDef()): boolean {
  if (t.ambush || groupedFor(g, t.plan.quest)) return false;
  const i = nextLine(g, t);
  const kind = i < 0 ? '' : t.plan.goals[i].kind;
  if (kind !== 'kill' && kind !== 'loot') return false;
  const hunt = questTargets(g, t, zd);
  return hunt.length > 0 && !hunt.some((m) => !skullFoe(g, m));
}

/** A quest of the log that the hero can do something about here and now: it is of the zone, and met (to hand in) or not skulled. */
export const logWorkable = (g: Game, t: ZoneTask): boolean => here(g, t) && (t.done || !skulled(g, t));

/**
 * The quest the objective step now works, or null. A quest a group was called in for goes first; else the one already being worked while it is
 * valid; else the easiest for the hero: the lowest quest level among the zone's log not met yet, the log's order breaking a tie. A quest whose
 * every target is a skull is passed over while another can be worked (the step puts it off only when nothing else is left). It changes nothing in
 * the game (the road's forecast asks it before the step begins).
 */
export function logWork(g: Game): ZoneTask | null {
  const z = g.zone;
  const open = z.log.filter((t) => !t.done && here(g, t));
  if (!open.length) return null;
  const grouped = open.find((t) => groupedFor(g, t.plan.quest));
  if (grouped) return grouped;
  const cur = z.task;
  const fair = open.filter((t) => !skulled(g, t));
  if (cur && fair.includes(cur)) return cur;
  if (!fair.length) return cur && open.includes(cur) ? cur : open[0];
  // With real walks (#285) the nearest quest: the yards from the hero to its next line's nearest spot (a quest with none is where they stand: 0), the easiest
  // (the lowest quest level) and then the log's order breaking a tie. Without them, the easiest first as before.
  const real = realWalks(g);
  const far = (t: ZoneTask): number => (real ? (taskSpots(g, t)?.far ?? 0) : 0);
  let best = fair[0];
  let bestFar = far(best);
  let bestLevel = taskLevel(g, best);
  for (const t of fair) {
    const d = far(t);
    const l = taskLevel(g, t);
    if (d < bestFar || (d === bestFar && l < bestLevel)) [best, bestFar, bestLevel] = [t, d, l];
  }
  return best;
}

/** The ender's spots of a quest on the hero's continent (where it is handed in), none when the dump gives none. */
export const enderSpots = (g: Game, def: QuestDef, own?: string): Spot[] => placeSpots(g, def.at?.ender, own);
/** The giver's spots of a quest on the hero's continent (where it is offered). */
export const giverSpots = (g: Game, def: QuestDef, own?: string): Spot[] => placeSpots(g, def.at?.giver, own);

/**
 * Where a quest's line is worked. A kill or a loot line walks to the grid's nearest camp of its monsters' spawn points (the nearest lone point when
 * it has no camp, `questCamps`); every other line, or a monster the grid doesn't hold, keeps the importer's `Place.at`.
 */
export function lineSpots(g: Game, goal: QuestPlan['goals'][number]): Spot[] {
  const ids = goal.kind === 'kill' ? [goal.target, ...(goal.credit ?? [])] : goal.kind === 'loot' ? goal.from.map((f) => f.mob) : null;
  const camps = ids ? questCamps(g, ids) : [];
  return camps.length ? camps : placeSpots(g, (goal as { at?: Place[] }).at);
}

/**
 * Where a quest of the log is played next: its next line's spots (a kill, a loot, a gathering, a use, an escort, an exploration: the quest's own `goal.at`), or its
 * ender's when only the ender is left to see (`hand`); `far` the yards from the hero to the nearest of them. Null when the dump gives no spot for the line
 * (the quest is played where the hero stands, as before).
 */
export function taskSpots(g: Game, t: ZoneTask | null): { spots: Spot[]; hand: boolean; far: number } | null {
  if (!t) return null;
  const i = nextLine(g, t);
  const spots = i < 0 ? (deliverOnly(t.plan) ? enderSpots(g, t.plan.def) : []) : lineSpots(g, t.plan.goals[i]);
  return spots.length ? { spots, hand: i < 0, far: yardsTo(g, spots) } : null;
}

/** A quest of the zone past CONFIG.zone.quest.maxTurns leaves the log whether or not it is worked next: given up (a quest met is ready already). */
export function logExpire(g: Game): void {
  for (const t of [...g.zone.log]) if (!t.done && here(g, t) && t.turns >= Z.quest.maxTurns) giveUp(g, t, tr('cela dure trop longtemps'));
}

/** A quest's objective is met: it is ready, and waits in the log to be handed in. */
export function questReady(g: Game, t: ZoneTask): void {
  if (t.done) return;
  t.done = true;
  g.say(tr`Objectif accompli : « ${t.plan.name} ». À rendre à ${t.plan.ender}.`, 'gold');
  questGroupEnd(g, t.plan.quest);
  g.touch('tracker', 'save');
}

/**
 * What the bag and the counts say of every quest of the log, once a fight's loot is in (or an event is over): the item lines said as they grow, a
 * quest whose lines are all met made ready. A quest with nothing but items it was given, or no goal, is not: its ender comes (the `deliver` event).
 */
export function refreshLog(g: Game): void {
  for (const t of g.zone.log) {
    if (t.done) continue;
    questItemsSaid(g, t);
    if (!t.ambush && !deliverOnly(t.plan) && nextLine(g, t) < 0) questReady(g, t);
  }
}

/** The objective step is over, its quest met: ready in the log, the step done, on to the next one (`stood`: the walk skipped, as after a loot window). */
export function finishObjective(g: Game, t: ZoneTask, stood = 0): void {
  const z = g.zone;
  questReady(g, t);
  z.task = null;
  markStep(g);
  afterStep(g, stood);
}

/**
 * The next quest a giver offers, while the log has room: the quest the step was rolled with (or placed with, a group quest's: quest-group.ts
 * placeGiver) when it is still open and not in the log, then the zone's open quests (quests.ts questsReady, in its order) that the log doesn't
 * hold and this visit didn't offer yet; null when none.
 */
export function nextOffer(g: Game, hub: OutingNode | undefined): QuestPlan | null {
  if (!hub) return null;
  const zd = g.zoneDef();
  // The quests a giver standing here offers, whichever zone lists them (`offersAt`): a quest whose giver stands in another zone is offered there.
  const ready = offersAt(g, zd);
  const held = (def: QuestDef, entry: number): boolean => questLogged(g, entry) || g.zone.log.some((t) => t.plan.def === def) || !!hub.offered?.includes(def);
  const own = hub.plan;
  // (With real walks only what is given within the hub's reach is offered here: the giver's spot, `walk.hubRadius`; a quest with no spot is offered anywhere here.)
  const near = (def: QuestDef): boolean => nearHere(g, giverSpots(g, def, (listedZone(g, def) ?? zd).id));
  const pick = own && !held(own.def, own.quest) && near(own.def) && workable(g, own.def, zd) && (own.quest < 0 || ready.some((q) => questEntry(q) === own.quest)) ? own : null;
  const def = pick ? null : ready.find((q) => !held(q, questEntry(q)) && near(q) && workable(g, q, zd));
  if (!pick && !def) return null;
  // A full log of quests that can't be worked here doesn't shut out one that can: the oldest of the other zones' is put off to make room.
  if (logFull(g) && !logMakeRoom(g)) return null;
  return pick ?? planQuest(g, def!, listedZone(g, def!) ?? zd);
}

/**
 * The quest the log can lose to make room for an offer: the oldest quest of another zone, not met and with no group called in for it, else the met quest of least XP whose ender stands elsewhere (a quest of a
 * zone far below him, met long ago and worth next to nothing now, that no hand-in is worth the trip for: a trace showed 15 to 18 of them filling the log of a level-40 hero, so that no offer could be taken and
 * he made 1.3 quests an hour for main's 2.4). It is put off, its progress kept: offered again when he is back in its zone, met at once and handed in.
 */
export function roomMaker(g: Game): ZoneTask | undefined {
  const open = g.zone.log.find((x) => !x.done && !here(g, x) && !groupedFor(g, x.plan.quest));
  if (open) return open;
  const met = g.zone.log.filter((x) => x.done && !enderHere(g, x.plan.def, x.zone));
  return met.sort((a, b) => questXp(g, a.plan) - questXp(g, b.plan))[0];
}

/** A giver has a quest to offer and the log is full: `roomMaker`'s quest is put off to make room. False when there is none. */
function logMakeRoom(g: Game): boolean {
  const t = roomMaker(g);
  if (!t) return false;
  putOffTask(g, t, tr('le journal est plein'));
  return true;
}

/**
 * A giver's step is reached: the giver walks up when there is something to do with them (a quest to hand in, or to offer), else the step is
 * done at once (a quest in the log still has its objective step).
 */
export function hubStart(g: Game): void {
  const z = g.zone;
  logStale(g);
  refreshLog(g);
  if (!readyHere(g).length && !nextOffer(g, z.track[z.outing])) {
    // Nothing to hand in or to take at this giver: the hero asks where his work is (the planner, plan.ts).
    z.decide = true;
    return stepDone(g);
  }
  z.tally.hubs++;
  startEvent(g, 'quest');
}

/**
 * What a giver does next, when the giver walked up and after each frame: the ready quests of the zone are handed in first (a `turnin` frame each),
 * then each open quest is offered (an `offer` frame each, a hand-in's follow-up too), until the log is full or none is left, then the step is done.
 * At the outing's end (no giver's step) only the hand-ins are made, then the group goes home.
 */
export function hubNext(g: Game): void {
  const z = g.zone;
  const node = z.track[z.outing];
  const hub = node?.kind === 'quest' ? node : undefined;
  refreshLog(g);
  const ready = readyHere(g)[0];
  if (ready) return startTurnIn(g, ready.plan);
  const plan = nextOffer(g, hub);
  if (plan && hub) {
    hub.plan = plan;
    (hub.offered ??= []).push(plan.def);
    startEvent(g, 'offer');
    z.event!.plan = plan;
    g.emit({ type: 'questOffer' });
    return;
  }
  if (hub) return stepDone(g);
  endOuting(g);
}

/** The outing's last step is done: the ready quests of the zone are handed in (the same frames), then the group goes home. */
export function endOuting(g: Game): void {
  g.zone.decide = true;
  refreshLog(g);
  const here = readyHere(g)[0];
  if (here) return startTurnIn(g, here.plan);
  // Quests still ready whose ender stands elsewhere (real walks): the group walks to the nearest one, hands in what is there, and so on, before it goes home.
  const spots = logReady(g).flatMap((t) => taskEnder(g, t));
  if (spots.length) return startHandIn(g, spots);
  startInn(g);
}

/** The quests of the zone met and waiting whose ender is within the hub's reach of the hero (or has no spot): what a giver's step, or the outing's end where the hero stands, hands in. */
export const readyHere = (g: Game): ZoneTask[] => logReady(g).filter((t) => nearHere(g, taskEnder(g, t)));

/** Something is to hand in or to take at a giver's hub, wherever it stands (hubSpots's quests, without their spots; the route's first stop asks it, #481). */
export function hubWork(g: Game, hub: OutingNode): boolean {
  if (logReady(g).length) return true;
  if (logFull(g) && !roomMaker(g)) return false;
  const held = (def: QuestDef): boolean => questLogged(g, questEntry(def)) || g.zone.log.some((t) => t.plan.def === def) || !!hub.offered?.includes(def);
  return offersAt(g, g.zoneDef()).some((def) => !held(def) && workable(g, def, g.zoneDef()));
}

/**
 * Where a giver's step walks to: the nearest spot where a quest is ready to be handed in or one is to be offered (the quests open to the hero that the log
 * doesn't hold, while it has room or a quest of another zone to put off). A quest with no spot in the zone (none in the dump, or its giver or ender in another zone) is
 * not walked to: it is offered or handed in at whatever hub the hero reaches. Null when no spot is left: the step is then played where the hero stands.
 */
export function hubSpots(g: Game, hub: OutingNode): Spot[] | null {
  // A hub placed for a group quest (quest-group.ts placeGiver) goes to that giver first, as nextOffer offers it first (the group quest goes first).
  const own = hub.plan;
  if (own && own.def.group && !hub.offered?.includes(own.def) && !g.zone.log.some((t) => t.plan.def === own.def)) {
    const s = giverSpots(g, own.def);
    if (s.length) return s;
  }
  const ready = logReady(g);
  const spots = ready.flatMap((t) => taskEnder(g, t));
  if (!logFull(g) || roomMaker(g)) {
    const held = (def: QuestDef): boolean => questLogged(g, questEntry(def)) || g.zone.log.some((t) => t.plan.def === def) || !!hub.offered?.includes(def);
    for (const def of offersAt(g, g.zoneDef())) {
      if (held(def) || !workable(g, def, g.zoneDef())) continue;
      spots.push(...giverSpots(g, def, listedZone(g, def)?.id));
    }
  }
  return spots.length ? spots : null;
}

/**
 * A quest of another zone that has turned grey to the hero and was not met is dropped from the log when they arrive in a zone or reach a giver
 * (said in the chat): the log would otherwise fill up with the quests of the zones they outgrew, and no quest could be taken. It is not
 * put off nor given up: nothing is kept but what the bag holds.
 */
export function logStale(g: Game): void {
  const z = g.zone;
  for (const t of [...z.log]) {
    if (t.done || here(g, t)) continue;
    const zd = zoneById(g.content, t.zone);
    if (!zd || !questGrey(g, t.plan.def, zd)) continue;
    g.say(tr`Tu abandonnes la quête « ${t.plan.name} » (${zd.name}) : elle est trop facile maintenant.`, 'faint');
    giveUpItems(g, t.plan.def);
    if (t.plan.quest >= 0) delete g.player.questGot[t.plan.quest];
    questGroupEnd(g, t.plan.quest);
    logDrop(g, t);
  }
}

/* ---------- the player's choices ---------- */

/** The quest of the world by its dump entry, when it is the hero's (their side and race) and not done: what the two choices may be about. */
function choosable(g: Game, entry: number): { def: ReturnType<typeof questById>; zone: ReturnType<typeof questZone> } | null {
  if (!Number.isInteger(entry) || entry < 1) return null;
  const def = questById(g.content, `quest:${entry}`);
  const zone = questZone(g.content, entry);
  if (!def || !zone || !questFits(g, def) || questIsDone(g, def)) return null;
  return { def, zone };
}

/**
 * The `skipQuest` command: a quest of the log, or on offer at the giver's frame, or just open in a zone, is skipped. It leaves the log (its given
 * item goes, what it counted too), and no giver offers it by itself again until the player takes it back (`takeQuestBack`). Quests that need it
 * stay blocked, as for any quest not done. Returns false when the quest is not the hero's, is done or is already skipped.
 */
export function skipQuest(g: Game, entry: number): boolean {
  const c = choosable(g, entry);
  const p = g.player;
  if (!c || !c.def || p.questChoice[entry] === 'skip') return false;
  const z = g.zone;
  const t = z.log.find((x) => x.plan.quest === entry);
  const offered = g.mode === 'zone' && z.phase === 'event' && z.event?.kind === 'offer' && z.event.plan?.quest === entry;
  p.questChoice[entry] = 'skip';
  p.questsLater = p.questsLater.filter((e) => e !== entry);
  if (t) {
    g.say(tr`Tu abandonnes la quête « ${t.plan.name} » : elle ne te sera plus proposée.`, 'faint');
    giveUpItems(g, t.plan.def);
    delete p.questGot[entry];
    questGroupEnd(g, entry);
    // Skipped while it is being worked: its step is lost (the step's fight or event ends as one that counts for nothing).
    const node = z.track[z.outing];
    if (z.task === t && node?.kind === 'objective') node.failed = true;
    logDrop(g, t);
  } else g.say(tr`Tu refuses la quête « ${c.def.name} » : elle ne te sera plus proposée.`, 'faint');
  g.touch('tracker', 'save', 'inventory');
  // Its frame closes, and the giver goes on to the next.
  if (offered) {
    z.event = null;
    hubNext(g);
  }
  return true;
}

/**
 * The `takeQuestBack` command: a quest the player skipped, or a grey one the hero doesn't take by itself, is offered again at the next giver
 * step (a grey one though it is grey). Returns false for a quest in the log, done, not the hero's, or one that needs no such word.
 */
export function takeQuestBack(g: Game, entry: number): boolean {
  const c = choosable(g, entry);
  const p = g.player;
  if (!c || !c.def || !c.zone || questLogged(g, entry)) return false;
  const was = p.questChoice[entry];
  if (was === 'take' || (was !== 'skip' && !questGrey(g, c.def, c.zone))) return false;
  p.questChoice[entry] = 'take';
  g.say(tr`« ${c.def.name} » te sera proposée au prochain donneur de quêtes.`, 'faint');
  g.touch('tracker', 'save');
  return true;
}

/* ---------- what the quest log window lists beside the log (read-only) ---------- */

/** The quests the player passed by hand (`questChoice` `skip`) and could take back: theirs (side, race), not done, in the dump's order of entry. */
export function questsPassed(g: Game): { def: QuestDef; zone: ZoneDef }[] {
  return Object.entries(g.player.questChoice).flatMap(([e, c]) => {
    const entry = Number(e);
    const def = c === 'skip' ? questById(g.content, `quest:${entry}`) : undefined;
    const zone = def ? questZone(g.content, entry) : undefined;
    return def && zone && questFits(g, def) && !questIsDone(g, def) ? [{ def, zone }] : [];
  });
}

/**
 * The quests of the hero's zone that are grey to them and that no giver offers by itself (questWanted), so that « Reprendre » (`takeQuestBack`)
 * would do something: theirs, not done, not in the log, no word from the player yet, not waiting for a prerequisite.
 */
export function questsEasy(g: Game): QuestDef[] {
  const zd = g.zoneDef();
  return questsFor(g, zd).filter((q) => !g.player.questChoice[questEntry(q)] && !questLogged(g, questEntry(q)) && !questIsDone(g, q) && questGrey(g, q, zd) && questUnblocked(g, q));
}
