import type { BattlegroundDef, PvpSide } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { canPlay, racesOfSide } from '../hero.ts';
import { personRank } from '../honor.ts';
import { pickName } from '../members.ts';
import { ME } from '../player.ts';
import type { Rng } from '../rng.ts';
import type { ClassId, Gender } from '../types.ts';
import type { BgPlayer } from './types.ts';

/*
 * The two teams of a match (CONFIG.bg): the hero's side is the hero, the guild members who come and strangers; the other side is strangers.
 * Every draw is on the stream the caller passes (game.rng.bg). A stranger is made as a road enemy is (sim/pvp.ts rollPvp), of his own side's races and classes.
 */

const B = CONFIG.bg;

/** The index of the bracket a level plays in (the last one for a level above them all). */
export function bracketOf(level: number): number {
  const i = B.brackets.findIndex(([lo, hi]) => level >= lo && level <= hi);
  return i >= 0 ? i : level < B.brackets[0]![0] ? 0 : B.brackets.length - 1;
}

/** The levels a match of a battleground is played in, and the share of its strangers who are twinks. */
export interface Bracket { lo: number; hi: number; twink: number }

/** The bracket a hero of `level` plays `def` in: Alterac Valley has its own (`av.bracket`, no twink), the others the level's of `CONFIG.bg.brackets`. */
export function bracketFor(def: BattlegroundDef | undefined, level: number): Bracket {
  if (def?.av) return { lo: B.av.bracket[0], hi: B.av.bracket[1], twink: 0 };
  const i = bracketOf(level);
  const [lo, hi] = B.brackets[i]!;
  return { lo, hi, twink: B.twink.share[i] ?? 0 };
}

/** A guild member who comes to the match (the caller picks them: sim/bg/queue.ts). */
export interface GuildSeat {
  name: string;
  race: string;
  cls: ClassId;
  gender: Gender;
  role: 'dps' | 'heal';
  level: number;
}

const blank = (e: Omit<BgPlayer, 'hp' | 'mana' | 'place' | 'to' | 'arriveAt' | 'state' | 'path' | 'target' | 'pickedAt' | 'kills' | 'deaths' | 'feats'>): BgPlayer =>
  ({ ...e, hp: 100, mana: 100, place: '', to: null, path: [], arriveAt: 0, state: 'prep', target: null, pickedAt: 0, kills: 0, deaths: 0, feats: [0, 0] });

/**
 * One stranger of `team` in a bracket, with `role` (default: a healer at `stranger.healer` odds): a class of a role that his side can play,
 * a race that can play it, a level drawn in the bracket (weights rising linearly from the bottom's to the top's), the road's gear score
 * (a rank's more at 60, capped by CONFIG.gear.mate.kMax); a twink, at the bracket's share, is at its top level with `twink.gs`.
 * `used`: the names taken; the new one is added.
 */
export function rollStranger(g: Game, r: Rng, team: PvpSide, bracket: Bracket, used: Set<string>, role?: 'dps' | 'heal'): BgPlayer {
  const content = g.content;
  const { lo, hi } = bracket;
  const races = racesOfSide(content, team);
  const rl: 'dps' | 'heal' = role ?? (r.chance(B.stranger.healer) ? 'heal' : 'dps');
  const classes = content.roleClasses[rl].filter((c) => races.some((x) => canPlay(content, x.id, c)));
  const cls = r.pick(classes);
  const race = r.pick(races.filter((x) => canPlay(content, x.id, cls))).id;
  const gender: Gender = r.chance(0.5) ? 'f' : 'm';
  const twink = lo < hi && r.chance(bracket.twink);
  const [w0, w1] = B.stranger.levelWeight;
  const level = twink ? hi : r.weighted(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), (l) => (hi === lo ? 1 : w0 + ((w1 - w0) * (l - lo)) / (hi - lo)));
  const name = pickName(g, used);
  used.add(name);
  const gs = twink ? B.twink.gs : Math.min(CONFIG.gear.mate.kMax, CONFIG.pvp.gs + (level >= CONFIG.levels.max ? B.stranger.rankGs * personRank(name, level) : 0));
  return blank({ name, race, cls, gender, role: rl, level, gs, team, slot: 0, ...(twink ? { twink: true as const } : {}) });
}

/**
 * The two teams of a match of `def`: [the hero's side, the other], `def.maxPlayers` each. The hero (`me`), then the guild members given,
 * then strangers; the other side all strangers. A side with no healer turns its last stranger into one. No name twice.
 */
export function rollTeams(g: Game, r: Rng, def: BattlegroundDef, guildMates: readonly GuildSeat[] = []): [BgPlayer[], BgPlayer[]] {
  const mine = g.hero.race.faction as PvpSide;
  const theirs: PvpSide = mine === 'alliance' ? 'horde' : 'alliance';
  const bracket = bracketFor(def, g.player.level);
  const used = new Set<string>([ME, g.player.name]);
  const home: BgPlayer[] = [blank({ name: g.player.name, race: g.player.race, cls: g.player.cls, gender: g.player.gender, role: g.player.role === 'heal' ? 'heal' : 'dps', level: g.player.level, team: mine, slot: 0, me: true })];
  for (const m of guildMates) {
    if (home.length >= def.maxPlayers) break;
    used.add(m.name);
    home.push(blank({ ...m, team: mine, slot: home.length, guild: true }));
  }
  const fill = (team: PvpSide, list: BgPlayer[]): BgPlayer[] => {
    const firstStranger = list.length;
    while (list.length < def.maxPlayers) list.push({ ...rollStranger(g, r, team, bracket, used), slot: list.length });
    if (!list.some((p) => p.role === 'heal') && list.length > firstStranger) {
      const slot = list.length - 1;
      used.delete(list[slot]!.name);
      list[slot] = { ...rollStranger(g, r, team, bracket, used, 'heal'), slot };
    }
    return list;
  };
  return [fill(mine, home), fill(theirs, [])];
}
