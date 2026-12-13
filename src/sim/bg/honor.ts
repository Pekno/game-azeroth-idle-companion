import { checkAch } from '../achievements.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { killHonor, personRank } from '../honor.ts';
import { honorable } from '../pvp.ts';
import { stat } from '../stats.ts';
import type { BgFight, BgPlayer, Match } from './types.ts';

/*
 * The hero's honor in a match: a kill in the fight he is seated in pays what the road's kill does (killHonor, shared by his allies seated and
 * alive there), a tenth less for each time his fights already killed that victim in this match; and each `honor.everyScore` resources of
 * his side pay one more share. A kill elsewhere on the map pays nothing.
 */

const H = CONFIG.bg.honor;

/**
 * The hero's player when he is alive and seated in `bf`. His unit must be alive there too (a fight still being built has no combat yet): a fight he fell in keeps him in its seats, and once the
 * graveyard wave raises him and he is seated in another fight (`state` is `fight` again), the old one is not his.
 */
export const heroSeated = (bf: BgFight): BgPlayer | undefined => {
  for (const [id, p] of bf.seats) if (p.me && p.state === 'fight' && (bf.combat?.units.get(id)?.alive ?? true)) return p;
  return undefined;
};

/** A player of the other side fell in `bf`: honor to the hero when he is seated there. */
export function killPaid(g: Game, match: Match, bf: BgFight, victim: BgPlayer): void {
  if (victim.team === match.hero || !heroSeated(bf)) return;
  const L = g.player.level;
  const times = match.kills[victim.name] ?? 0;
  match.kills[victim.name] = times + 1;
  if (!honorable(L, victim.level)) return;
  const allies = [...bf.seats.values()].filter((p) => p.team === match.hero && p.state === 'fight').length;
  const base = killHonor(L, victim.level, personRank(victim.name, victim.level), allies);
  const pts = Math.max(1, Math.floor(base * H.sameVictimK ** times));
  g.player.honor.kills += 1;
  g.player.honor.points += pts;
  match.honorKills++;
  match.honorPts += pts;
  stat(g, 'honorKills');
  g.touch('save', 'honor');
  checkAch(g, 'hk');
}

/** The resources' bonuses owed to the hero's side, paid. */
export function scorePaid(g: Game, match: Match): void {
  while (match.score[match.hero] >= (match.bonus + 1) * H.everyScore) {
    match.bonus++;
    const pts = killHonor(g.player.level, g.player.level, 0, 1);
    g.player.honor.points += pts;
    match.honorPts += pts;
    g.touch('save', 'honor');
  }
}

/** The win (Warsong Gulch): `warsong.winKills` kills' honor of his level, once at the end (mangos-classic `BattleGround::EndBattleGround`, `BG_WS_NORMAL_WIN_KILLS`, #272). */
export function winPaid(g: Game, match: Match): void {
  const pts = killHonor(g.player.level, g.player.level, 0, 1) * CONFIG.bg.warsong.winKills;
  g.player.honor.points += pts;
  match.honorPts += pts;
  g.touch('save', 'honor');
}

/** A flag captured by the hero's side (Warsong Gulch): `warsong.captureKills` kills' honor of his level (re-read from mangos-classic `BattleGroundWS`, #272). */
export function capturePaid(g: Game, match: Match): void {
  const pts = killHonor(g.player.level, g.player.level, 0, 1) * CONFIG.bg.warsong.captureKills;
  g.player.honor.points += pts;
  match.honorPts += pts;
  g.touch('save', 'honor');
}

/** `kills` kills' honor of the hero's level (the unit the core's Alterac Valley events are written in, `av.*Kills`), once per event; nothing for 0. */
export function killsPaid(g: Game, match: Match, kills: number): void {
  if (kills <= 0) return;
  const pts = killHonor(g.player.level, g.player.level, 0, 1) * kills;
  g.player.honor.points += pts;
  match.honorPts += pts;
  g.touch('save', 'honor');
}
