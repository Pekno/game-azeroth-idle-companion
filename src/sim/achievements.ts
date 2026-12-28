import { tr } from '../i18n/index.ts';
import { zoneById } from '../content/index.ts';
import type { AchCat, AchCrit, AchSub, AchievementDef, Content, MobDef } from '../content/types.ts';
import type { Game } from './game.ts';
import { raceById } from './hero.ts';
import { zoneRares } from './rares.ts';
import { factionById, reached } from './reputation.ts';
import { statOf } from './stats.ts';
import { zoneProgress } from './zone.ts';

/*
 * The achievements (the window « Hauts faits »): the world's list (World.achievements, WoW's from the client's tables plus
 * the ones the config makes), each earned once when its criterion is met. `progress` reads the criterion off the state
 * (pure, the window uses it too); the sim calls `checkAch(g, kind)` right after the counter of that kind changed, `earn`
 * stamps it with the game's clock (the `clock` command: the sim never reads the wall clock) and says it. A save that
 * already meets some gets them quietly at load (`initAchievements`, as WoW did in 3.0). Nothing here draws from a random
 * stream, and nothing earned changes the game: they are a record.
 */

export type AchKind = AchCrit['t'];

/** How far an achievement is: `done` of `of`, and for a list criterion each item with whether it is met. */
export interface AchProgress {
  done: number;
  of: number;
  crit?: Array<{ label: string; done: boolean }>;
}

interface Index {
  byId: Map<string, AchievementDef>;
  byKind: Map<AchKind, AchievementDef[]>;
  /** The achievements that list an id among their `meta` criterion. */
  metaOf: Map<string, AchievementDef[]>;
}

const INDEXES = new WeakMap<Content, Index>();

/** The indexes of a content's achievements (built once per content). */
export function achIndex(content: Content): Index {
  let ix = INDEXES.get(content);
  if (ix) return ix;
  ix = { byId: new Map(), byKind: new Map(), metaOf: new Map() };
  for (const a of content.achievements) {
    ix.byId.set(a.id, a);
    ix.byKind.set(a.crit.t, [...(ix.byKind.get(a.crit.t) ?? []), a]);
    if (a.crit.t === 'meta') for (const id of a.crit.of) ix.metaOf.set(id, [...(ix.metaOf.get(id) ?? []), a]);
  }
  INDEXES.set(content, ix);
  return ix;
}

/** Whether the hero's side sees it: no side, or the side of their race. */
export const visible = (g: Game, a: AchievementDef): boolean => !a.side || a.side === raceById(g.content, g.player.race)?.faction;

/** Earned, and when (the clock's stamp, 0 when unknown); undefined when not earned. */
export const earnedAt = (g: Game, a: AchievementDef): number | undefined => g.player.achievements[a.id];

export const isEarned = (g: Game, a: AchievementDef): boolean => a.id in g.player.achievements;

/** The quests done: the counted ones, or what the list of done quests says for a save from before the count. */
function questsDone(g: Game): number {
  return Math.max(statOf(g, 'questsDone'), g.player.questsDone.length);
}

const killed = (g: Game, m: MobDef): boolean => (g.player.rares[m.id] ?? 0) > 0;

/** The count of a plain criterion (`n` to reach). */
const counted = (done: number, n: number): AchProgress => ({ done: Math.min(done, n), of: n });

/** A list criterion: done is how many of its items are met. */
const listed = (crit: Array<{ label: string; done: boolean }>): AchProgress => ({ done: crit.filter((c) => c.done).length, of: crit.length, crit });

/** How far the hero is toward an achievement, off the state alone. */
export function progress(g: Game, a: AchievementDef): AchProgress {
  const p = g.player;
  const c = a.crit;
  switch (c.t) {
    case 'level':
      return counted(p.level, c.n);
    case 'gold':
      return counted(statOf(g, 'goldLooted'), c.n);
    case 'quests':
      return counted(questsDone(g), c.n);
    case 'hk':
      return counted(statOf(g, 'honorKills'), c.n);
    case 'profession':
      // The best skill among the hero's professions (sim/professions.ts).
      // (The crafts count too: sim/crafting.ts.)
      return counted(Math.max(0, ...Object.values(p.professions).map((v) => v.skill), ...Object.values(p.crafts).map((v) => v.skill)), c.n);
    case 'mount':
      return { done: p.mount >= c.tier ? 1 : 0, of: 1 };
    case 'tabard':
      return { done: p.tabard ? 1 : 0, of: 1 };
    case 'explore': {
      const zone = zoneById(g.content, c.zone);
      const seen = zone ? (p.explored[zone.id] ?? []) : [];
      return listed((zone?.areas ?? []).map((ar) => ({ label: ar.name, done: seen.includes(ar.id) })));
    }
    case 'lore':
      return listed(
        c.zones.flatMap((id) => {
          const zone = zoneById(g.content, id);
          if (!zone) return [];
          // The same predicate as the « all the zone's quests done » line (zone.ts questDone).
          const [done, all] = zoneProgress(g, zone);
          return [{ label: zone.name, done: all > 0 && done === all }];
        }),
      );
    case 'boss': {
      const insts = [...g.content.dungeons, ...g.content.raids];
      const several = new Set(c.of.map((b) => b.inst)).size > 1;
      return listed(
        c.of.flatMap(({ inst, boss }) => {
          const d = insts.find((x) => x.id === inst);
          const b = d?.bosses[boss];
          return d && b ? [{ label: several ? `${b.name} (${d.name})` : b.name, done: (p.bossKills[inst]?.[boss] ?? 0) > 0 }] : [];
        }),
      );
    }
    case 'exalted':
      return counted(Object.keys(g.content.reputations).filter((id) => reached(g, id, 'exalte')).length, c.n);
    case 'exaltedWith':
      return listed(c.factions.map((id) => ({ label: factionById(g, id)?.name ?? id, done: reached(g, id, 'exalte') })));
    case 'rares': {
      // The zone's rare collection (rares.ts): every rare it lists, one line each, done exactly when the collection is.
      const zone = zoneById(g.content, c.zone);
      return listed((zone ? zoneRares(zone) : []).map((m) => ({ label: m.name, done: killed(g, m) })));
    }
    case 'rare': {
      const crit = c.zones.flatMap((id) => {
        const zone = zoneById(g.content, id);
        return zone ? [{ label: zone.name, done: zoneRares(zone).some((m) => killed(g, m)) }] : [];
      });
      return { done: crit.some((x) => x.done) ? 1 : 0, of: 1, crit };
    }
    case 'meta':
      return listed(
        c.of.flatMap((id) => {
          const m = achIndex(g.content).byId.get(id);
          return m ? [{ label: m.title, done: isEarned(g, m) }] : [];
        }),
      );
  }
}

