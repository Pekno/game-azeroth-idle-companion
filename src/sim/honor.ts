import { tr } from '../i18n/index.ts';
import type { Content } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { heroSide } from './loot-conditions.ts';
import { fnv1a } from './rng.ts';
import { weeksSince } from './rivals.ts';
import { thousands } from './text.ts';
import type { Player } from './types.ts';

/*
 * Honor (issue #239): the pure formulas, from CMaNGOS's MaNGOS::Honor (the numbers and where each was read: config/honor.ts).
 * `settleWeek` is the one function that reads a Game: the weekly settle the `week` command runs.
 */

const H = CONFIG.honor;
/** The Marks of Honor of the world's battlegrounds, per content: never junk for the bag (sim/player.ts isJunk). */
const MARKS = new WeakMap<object, ReadonlySet<string>>();
export function isMark(content: Content, id: string | undefined): boolean {
  if (!id) return false;
  let set = MARKS.get(content);
  if (!set) {
    set = new Set((content.pvp?.battlegrounds ?? []).map((b) => b.mark));
    MARKS.set(content, set);
  }
  return set.has(id);
}

const unit = (s: string): number => fnv1a(s) / 2 ** 32;

/** The honor of a kill (HonorableKillPoints): the killer's and the victim's levels, the victim's rank (0 none), the group's size; whole, at least 1. */
export function killHonor(killer: number, victim: number, victimRank: number, groupSize: number): number {
  const k = H.kill;
  const raw = Math.trunc(
    k.fresh * k.perFactor * (killer + (victimRank * k.rankStep + k.flat)) * (1 + k.rankRatioStep * k.diffHonor) * (victim / killer),
  );
  return Math.max(1, Math.floor(Math.min(raw, k.cap) / Math.max(1, groupSize)));
}

/**
 * The rank points a week's honor earns against the realm's `floors` (the honor at each of the 14 breakpoints, lowest first; Classic's
 * CalculateRpEarning): 0 to the first breakpoint's rank points under the first floor, interpolated between two, the top's above the last.
 */
export function rpEarned(points: number, floors: readonly number[]): number {
  const b = H.brackets;
  if (points < floors[0]!) return floors[0]! > 0 ? (b[0]!.rp * Math.max(0, points)) / floors[0]! : 0;
  let k = 0;
  while (k < b.length - 1 && floors[k + 1]! <= points) k++;
  if (k === b.length - 1) return b[k]!.rp;
  const lo = floors[k]!;
  const hi = floors[k + 1]!;
  return b[k]!.rp + ((b[k + 1]!.rp - b[k]!.rp) * (points - lo)) / (hi - lo);
}

/** What the week takes off the rank points `rp` (CalculateRpDecay): 20 %, rounded. */
export const decayOf = (rp: number): number => Math.floor(H.decay.share * rp + 0.5);

/** The rank points after a week that earned `earned`: the delta is earned − decay, a loss is halved and at most `decay.floor`, never under 0; whole. */
export function settleRp(rp: number, earned: number): number {
  let delta = earned - decayOf(rp);
  if (delta < 0) delta *= H.decay.loss;
  if (delta < -H.decay.floor) delta = -H.decay.floor;
  return Math.max(0, Math.round(rp + delta));
}

/** The rank (0 none, 1 to 14) the rank points give (CalculateHonorRank). */
export function rankOfRp(rp: number): number {
  let rank = 0;
  for (let i = 0; i < H.ranks.length; i++) if (rp >= H.ranks[i]!.min) rank = i + 1;
  return rank;
}

/** The rank (0 none, 1 to 14) a person met in the world holds, from their name's hash against `people.share`, capped by their level. No stream, nothing saved. */
export function personRank(name: string, level: number): number {
  const P = H.people;
  const cap = level < P.capFrom ? 0 : Math.floor((level - P.capFrom) / P.capEvery) + 1;
  if (cap <= 0) return 0;
  const u = unit(`${name}:honor`);
  let acc = 0;
  for (let i = 0; i < P.share.length; i++) {
    acc += P.share[i]!;
    if (u < acc) return Math.min(i + 1, cap);
  }
  return 0;
}

/** The title of a rank on a side (Classic's English name), `''` for no rank. */
export function rankTitle(side: 'alliance' | 'horde', rank: number): string {
  const r = H.ranks[rank - 1];
  return r ? r[side] : '';
}

/** A name with its rank's title before it (« Sergeant Pekno »), the bare name at rank 0. */
export function titled(side: 'alliance' | 'horde', rank: number, name: string): string {
  const t = rankTitle(side, rank);
  return t ? `${t} ${name}` : name;
}

/** The hero's rank: the rank points' own, at least 1 once they hold any or last week was ranked. */
export function heroRank(player: Pick<Player, 'honor'>): number {
  const h = player.honor;
  const r = rankOfRp(h.rp);
  if (r === 0 && (h.rp > 0 || (h.last !== null && h.last.kills >= H.minKills))) return 1;
  return r;
}

/** The realm's honor floors (the 14 breakpoints, lowest first) of a side's week: each × a hash jitter of the week, kept strictly increasing. */
export function realmFloors(side: 'alliance' | 'horde', weekId: string): number[] {
  const [lo, span] = H.realm.jitter;
  const out: number[] = [];
  H.realm.floors.forEach((f, k) => {
    const v = Math.round(f * (lo + span * unit(`realm:${side}:${weekId}:${k}`)));
    out.push(k === 0 ? v : Math.max(v, out[k - 1]! + 1));
  });
  return out;
}

