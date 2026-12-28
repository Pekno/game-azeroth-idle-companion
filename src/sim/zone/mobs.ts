import { tr } from '../../i18n/index.ts';
import type { Game } from '../game.ts';
import type { ZoneTask } from './types.ts';
import { lineMet, zoneMob } from './quests.ts';
import { isEliteRank, type MobDef, type QuestDef, type ZoneDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { grayLevel } from '../levels.ts';
import { questEntry } from '../quests.ts';
import { groupedFor } from '../quest-group.ts';
import { itemCount } from '../player.ts';
import { isRareRank, rareUp } from '../rares.ts';
import { foeCost } from '../road.ts';
import { Rng } from '../rng.ts';
import { type Player } from '../types.ts';
const Z = CONFIG.zone;
const W = CONFIG.levels.window;
const O = Z.objectives;

/** Levels away from the hero's (0 inside the range). */
/** The level a monster is met at by a hero: the hero's, held to the monster's range. */
export const meetLevel = (m: MobDef, hero: number): number => Math.min(m.level[1], Math.max(m.level[0], hero));

export const levelGap = (m: MobDef, hero: number): number => Math.max(m.level[0] - hero, hero - m.level[1], 0);

/**
 * The zone's monsters a hero of that level meets: those whose levels reach the hero's window. A hero the zone is gray to
 * (its top at their gray level or under: come back down to farm) meets its whole population up to the window's top, as
 * it spawns there (not the zone's odd high-level creature alone, a Ratchet Bruiser in Durotar). Normal monsters fall back
 * to the closest levels; elites don't (a red elite would never die). With the hero's player (`up`), a rare they killed
 * is left out while it is away (sim/rares.ts).
 */
export function eligibleMobs(zone: ZoneDef, hero: number, elite: boolean, up?: Pick<Player, 'rareBack'>): MobDef[] {
  const pool = zone.mobs.filter((m) => isEliteRank(m.rank) === elite && (!up || rareUp(up, m)));
  const farm = !elite && zone.maxLevel <= grayLevel(hero) ? pool.filter((m) => m.level[0] <= hero + W[1]) : [];
  if (farm.length) return farm;
  const near = pool.filter((m) => m.level[1] >= hero + W[0] && m.level[0] <= hero + W[1]);
  if (near.length || elite || !pool.length) return near;
  const best = Math.min(...pool.map((m) => levelGap(m, hero)));
  return pool.filter((m) => levelGap(m, hero) === best);
}

/** The levels a monster is met at: its range and, where they meet, the hero's window. */
export function meetRange(m: MobDef, hero: number): readonly [number, number] {
  const lo = Math.max(m.level[0], hero + W[0]);
  const hi = Math.min(m.level[1], hero + W[1]);
  return lo > hi ? m.level : [lo, hi];
}

/** This encounter's level, in its meeting range. */
export function rollLevel(r: Rng, m: MobDef, hero: number): number {
  const [lo, hi] = meetRange(m, hero);
  return lo + r.int(hi - lo + 1);
}

/**
 * How often a hero of that level meets a monster: its weight, × CONFIG.levels.near per level between the hero and
 * the levels it is met at (their mean). The hero meets their own level the most, a wide zone's bottom less. A monster
 * out of the hero's window (eligibleMobs' fallbacks) by its weight alone: as it spawns in the zone.
 */
export function encounterWeight(m: MobDef, hero: number): number {
  if (m.level[1] < hero + W[0] || m.level[0] > hero + W[1]) return m.weight ?? 1;
  const [lo, hi] = meetRange(m, hero);
  let k = 0;
  for (let l = lo; l <= hi; l++) k += CONFIG.levels.near ** Math.abs(l - hero);
  return ((m.weight ?? 1) * k) / (hi - lo + 1);
}

/**
 * The ordinary monster a hero of this level meets most in their zone (by encounterWeight, the first on a tie), and the
 * level it is met at that is nearest theirs: what road.ts prices a fight with (the estimate of what the gear holds).
 */
export function typicalFoe(g: Game): { mob: MobDef; level: number } {
  const L = g.player.level;
  const zd = g.zoneDef();
  const all = eligibleMobs(zd, L, false, g.player);
  const ordinary = all.filter((m) => !isRareRank(m.rank));
  const pool = ordinary.length ? ordinary : all.length ? all : zd.mobs;
  let best = pool[0];
  for (const m of pool) if (encounterWeight(m, L) > encounterWeight(best, L)) best = m;
  const [lo, hi] = meetRange(best, L);
  return { mob: best, level: Math.min(hi, Math.max(lo, L)) };
}

/**
 * The zone's rares (and rare elites) whose levels reach the hero's window: who a `rare` step (and a rare quest) can be;
 * with the hero's player (`up`), those up now (a rare killed is away for its respawn, sim/rares.ts). At the level cap,
 * every rare of the zone up to the window's top, however far under the hero (CONFIG.rare.capAll): its collection is all
 * of them.
 */
export function rareMobs(zone: ZoneDef, hero: number, up?: Pick<Player, 'rareBack'>): MobDef[] {
  const low = hero >= CONFIG.levels.max && CONFIG.rare.capAll ? -Infinity : hero + W[0];
  return zone.mobs.filter((m) => isRareRank(m.rank) && m.level[1] >= low && m.level[0] <= hero + W[1] && (!up || rareUp(up, m)));
}

/**
 * The monsters a quest still hunts: the targets (and credits) of its kill lines not done, the droppers of its loot lines not done,
 * those of them the zone holds and that are up now (a rare killed is away for its respawn: sim/rares.ts), a hidden creature never.
 * Empty: nothing to pull, the objective waits (noTarget).
 */
export function questTargets(g: Game, t: ZoneTask, zd: ZoneDef = g.zoneDef()): MobDef[] {
  const ids = new Set<string>();
  t.plan.goals.forEach((goal, i) => {
    if (lineMet(g, t, i)) return;
    if (goal.kind === 'kill') {
      ids.add(goal.target);
      for (const c of goal.credit ?? []) ids.add(c);
    } else if (goal.kind === 'loot') for (const f of goal.from) ids.add(f.mob);
  });
  return [...ids].flatMap((id) => {
    const m = zoneMob(zd, id);
    return m && !m.hidden && rareUp(g.player, m) ? [m] : [];
  });
}

/**
 * The monsters an ordinary pull draws among: the zone's monsters the hero's window reaches that are not skulls (the estimate prices them at most
 * `maxCost × skull`), else the cheapest of them alone (cheapest). The pull's own draw and the walk to it read the same list (walk.ts).
 */
export function pullPool(g: Game): MobDef[] {
  const L = g.player.level;
  const wild = eligibleMobs(g.zoneDef(), L, false, g.player);
  const fair = wild.filter((m) => foeCost(g, m.id, meetLevel(m, L)) <= O.maxCost * O.skull);
  return fair.length ? fair : cheapest(g, wild);
}

/** When every monster is a skull: the cheapest of them alone (the group doesn't pull the worst of a zone it can't fight; ties stay, in the zone's order). */
export function cheapest(g: Game, mobs: MobDef[]): MobDef[] {
  if (mobs.length < 2) return mobs;
  const L = g.player.level;
  const cost = mobs.map((m) => foeCost(g, m.id, meetLevel(m, L)));
  const low = Math.min(...cost);
  return mobs.filter((_, i) => cost[i] === low);
}

/** A monster the hero can't take on: the estimate prices a fight against it over CONFIG.zone.objectives.maxCost × `skull` (a « skull » for them). */
export const skullFoe = (g: Game, m: MobDef): boolean => foeCost(g, m.id, meetLevel(m, g.player.level)) > O.maxCost * O.skull;

/**
 * The monsters a quest not yet done hunts, before it is taken (what questTargets reads of a task): the targets (and credits) of its
 * kill lines and the droppers of its loot lines that its progress (Player.questGot, the bag) hasn't met, those the zone holds and
 * that are up now.
 */
export function questHunt(g: Game, zd: ZoneDef, def: QuestDef): MobDef[] {
  const p = g.player;
  const got = p.questGot[questEntry(def)];
  const ids = new Set<string>();
  (def.goals ?? []).forEach((goal, i) => {
    if (goal.kind === 'kill' && (got?.[i] ?? 0) < goal.count) {
      ids.add(goal.target);
      for (const c of goal.credit ?? []) ids.add(c);
    } else if (goal.kind === 'loot' && itemCount(p, goal.item) < goal.count) for (const f of goal.from) ids.add(f.mob);
  });
  return [...ids].flatMap((id) => {
    const m = zoneMob(zd, id);
    return m && !m.hidden && rareUp(p, m) ? [m] : [];
  });
}

/**
 * Why a quest isn't taken though the bag has room: every monster it hunts is a skull for the hero (skullFoe), so the group would
 * pull one it can't beat. A quest with some fair targets is taken (the pull picks those first: fightStart). Null: it can be taken.
 * It comes back by itself once the hero can (a level, better gear: the estimate moves), or once a group is called in for it.
 */
export function skullBlock(g: Game, def: QuestDef, zd: ZoneDef = g.zoneDef()): string | null {
  // A group called in for it (« Chercher un groupe », quest-group.ts) takes it on: the 2-death rule judges it from there.
  if (groupedFor(g, questEntry(def))) return null;
  const hunt = questHunt(g, zd, def);
  if (!hunt.length || hunt.some((m) => !skullFoe(g, m))) return null;
  return tr`${hunt[0].name} est trop fort pour toi : il faudrait un groupe.`;
}