/** The criterion is met (a list criterion with nothing to meet, a zone without rares, is never). */
export function complete(g: Game, a: AchievementDef): boolean {
  const pr = progress(g, a);
  return pr.of > 0 && pr.done >= pr.of;
}

/**
 * Earns an achievement (once): its stamp, then, unless `silent` (the retro grant at load), the chat line (gold, a
 * highlight of the offline report) and the event; then the metas that list it are checked.
 */
export function earn(g: Game, a: AchievementDef, silent = false): void {
  const p = g.player;
  if (isEarned(g, a)) return;
  p.achievements[a.id] = g.clock;
  if (!silent) {
    g.say(tr`${p.name} a accompli le haut fait [${a.title}] !`, 'gold', undefined, 'ach', a.id);
    g.emit({ type: 'achievement', id: a.id });
  }
  g.touch('achievements', 'save');
  for (const m of achIndex(g.content).metaOf.get(a.id) ?? []) if (visible(g, m) && !isEarned(g, m) && complete(g, m)) earn(g, m, silent);
}

/** Whether an achievement of a list criterion concerns the zone or faction `at` (the others can't have moved). */
function concerns(a: AchievementDef, at: string): boolean {
  const c = a.crit;
  switch (c.t) {
    case 'explore':
    case 'rares':
      return c.zone === at;
    case 'lore':
    case 'rare':
      return c.zones.includes(at);
    case 'exaltedWith':
      return c.factions.includes(at);
    default:
      return true;
  }
}

/** The counter of `kind` just changed (`at`: the zone or faction it changed for): earns what it completes. */
export function checkAch(g: Game, kind: AchKind, at?: string): void {
  for (const a of achIndex(g.content).byKind.get(kind) ?? []) {
    if (isEarned(g, a) || !visible(g, a) || (at && !concerns(a, at)) || !complete(g, a)) continue;
    earn(g, a);
  }
}

/** At load: everything the save already meets, earned quietly (stamp 0, no chat line, no event). A new hero gets nothing. */
export function initAchievements(g: Game): void {
  const all = g.content.achievements;
  for (const a of all) if (a.crit.t !== 'meta' && !isEarned(g, a) && visible(g, a) && complete(g, a)) earn(g, a, true);
  for (const a of all) if (a.crit.t === 'meta' && !isEarned(g, a) && visible(g, a) && complete(g, a)) earn(g, a, true);
}

/* ---------- what the window lists ---------- */

/** The achievements the hero sees, in the window's order (all of them, or one category / continent). */
export function visibleAch(g: Game, cat?: AchCat, sub?: AchSub): AchievementDef[] {
  return g.content.achievements.filter((a) => visible(g, a) && (!cat || a.cat === cat) && (!sub || a.sub === sub)).sort((a, b) => a.order - b.order);
}

/**
 * A list as the window shows it: a series (`after` chains: Level 10, 20, 30…) shows what is earned plus the next one;
 * one that follows nothing, or an achievement the hero doesn't see, stands first.
 */
export function seriesShown(g: Game, list: readonly AchievementDef[]): AchievementDef[] {
  const ix = achIndex(g.content);
  return list.filter((a) => {
    if (isEarned(g, a) || !a.after) return true;
    const prev = ix.byId.get(a.after);
    return !prev || !visible(g, prev) || isEarned(g, prev);
  });
}

/** The points earned and possible (the achievements the hero sees). */
export function achPoints(g: Game): { earned: number; total: number } {
  let earned = 0;
  let total = 0;
  for (const a of visibleAch(g)) {
    total += a.points;
    if (isEarned(g, a)) earned += a.points;
  }
  return { earned, total };
}

/** The `n` most recently earned (by stamp; the same stamp, the later earned first), newest first. */
export function recentAch(g: Game, n: number): AchievementDef[] {
  const ix = achIndex(g.content);
  return Object.entries(g.player.achievements)
    .map(([id, at], i) => ({ a: ix.byId.get(id), at, i }))
    .filter((x): x is { a: AchievementDef; at: number; i: number } => !!x.a && visible(g, x.a))
    .sort((x, y) => y.at - x.at || y.i - x.i)
    .slice(0, n)
    .map((x) => x.a);
}

/** Earned and possible in a category (and continent), the achievements the hero sees. */
export function achCounts(g: Game, cat?: AchCat, sub?: AchSub): { earned: number; total: number } {
  const list = visibleAch(g, cat, sub);
  return { earned: list.filter((a) => isEarned(g, a)).length, total: list.length };
}