/** A week's standing: the bracket reached (1 to 14, 0 unranked), the place among `realm.size` (0 unranked) and the rank points earned. */
export function weekResult(
  side: 'alliance' | 'horde',
  weekId: string,
  kills: number,
  points: number,
): { bracket: number; standing: number; earned: number } {
  if (kills < H.minKills) return { bracket: 0, standing: 0, earned: 0 };
  const floors = realmFloors(side, weekId);
  const b = H.brackets;
  let k = 0;
  while (k < b.length - 1 && floors[k + 1]! <= points) k++;
  let share: number;
  if (points < floors[0]!) share = 1;
  else if (k === b.length - 1) share = b[k]!.share;
  else share = b[k]!.share + ((b[k + 1]!.share - b[k]!.share) * (points - floors[k]!)) / (floors[k + 1]! - floors[k]!);
  return {
    bracket: points < floors[0]! ? 1 : k + 1,
    standing: Math.min(H.realm.size, Math.max(1, Math.floor(share * H.realm.size + 0.5))),
    earned: rpEarned(points, floors),
  };
}

/**
 * The weekly settle (the `week` command): `weekId` is the game's week (the raid lockout's, an ISO week or the headless number). The first id
 * a hero sees is only taken; an id that is not later (or of another format) changes nothing. Later by n ≥ 1 weeks: the saved week is
 * ranked against the realm and settled into the rank points, written to `last`, then the n − 1 weeks after it, which earned nothing, only
 * decay. Returns the chat lines it said.
 */
export function settleWeek(g: Game, weekId: string): string[] {
  const id = String(weekId).trim().slice(0, 40);
  const h = g.player.honor;
  if (!id) return [];
  if (h.week === '') {
    h.week = id;
    g.touch('honor', 'save');
    return [];
  }
  const n = weeksSince(h.week, id);
  if (n < 1) return [];
  const side = heroSide(g);
  const said: string[] = [];
  const say = (t: string): void => {
    said.push(t);
    g.say(t, 'gold');
  };
  const was = heroRank(g.player);
  const res = weekResult(side, h.week, h.kills, h.points);
  const before = h.rp;
  h.rp = settleRp(before, res.earned);
  const decay = decayOf(before);
  h.last = { week: h.week, kills: h.kills, points: h.points, standing: res.standing, earned: Math.round(res.earned), decay, was };
  const now = heroRank(g.player);
  h.best = Math.max(h.best, now);
  if (res.standing > 0) {
    say(tr`Semaine terminée : ${thousands(h.points)} honneur, ${thousands(res.standing)}e du royaume.`);
  } else if (h.kills > 0) {
    say(tr`Pas assez de victoires honorables (${h.kills}/${H.minKills}) : aucun classement.`);
  }
  if (now > was) say(tr`Tu es maintenant ${rankTitle(side, now)}.`);
  else if (now < was) say(now > 0 ? tr`Tu redescends : ${rankTitle(side, now)}.` : tr('Tu redescends : tu perds ton grade.'));
  else if (now > 0 && res.standing > 0) say(tr`Tu restes ${rankTitle(side, now)}.`);
  let lost = 0;
  for (let k = 1; k < n && h.rp > 0; k++) {
    const next = settleRp(h.rp, 0);
    lost += h.rp - next;
    h.rp = next;
  }
  if (n > 1 && lost > 0) {
    say(tr`${n - 1} semaine${n > 2 ? 's' : ''} sans combattre : −${thousands(lost)} points de grade.`);
    const after = heroRank(g.player);
    if (after < now) say(after > 0 ? tr`Tu redescends : ${rankTitle(side, after)}.` : tr('Tu redescends : tu perds ton grade.'));
  }
  h.kills = 0;
  h.points = 0;
  h.week = id;
  g.touch('honor', 'save', 'hud');
  return said;
}

/** The lowest rank a world item asks (`content.pvp.rankGoods`, the dump's requiredhonorrank less 4), per content; 0 for an item no quartermaster sells. */
const ITEM_RANKS = new WeakMap<object, ReadonlyMap<string, number>>();
export function itemRank(content: Content, itemId: string | undefined): number {
  if (!itemId) return 0;
  let m = ITEM_RANKS.get(content);
  if (!m) {
    const built = new Map<string, number>();
    for (const rg of content.pvp?.rankGoods ?? []) built.set(rg.item, Math.min(built.get(rg.item) ?? Infinity, rg.rank));
    ITEM_RANKS.set(content, (m = built));
  }
  return m.get(itemId) ?? 0;
}

/**
 * Whether the hero's rank lets them put the item on: the CURRENT rank is asked at each equip (planner's recall of CMaNGOS's Player::CanUseItem, not re-read
 * from the source: if it asks the highest rank, compare with `player.honor.best` instead). A piece already worn is never taken off by a lost rank.
 */
export const rankAllows = (g: Pick<Game, 'content' | 'player'>, it: { id?: string }): boolean => heroRank(g.player) >= itemRank(g.content, it.id);
