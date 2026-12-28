import { tr } from '../../i18n/index.ts';
import type { QuestDef, ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { underGeared } from '../levels.ts';
import { listedZone } from './where.ts';
import { endOrder } from './order.ts';
import { noteGuard } from './walk.ts';

const Z = CONFIG.zone;

/*
 * Where the hero can fight (issue #339, step 3): the one test of a zone's danger. `suggestZone` picks among the zones that pass it, the planner (plan.ts) counts work only in them, and a quest is taken
 * only when it is work for him now (`workable`): no work is a walk through monsters that kill him.
 */

/**
 * The zones the hero died out of (`CONFIG.zone.death.outingMax` deaths in one outing), by the level he was, and the deaths of the outing under way. Not read from the save (a reload forgets them, which is
 * only a second chance). A zone is lost until he has gained `quest.backLevels` levels, the rule of a quest given up (#281).
 */
const scars = new WeakMap<Game, { outing: number; lost: Map<string, number>; zone: string; progress: number; dry: number; at: { t: number; w: number }[] }>();
const scarOf = (g: Game) => {
  let s = scars.get(g);
  if (!s) scars.set(g, (s = { outing: 0, lost: new Map(), zone: '', progress: 0, dry: 0, at: [] }));
  return s;
};
const lost = (g: Game, z: ZoneDef, level: number): boolean => level < (scarOf(g).lost.get(z.id) ?? -Infinity) + Z.quest.backLevels;

/**
 * Whether a hero of `level` can fight in the zone: his level has reached its band, and he has not died out of it (below). Not his gear: a hero's doll sits at 0.4 to 0.65 of a full green one from level 20 to 30 on the
 * climb (the report's « worn at level »), under the 70 % that `underGeared` marks a zone orange for, and he plays those zones all the same, at one to two deaths an hour; what tells that a zone is too much for him is
 * his deaths there, not a threshold on the doll. `suggestZone` still prefers the zones his gear reaches (`geared`).
 */
/**
 * A hero who has died out of every zone his level can play (the own side's and the contested, up to his level) has nowhere to level: the zone he lost first is given back (#339 step 5b: a level-17 hero stood 45 hours in a
 * grey Elwynn Forest with Westfall, Loch Modan, Darkshore, Redridge and Stonetalon all lost, and the band's other zones the enemy's). The same second chance a reload gives, once, at the planner's decision.
 */
export function pardonOldest(g: Game): void {
  const lostMap = scarOf(g).lost;
  let first: string | null = null;
  for (const [id, at] of lostMap) if (first === null || at < lostMap.get(first)!) first = id;
  if (first !== null) lostMap.delete(first);
}

export const fightable = (g: Game, z: ZoneDef, level: number = g.player.level): boolean => z.minLevel <= level && !lost(g, z, level);

/** The zone's recommended gear is within his reach (levels.ts `underGeared`): what `suggestZone` prefers among the zones he can fight in. */
export const geared = (g: Game, z: ZoneDef): boolean => !underGeared(g.gearScore(), z);

/** The hero died in a fight of the outing (of a trip's walk through `zone`): after `death.outingMax` of them the outing is over (the hearthstone's trip home) and the zone is lost to the planner (true when the cap was reached). */
export function noteOutingDeath(g: Game, zone: string = g.player.zone): boolean {
  // An order pending here counts its own deaths (saved with it: a reload keeps the count) and ends at the outing's third (issue #500).
  const o = g.player.mapOrder;
  const ordered = !!o && o.zone === g.player.zone;
  if (ordered && ++o.deaths >= Z.death.outingMax) endOrder(g, 'deaths');
  return noteSetback(g, zone, 1, tr('Tu es mort trop souvent ici : tu rentres, et tu iras ailleurs.'));
}

/** A retreat from a lost fight (#573) weighs `retreat.deathWeight` of a death toward the same cap; an order's count stays its deaths alone. */
export function noteOutingRetreat(g: Game, zone: string = g.player.zone): boolean {
  return noteSetback(g, zone, Z.retreat.deathWeight, tr('Tu as trop souvent battu en retraite ici : tu rentres, et tu iras ailleurs.'));
}

function noteSetback(g: Game, zone: string, w: number, line: string): boolean {
  const s = scarOf(g);
  // On a route the deaths that count are those of the last `death.outingWindowMs` of game time: a route's outing lasts an hour or more where a rolled one lasted 10 to 20 minutes, the span the cap was sized on.
  const routed = g.zone.routeTrack !== null && g.zone.track === g.zone.routeTrack;
  if (routed) {
    s.at = s.at.filter((x) => g.time - x.t < Z.death.outingWindowMs);
    s.outing = s.at.reduce((n, x) => n + x.w, 0);
    s.at.push({ t: g.time, w });
  }
  const before = s.outing;
  s.outing += w;
  if (s.outing < Z.death.outingMax) return false;
  s.lost.set(zone, g.player.level);
  if (before < Z.death.outingMax) noteGuard(g, 'guardDeaths');
  if (g.zone.hearth) return true;
  g.zone.hearth = true;
  g.say(line, 'orange');
  g.touch('tracker');
  return true;
}

/**
 * A new outing: its deaths are counted from zero, and the one that ended is judged: `outing.dryMax` outings in a row in the same zone that gained no experience at all (no kill that paid, no quest handed in) are a
 * stall, whatever work the planner still sees there (a quest held that cannot be worked where it is listed, a zone gone grey under him): the zone is lost to the planner like the one he died out of. The loop never
 * holds him in a state that pays nothing (a trace of the planner: 48 hours at level 27 killing grey monsters in Darkshore for a quest he could not work there). A hero at the cap earns none and is not judged.
 */
export function startOuting(g: Game): void {
  const s = scarOf(g);
  s.outing = 0;
  s.at = [];
  const progress = g.player.level + g.player.xp;
  const zone = g.player.zone;
  if (zone !== s.zone || g.player.level >= CONFIG.levels.max || progress > s.progress + 1e-9) s.dry = 0;
  else if (++s.dry >= Z.outing.dryMax) {
    s.lost.set(zone, g.player.level);
    noteGuard(g, 'guardDry');
    s.dry = 0;
  }
  s.zone = zone;
  s.progress = progress;
}

/**
 * Is the quest work for the hero now: the zone that lists it (where its goals stand, the census of step 1) is the one he stands in or one he can fight in. A giver in the Town of a zone he cannot fight in does not
 * hand him a quest he could not work: it would sit in the log, taken and never worked.
 */
export function workable(g: Game, def: QuestDef, here: ZoneDef): boolean {
  const z = listedZone(g, def) ?? here;
  // (The zone he stands in is where he works, whatever the planner thought of it: it may be the fallback of a hero whose gear reaches no zone, and he still needs the quests there.)
  if (z.id === here.id) return true;
  if (!fightable(g, z)) return false;
  // A quest worked in another zone than the giver's is taken only for the zone that is the planner's next best: it adds to that zone's plan and to no other's (carried for hours otherwise).
  const next = g.zone.lastPlan?.ranked.find((c) => c.zone.id !== here.id);
  return next?.zone.id === z.id;
}
