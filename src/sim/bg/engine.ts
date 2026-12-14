import type { BattlegroundDef, PvpSide } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { matePvpMastery } from '../mastery.ts';
import { Rng } from '../rng.ts';
import { fightsStep, graveyardFor, heroFightStep, wavesStep } from './fights.ts';
import { travelMs } from './map.ts';
import type { AvView, BgPlace, BgPlayer, BgRules, Match, MatchView } from './types.ts';

/*
 * The battleground engine: knows no battleground. A match is teams on a map of places; the engine runs its clock (the preparation, the
 * gates), the walking and each player's choice of an objective; the rules module (BgRules) holds the bases, the score and what a good
 * move is. Every draw is on `match.rng`, never on the game's streams.
 */

const B = CONFIG.bg;

/** A match of `def` under `rules` between two teams ([the hero's side, the other]; a match of two stranger teams is valid): the players wait at their starts. */
export function createMatch(g: Game, def: BattlegroundDef, rules: BgRules, seed: number, teams: readonly [BgPlayer[], BgPlayer[]]): Match {
  const places = rules.places(def);
  const players = teams.flat().map((p) => ({ ...p }));
  for (const p of players) Object.assign(p, { place: `start:${p.team}`, to: null, path: [], arriveAt: 0, state: 'prep', target: null, pickedAt: 0, hp: 100, mana: 100, kills: 0, deaths: 0, feats: rules.feats.map(() => 0) });
  const match: Match = {
    def, rules, rng: new Rng(seed), time: 0, acc: 0, open: false, places, players, bases: {}, npcs: [], av: null, flags: null,
    ticks: { alliance: 0, horde: 0 }, score: { alliance: 0, horde: 0 }, hero: teams[0][0]?.team ?? 'alliance', winner: null, dirty: false, stalemates: 0, fights: [], fightsMade: 0, openedAt: 0, order: null, kills: {}, bonus: 0, repTicks: 0, honorPts: 0, honorKills: 0, near: { alliance: false, horde: false },
  };
  rules.setup(match, g);
  return match;
}

export const placeOf = (match: Match, id: string): BgPlace => {
  const p = match.places.find((x) => x.id === id);
  if (!p) throw new Error(`bg: no place ${id}`);
  return p;
};

/** Ms for `p` to walk from `a` to `b`: on foot when the rules say so. */
const walkMs = (match: Match, p: BgPlayer, a: string, b: string): number =>
  travelMs(placeOf(match, a), placeOf(match, b), p.level, !!match.rules.onFoot?.(match, p));

/** The place an aim stands for now (the rules' `locate`), or the aim itself when it is a plain place id. */
const destOf = (match: Match, p: BgPlayer, aim: string): string => match.rules.locate?.(match, p, aim) ?? aim;
/** Whether `aim` is an objective that moves (the rules locate it). */
const isAim = (match: Match, p: BgPlayer, aim: string): boolean => !!match.rules.locate?.(match, p, aim);

/** Starts the walk of `p` from his place to `dest` along the rules' route (a straight line when they give none); stays when there already. */
function walkTo(match: Match, p: BgPlayer, dest: string): void {
  if (dest === p.place) return;
  const route = match.rules.route?.(match, p.place, dest) ?? [dest];
  p.state = 'walk';
  p.to = route[0]!;
  p.path = route.slice(1);
  p.arriveAt = match.time + walkMs(match, p, p.place, p.to);
}

/** Sends an idle player to `to`, a place or an aim (stays when there already). */
export function orderTo(match: Match, p: BgPlayer, to: string): void {
  p.target = to;
  p.pickedAt = match.time;
  walkTo(match, p, destOf(match, p, to));
}

/** The living players of `side` standing at `place` (not walking). */
export const standing = (match: Match, place: string, side?: PvpSide): BgPlayer[] =>
  match.players.filter((p) => p.place === place && (p.state === 'idle' || p.state === 'fight') && (!side || p.team === side));

