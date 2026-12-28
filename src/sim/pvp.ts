import { tr } from '../i18n/index.ts';
import type { ZoneDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { canPlay, enemyClasses, otherSide, racesOfSide } from './hero.ts';
import { grayLevel } from './levels.ts';
import { hashTags } from './mastery.ts';
import { pickName } from './members.ts';
import { rivalGuild } from './rivals.ts';
import { ME } from './player.ts';
import type { Rng } from './rng.ts';
import { clamp } from './text.ts';
import type { ClassId, Gender, Trait } from './types.ts';

/*
 * World PvP on the road (CONFIG.pvp): a free fight step of the outing track may be 1-3 players of the other faction, rolled
 * with the track on their own stream (game.rng.pvp: the zone stream, and so every own-territory track, is never touched).
 * This file holds the rules and the roll; zone.ts plays the step, combat-party.ts builds the enemies' units. It never
 * imports zone.ts.
 */

const P = CONFIG.pvp;

/** An enemy player of a PvP step, as rolled with the track and kept in the save. */
export interface PvpEnemy {
  name: string;
  /** A race id of the other faction. */
  race: string;
  cls: ClassId;
  gender: Gender;
  role: 'dps' | 'heal';
  level: number;
  /** Gear score as a share of a green doll's at their level (a ganker's); missing: CONFIG.pvp.gs. */
  gs?: number;
  /** The lone, much higher-level player of an enemy territory. */
  ganker?: true;
}

/** The guild of an enemy player, one of the other faction's (sim/rivals.ts), from what the track keeps of them. */
export const enemyGuild = (g: Game, e: PvpEnemy): string | undefined => rivalGuild(g.content, e.name, otherSide(g.content, g.hero.race.id), e.level);

/** The tags of an enemy player: the name's hash gives them (mastery.ts hashTags), like any stranger's new ones; nothing is saved. */
export const enemyTraits = (e: PvpEnemy): Trait[] => hashTags(e.name, []);

/** A zone, for the hero: their own faction's, the other's, or contested (ZoneDef.side missing). */
export type Territory = 'own' | 'enemy' | 'contested';

export function territory(g: Game, zd: ZoneDef): Territory {
  if (!zd.side) return 'contested';
  return zd.side === g.hero.race.faction ? 'own' : 'enemy';
}

/** Classic's label of a zone's territory, in French: it names the zone's own side and does not depend on the hero. */
export function territoryLabel(zd: ZoneDef): string {
  return zd.side === 'alliance' ? tr('(Alliance)') : zd.side === 'horde' ? tr('(Horde)') : tr('(Contesté)');
}

/** The chance that a free fight step of this zone is a PvP step: 0 in the hero's own territory and under CONFIG.pvp.minLevel. */
export function pvpChance(g: Game, zd: ZoneDef): number {
  if (g.player.level < P.minLevel) return 0;
  const t = territory(g, zd);
  return t === 'own' ? 0 : P.chance[t];
}

/** The enemy's « ?? » skull: from CONFIG.pvp.skullGap levels over the hero's (never above 50: the cap is 60). */
export const isSkull = (hero: number, level: number): boolean => level >= hero + P.skullGap;

/** An honorable kill: the enemy is not gray to the hero (Classic's rule: a gray player gives no honor). */
export const honorable = (hero: number, level: number): boolean => level > grayLevel(hero);

/** « de la Horde » / « de l’Alliance », for a faction id. */
export const deSide = (side: string): string => (side === 'horde' ? tr('de la Horde') : tr('de l’Alliance'));

/** « la Horde » / « l’Alliance ». */
export const sideName = (side: string): string => (side === 'horde' ? tr('la Horde') : tr('l’Alliance'));

/** The names nobody else may take: the enemies already rolled on the current track, plus `more` (the ones rolled this call). */
function trackNames(g: Game, more: Iterable<string>): Set<string> {
  const used = new Set<string>(more);
  g.zone?.track.forEach((n) => n.pvp?.forEach((e) => used.add(e.name)));
  return used;
}

/**
 * The enemies of one PvP step, every draw on `r` (game.rng.pvp). In an enemy territory a share of the steps is a ganker: one
 * player `ganker.levels` over the hero's (capped at 60, the levels the cap takes off becoming gear: `gsPerMissing` each, so a
 * 60 hero meets a raid-geared 60). Else 1-3 players around the hero's level (their count against the group's, one healer
 * among two or more at the `healer` odds), of classes the other faction can play, at a race that can play them.
 * `taken`: names already used by the steps rolled before this one (a track in the making).
 */
export function rollPvp(g: Game, r: Rng, taken: Iterable<string> = []): PvpEnemy[] {
  const L = g.player.level;
  const t = territory(g, g.zoneDef());
  const share = t === 'own' ? 0 : P.ganker.share[t];
  const used = trackNames(g, taken);
  const content = g.content;
  const side = otherSide(content, g.hero.race.id);
  const races = racesOfSide(content, side);
  const make = (role: 'dps' | 'heal', level: number, gs?: number, ganker?: true): PvpEnemy => {
    const cls = r.pick(enemyClasses(content, g.hero.race.id, content.roleClasses[role]));
    const race = r.pick(races.filter((x) => canPlay(content, x.id, cls))).id;
    const gender: Gender = r.chance(0.5) ? 'f' : 'm';
    const name = pickName(g, new Set([...used, ME, g.player.name]));
    used.add(name);
    const e: PvpEnemy = { name, race, cls, gender, role, level };
    if (gs !== undefined) e.gs = gs;
    if (ganker) e.ganker = true;
    return e;
  };
  if (share > 0 && r.chance(share)) {
    const [lo, hi] = P.ganker.levels;
    const gap = lo + r.int(hi - lo + 1);
    const level = Math.min(CONFIG.levels.max, L + gap);
    return [make('dps', level, P.ganker.gs + P.ganker.gsPerMissing * (gap - (level - L)), true)];
  }
  const members = Math.max(1, g.group.filter((m) => !m.pet).length);
  const off = r.weighted(P.size.offsets, (o) => o[1])[0];
  const n = clamp(members + off, 1, P.size.max);
  const healer = n >= 2 && r.chance(P.healer);
  const out: PvpEnemy[] = [];
  for (let i = 0; i < n; i++) {
    const [lo, hi] = P.spread;
    const level = clamp(L + lo + r.int(hi - lo + 1), 1, CONFIG.levels.max);
    out.push(make(healer && i === 0 ? 'heal' : 'dps', level));
  }
  return out;
}
