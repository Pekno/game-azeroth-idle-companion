import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { xpToLevel } from '../scale.ts';
import { money } from '../text.ts';
import type { InnWhy, OutingEnd } from './types.ts';

/*
 * The outing's summary (#481, step 8): what it began with, and at its end (`startInn`) the `outingEnd` event and the chat line that say what it did against
 * its goal. Nothing here draws from a stream, and nothing is saved.
 */

/** XP points from level 1 to where the hero stands (player.xp is the fraction of the level). */
export function xpTotal(level: number, xp: number): number {
  let s = 0;
  for (let l = 1; l < level; l++) s += xpToLevel(l);
  return s + (level < CONFIG.levels.max ? xp * xpToLevel(level) : 0);
}

const raresKilled = (g: Game): number => Object.values(g.player.rares).reduce((s, n) => s + n, 0);

/** A new outing's start: the clock, the XP, the gold and the tallies; `dry` when its route is only a grind with the goal « Quêtes » (the log has nothing to work). */
export function beginSum(g: Game): void {
  const z = g.zone;
  const p = g.player;
  z.sum = {
    goal: { ...p.outingGoal },
    t: g.time,
    xp: xpTotal(p.level, p.xp),
    gold: p.gold,
    handedIn: z.tally.handedIn,
    rares: raresKilled(g),
    gathers: 0,
    roads: { n: 0, good: 0, xp: 0 },
    loot: [],
    dry: p.outingGoal.kind === 'quests' && z.track.length > 0 && z.track.every((n) => n.grind),
  };
}

const GOAL_NAME = { quests: 'Quêtes', hunt: 'Chasser', gather: 'Récolter', track: 'Traquer' } as const;
const REASON = { goal: 'objectif atteint', full: 'sacs pleins', out: 'provisions épuisées', worn: 'équipement usé', hearth: 'pierre de foyer', stuck: 'itinéraire bloqué', dry: 'rien à faire au journal' } as const;
export const outingEndText = (why: OutingEnd): string => REASON[why];

/** The outing ends (called as the way home is chosen, once an outing): the reason from how it was called, the facts against the goal said and emitted. */
export function endSum(g: Game, how: InnWhy): void {
  const z = g.zone;
  const s = z.sum;
  if (!s) return;
  z.sum = null;
  const p = g.player;
  const why: OutingEnd = how === 'end' ? (z.stuck ? 'stuck' : s.dry ? 'dry' : 'goal') : how;
  const fell = z.stuck ? 'stuck' : s.dry ? 'dry' : null;
  const met = {
    handedIn: z.tally.handedIn - s.handedIn,
    inLog: z.log.filter((t) => !t.done).length,
    // (the monsters met and fought: not the resource nodes the walk met, #499, nor what he went around)
    fights: z.track.slice(0, z.outing).filter((n) => n.met && n.kind === 'fight' && !n.failed && !n.around).length,
    gathers: s.gathers,
    rares: raresKilled(g) - s.rares,
  };
  const ms = Math.max(0, g.time - s.t);
  const xp = Math.max(0, Math.round(xpTotal(p.level, p.xp) - s.xp));
  const gold = Math.max(0, p.gold - s.gold);
  const bits = [
    s.goal.kind === 'quests' ? `${met.handedIn} quête${met.handedIn > 1 ? 's' : ''} rendue${met.handedIn > 1 ? 's' : ''}, ${met.inLog} en cours` : '',
    met.fights ? `${met.fights} combat${met.fights > 1 ? 's' : ''} en chemin` : '',
    met.gathers ? `${met.gathers} récolte${met.gathers > 1 ? 's' : ''}` : '',
    met.rares ? `${met.rares} rare${met.rares > 1 ? 's' : ''}` : '',
    s.roads.n ? `${s.roads.n} choix sur la route` : '',
    `${Math.round(ms / 60_000)} min`,
    `${xp} XP`,
    money(gold),
  ].filter(Boolean);
  g.say(`Sortie « ${GOAL_NAME[s.goal.kind]} » finie (${REASON[why]}) : ${bits.join(' · ')}.`, 'faint');
  g.emit({ type: 'outingEnd', goal: s.goal, why, fell, met, ms, xp, gold, loot: s.loot, roads: { ...s.roads } });
}