/** The naive move: the nearest place where both sides stand, else the base most of his side walks to (the nearest on a tie). */
function naiveMove(match: Match, p: BgPlayer): string {
  const from = placeOf(match, p.place);
  const near = (id: string) => walkMs(match, p, from.id, id);
  const both = match.places.filter((pl) => pl.id !== p.place && standing(match, pl.id, 'alliance').length > 0 && standing(match, pl.id, 'horde').length > 0);
  if (both.length) return both.reduce((a, b) => (near(b.id) < near(a.id) ? b : a)).id;
  const bases = match.places.filter((pl) => pl.kind !== 'start');
  const walking = (id: string) => match.players.filter((o) => o.team === p.team && o !== p && (o.path[o.path.length - 1] ?? o.to ?? o.target) === id).length;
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

/** Whether living enemy NPCs stand at the player's place and the rules let them stop him. */
const npcBlocks = (match: Match, p: BgPlayer): boolean =>
  match.npcs.some((n) => !n.dead && n.place === p.place && n.side !== p.team) && (match.rules.blocks?.(match, p.place, p.team) ?? true);

/** The end of a leg: stops where an enemy stands (not on the last leg), follows a moving aim, goes on along the path, or has arrived. */
function arrive(match: Match, p: BgPlayer): void {
  p.place = p.to!;
  p.to = null;
  if (p.path.length && (standing(match, p.place).some((o) => o.team !== p.team) || npcBlocks(match, p))) {
    p.state = 'idle';
    p.path = [];
    p.target = null;
    return;
  }
  if (p.target !== null && isAim(match, p, p.target)) {
    const dest = destOf(match, p, p.target);
    if (dest !== p.place) {
      p.path = [];
      walkTo(match, p, dest);
      return;
    }
  }
  if (p.path.length) {
    p.to = p.path.shift()!;
    p.arriveAt = match.time + walkMs(match, p, p.place, p.to);
    return;
  }
  p.state = 'idle';
  p.target = null; // arrived: to choose again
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
    if (p.state === 'walk' && match.time >= p.arriveAt) arrive(match, p);
  }
  fightsStep(g, match);
  wavesStep(g, match);
  match.rules.step(g, match, B.stepMs);
  if (match.dirty) {
    match.dirty = false;
    for (const p of match.players) if (p.state === 'idle' && !(p.target !== null && isAim(match, p, p.target))) p.target = null;
  }
  // An aim moves: an idle player who had one walks to where it is now.
  for (const p of match.players) {
    if (p.state !== 'idle' || p.target === null || !isAim(match, p, p.target)) continue;
    const dest = destOf(match, p, p.target);
    if (dest === p.place) p.target = null;
    else walkTo(match, p, dest);
  }
  for (const p of match.players) {
    const to = p.state === 'idle' ? match.rules.forced?.(match, p) : null;
    if (to) orderTo(match, p, to);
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
  const total = walkMs(match, p, p.place, p.to);
  const k = total > 0 ? Math.min(1, Math.max(0, 1 - (p.arriveAt - match.time) / total)) : 1;
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
}

/** One flag as the window reads it: where it is drawn is its room's, its carrier's or the drop's. */
function flagView(match: Match, side: PvpSide): NonNullable<MatchView['flags']>[PvpSide] {
  const f = match.flags![side];
  const carrier = f.state === 'carried' ? match.players.find((p) => p.name === f.carrier) : undefined;
  const at = placeOf(match, f.place).map;
  return { state: f.state, carrier: f.carrier, place: f.place, left: f.left, pos: carrier ? posOf(match, carrier) : [at[0], at[1]] };
}

/** Alterac Valley's objectives and creatures per place, in the road's order (the places that hold one). */
function avView(match: Match): AvView {
  const av = match.av!;
  const sides = (side: PvpSide) => ({
    towers: av.objectives.filter((o) => o.kind === 'tower' && !av.destroyed[o.id] && match.bases[o.id]!.holder === side).length,
    captain: match.npcs.some((n) => n.kind === 'captain' && n.side === side && !n.dead),
    marshals: match.npcs.filter((n) => n.kind === 'marshal' && n.side === side && !n.dead).length,
    general: match.npcs.some((n) => n.kind === 'general' && n.side === side && !n.dead),
  });
  const places: AvView['places'][number][] = [];
  for (const pl of match.places) {
    const objectives = av.objectives.filter((o) => o.place === pl.id).map((o) => {
      const b = match.bases[o.id]!;
      const guards = match.npcs.filter((n) => n.tower === o.id && n.kind === 'guard');
      return { id: o.id, kind: o.kind, name: o.name, holder: b.holder, assault: b.assault, left: b.left, destroyed: !!av.destroyed[o.id], guards: { alive: guards.filter((n) => !n.dead).length, total: guards.length } };
    });
    const npcs = match.npcs.filter((n) => n.place === pl.id && (n.kind === 'captain' || n.kind === 'general')).map((n) => ({ kind: n.kind as 'captain' | 'general', name: n.name, side: n.side, alive: !n.dead, hp: n.hp }));
    if (!objectives.length && !npcs.length) continue;
    const bf = match.fights.find((f) => f.place === pl.id && [...f.npcs.values()].some((n) => !n.dead && (n.kind === 'captain' || n.kind === 'general')));
    const count = (side: PvpSide) => (bf ? [...bf.seats.values()].filter((p) => p.team === side && p.state === 'fight').length : 0);
    places.push({
      place: pl.id, objectives, npcs,
      here: { alliance: standing(match, pl.id, 'alliance').length, horde: standing(match, pl.id, 'horde').length },
      seated: bf ? { alliance: { n: count('alliance'), max: match.rules.seats?.(match, bf, 'alliance') ?? B.fight.max }, horde: { n: count('horde'), max: match.rules.seats?.(match, bf, 'horde') ?? B.fight.max } } : null,
    });
  }
  return { sides: { alliance: sides('alliance'), horde: sides('horde') }, places };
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
    feats: match.rules.feats,
    places: match.places.map((pl) => ({ id: pl.id, name: pl.name, kind: pl.kind, map: [pl.map[0], pl.map[1]] })),
    order: match.order ? { ...match.order } : null,
    prepLeft: match.open ? 0 : Math.max(0, B.prepMs - match.time),
    nextWave: match.open ? B.waveMs - ((match.time - match.openedAt) % B.waveMs) : 0,
    honorPts: match.honorPts,
    honorKills: match.honorKills,
    players: match.players.map((p) => ({
      name: p.name, team: p.team, slot: p.slot, state: p.state, place: p.place, to: p.to, target: p.target, me: !!p.me,
      cls: p.cls, level: p.level, guild: !!p.guild, kills: p.kills, deaths: p.deaths, feats: [...p.feats],
      pos: posOf(match, p),
      rise: p.state === 'dead' ? graveyardFor(match, p).id : null,
    })),
    flags: match.flags && {
      alliance: flagView(match, 'alliance'),
      horde: flagView(match, 'horde'),
    },
    av: match.av ? avView(match) : null,
    bases: match.places.filter((pl) => match.bases[pl.id]).map((pl) => ({ place: pl.id, holder: match.bases[pl.id]!.holder, assault: match.bases[pl.id]!.assault, left: match.bases[pl.id]!.left })),
  };
}
