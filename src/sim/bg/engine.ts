import type { BattlegroundDef, PvpSide } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { matePvpMastery } from '../mastery.ts';
import { Rng } from '../rng.ts';
import { fightsStep, graveyardFor, heroFightStep, wavesStep } from './fights.ts';
import { placesOf, travelMs } from './map.ts';
import type { BgPlace, BgPlayer, BgRules, Match, MatchView } from './types.ts';

/*
 * The battleground engine: knows no battleground. A match is teams on a map of places; the engine runs its clock (the preparation, the
 * gates), the walking and each player's choice of an objective; the rules module (BgRules) holds the bases, the score and what a good
 * move is. Every draw is on `match.rng`, never on the game's streams.
 */

const B = CONFIG.bg;

/** A match of `def` under `rules` between two teams ([the hero's side, the other]; a match of two stranger teams is valid): the players wait at their starts. */
export function createMatch(g: Game, def: BattlegroundDef, rules: BgRules, seed: number, teams: readonly [BgPlayer[], BgPlayer[]]): Match {
  void g;
  const places = placesOf(def);
  const players = teams.flat().map((p) => ({ ...p }));
  for (const p of players) Object.assign(p, { place: `start:${p.team}`, to: null, arriveAt: 0, state: 'prep', target: null, pickedAt: 0, hp: 100, mana: 100, kills: 0, deaths: 0, assaults: 0, defends: 0 });
  const match: Match = {
    def, rules, rng: new Rng(seed), time: 0, acc: 0, open: false, places, players, bases: {},
    ticks: { alliance: 0, horde: 0 }, score: { alliance: 0, horde: 0 }, hero: teams[0][0]?.team ?? 'alliance', winner: null, dirty: false, stalemates: 0, fights: [], fightsMade: 0, openedAt: 0, order: null, kills: {}, bonus: 0, repTicks: 0, honorPts: 0, honorKills: 0, near: { alliance: false, horde: false },
  };
  rules.setup(match);
  return match;
}

export const placeOf = (match: Match, id: string): BgPlace => {
  const p = match.places.find((x) => x.id === id);
  if (!p) throw new Error(`bg: no place ${id}`);
  return p;
};

/** Sends an idle player to `to` (stays when there already). */
export function orderTo(match: Match, p: BgPlayer, to: string): void {
  p.target = to;
  p.pickedAt = match.time;
  if (to === p.place) return;
  p.state = 'walk';
  p.to = to;
  p.arriveAt = match.time + travelMs(placeOf(match, p.place), placeOf(match, to), p.level);
}

/** The living players of `side` standing at `place` (not walking). */
export const standing = (match: Match, place: string, side?: PvpSide): BgPlayer[] =>
  match.players.filter((p) => p.place === place && (p.state === 'idle' || p.state === 'fight') && (!side || p.team === side));

/** The naive move: the nearest place where both sides stand, else the base most of his side walks to (the nearest on a tie). */
function naiveMove(match: Match, p: BgPlayer): string {
  const from = placeOf(match, p.place);
  const near = (id: string) => travelMs(from, placeOf(match, id), p.level);
  const both = match.places.filter((pl) => pl.id !== p.place && standing(match, pl.id, 'alliance').length > 0 && standing(match, pl.id, 'horde').length > 0);
  if (both.length) return both.reduce((a, b) => (near(b.id) < near(a.id) ? b : a)).id;
  const bases = match.places.filter((pl) => pl.kind === 'base');
  const walking = (id: string) => match.players.filter((o) => o.team === p.team && o !== p && (o.to ?? o.target) === id).length;
  return bases.reduce((a, b) => (walking(b.id) > walking(a.id) || (walking(b.id) === walking(a.id) && near(b.id) < near(a.id)) ? b : a)).id;
}

/** A player picks an objective: the rules' good move at his PvP Maîtrise's odds, else the naive one. */
function pickTarget(g: Game, match: Match, p: BgPlayer): void {
  // The hero's standing order replaces his own pick.
  if (p.me && match.order) return orderTo(match, p, match.order.place);
  const skill = matePvpMastery(g, p);
  const to = match.rng.chance(skill / 100) ? match.rules.goodMove(match, p) : naiveMove(match, p);
  orderTo(match, p, to);
}

/** One step of the map (`stepMs` of match time). */
function mapStep(g: Game, match: Match): void {
  match.time += B.stepMs;
  if (!match.open) {
    if (match.time < B.prepMs) return;
    match.open = true;
    match.openedAt = match.time;
    for (const p of match.players) if (p.state === 'prep') p.state = 'idle';
    g.emit({ type: 'bgGates', bg: match.def.id });
  }
  for (const p of match.players) {
    if (p.state === 'walk' && match.time >= p.arriveAt) {
      p.place = p.to!;
      p.to = null;
      p.state = 'idle';
      p.target = null; // arrived: to choose again
    }
  }
  fightsStep(g, match);
  wavesStep(g, match);
  match.rules.step(g, match, B.stepMs);
  if (match.dirty) {
    match.dirty = false;
    for (const p of match.players) if (p.state === 'idle') p.target = null;
  }
  for (const p of match.players) {
    if (p.state === 'idle' && p.target === null && (p.pickedAt === 0 || match.time - p.pickedAt >= B.pick.everyMs)) pickTarget(g, match, p);
  }
  match.winner = match.rules.winner(match);
}

/** Advances a match by `dt` ms of game time, in steps of `stepMs`. */
export function matchStep(g: Game, match: Match, dt: number): void {
  match.acc += dt;
  heroFightStep(g, match);
  while (match.acc >= B.stepMs && !match.winner) {
    match.acc -= B.stepMs;
    mapStep(g, match);
  }
}

/** Where a player is on the picture: his place's, or the point on the line to where he walks by the share of the walk done. */
function posOf(match: Match, p: BgPlayer): [number, number] {
  const from = placeOf(match, p.place).map;
  if (p.state !== 'walk' || !p.to) return [from[0], from[1]];
  const to = placeOf(match, p.to).map;
  const total = travelMs(placeOf(match, p.place), placeOf(match, p.to), p.level);
  const k = total > 0 ? Math.min(1, Math.max(0, 1 - (p.arriveAt - match.time) / total)) : 1;
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
}

/** The read-only snapshot of a match (what #241's window reads). */
export function matchView(match: Match): MatchView {
  return {
    bg: match.def.id,
    time: match.time,
    open: match.open,
    hero: match.hero,
    score: { ...match.score },
    winner: match.winner,
    places: match.places.map((pl) => ({ id: pl.id, name: pl.name, kind: pl.kind, map: [pl.map[0], pl.map[1]] })),
    order: match.order ? { ...match.order } : null,
    prepLeft: match.open ? 0 : Math.max(0, B.prepMs - match.time),
    nextWave: match.open ? B.waveMs - ((match.time - match.openedAt) % B.waveMs) : 0,
    honorPts: match.honorPts,
    honorKills: match.honorKills,
    players: match.players.map((p) => ({
      name: p.name, team: p.team, slot: p.slot, state: p.state, place: p.place, to: p.to, target: p.target, me: !!p.me,
      cls: p.cls, level: p.level, guild: !!p.guild, kills: p.kills, deaths: p.deaths, assaults: p.assaults, defends: p.defends,
      pos: posOf(match, p),
      rise: p.state === 'dead' ? graveyardFor(match, p).id : null,
    })),
    bases: match.places.filter((pl) => match.bases[pl.id]).map((pl) => ({ place: pl.id, holder: match.bases[pl.id]!.holder, assault: match.bases[pl.id]!.assault, left: match.bases[pl.id]!.left })),
  };
}
