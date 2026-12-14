import type { AvDef, BattlegroundDef, PvpSide } from '../../content/types.ts';
import { creatureOf } from '../../content/index.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { placeOf, standing } from './engine.ts';
import { killsPaid } from './honor.ts';
import { startsOf, travelMs } from './map.ts';
import { repGain } from './rewards.ts';
import type { AvObjective, AvState, BgBase, BgNpc, BgPlace, BgPlayer, BgRules, Match } from './types.ts';

/*
 * Alterac Valley's rules (issue #236, plan step 5): one road of 13 places between the two caves, each holding objectives (the eight
 * towers and bunkers, the seven graveyards) and creatures (the two captains, the two generals with the marshals of their towers, the towers'
 * guards). A tower is assaulted only once its guards are dead; a side alone at a place for `arathi.captureMs` starts the clock of the next
 * objective there, which burns for `av.burnMs`: a tower is then destroyed for good (its guards and marshal leave the map), a graveyard is taken
 * and can be retaken; its owner alone for as long saves it (a saved tower's guards are back, whole). The match ends by a general's death
 * and by nothing else. The picks, the orders and the pay are the next steps'.
 * Numbers: CONFIG.bg.av; the map is the road below, the objectives and creatures are the world's (`BattlegroundDef.av`).
 */

const V = CONFIG.bg.av;
const B = CONFIG.bg;
const A = CONFIG.bg.arathi;
const SIDES: PvpSide[] = ['alliance', 'horde'];
const other = (s: PvpSide): PvpSide => (s === 'alliance' ? 'horde' : 'alliance');

/** What a place of the road holds, by the dump's ids (the towers' `battleground_events.event1`, the graveyards' `world_safe_locs` ids). */
interface Spec {
  id: string;
  towers: number[];
  graveyards: number[];
  captain?: PvpSide;
  general?: PvpSide;
}

/**
 * The road, from the Alliance's keep to the Horde's, the 13 places, each at most one graveyard.
 * Each end runs keep, towers, graveyard, then the next bunker, the order walked out of a keep; at the Alliance's end it follows the yards from Icewing Bunker
 * (the graveyard at 473 yards, Dun Baldar North at 519; #399).
 * A place with two sources is at the first of: its general, its captain, its first tower, its first graveyard.
 */
export const ROAD: readonly Spec[] = [
  { id: 'av:keep:alliance', towers: [], graveyards: [751], general: 'alliance' },
  { id: 'av:tower:8', towers: [8, 7], graveyards: [] },
  { id: 'av:gy:689', towers: [], graveyards: [689] },
  { id: 'av:tower:9', towers: [9], graveyards: [] },
  { id: 'av:captain:alliance', towers: [], graveyards: [], captain: 'alliance' },
  { id: 'av:tower:10', towers: [10], graveyards: [729] },
  { id: 'av:gy:169', towers: [], graveyards: [169] },
  { id: 'av:gy:749', towers: [], graveyards: [749] },
  { id: 'av:captain:horde', towers: [11], graveyards: [], captain: 'horde' },
  { id: 'av:tower:12', towers: [12], graveyards: [] },
  { id: 'av:gy:690', towers: [], graveyards: [690] },
  { id: 'av:tower:13', towers: [13, 14], graveyards: [] },
  { id: 'av:keep:horde', towers: [], graveyards: [750], general: 'horde' },
];

const ROAD_IDS: readonly string[] = ROAD.map((s) => s.id);
const dist = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const towerKey = (id: number): string => `tower:${id}`;
const gyKey = (id: number): string => `gy:${id}`;

function avOf(def: BattlegroundDef): AvDef {
  if (!def.av) throw new Error(`bg: ${def.id} has no av`);
  return def.av;
}

/** The 13 places of the road in order, then the two starts (each is the alliance's, then the horde's). */
function places(def: BattlegroundDef): BgPlace[] {
  const av = avOf(def);
  const road = ROAD.map((s): BgPlace => {
    const tower = s.towers.map((id) => av.towers.find((t) => t.id === id) ?? bad(def, `tower ${id}`));
    const gy = s.graveyards.map((id) => def.graveyards.find((q) => q.id === id) ?? bad(def, `graveyard ${id}`));
    const spot = s.general ? av.generals[s.general] : s.captain ? av.captains[s.captain] : tower[0] ?? gy[0] ?? bad(def, s.id);
    // (A keep or a captain's own place is named for the creature by `setup`, which has the world's creatures; until then, for what it holds.)
    const name = (tower[0] ?? gy[0] ?? { name: s.id }).name;
    return { id: s.id, name, at: spot.at, kind: 'base', graveyard: gy[0] ? { id: gy[0].id } : null, map: spot.map };
  });
  return [...road, ...startsOf(def)];
}

const bad = (def: BattlegroundDef, what: string): never => { throw new Error(`bg: ${def.id} has no ${what}`); };

/** The road's index of a place: its own, or for a start the nearest place of the road (the start's way in). */
function indexOf(match: Match, id: string): number {
  const i = ROAD_IDS.indexOf(id);
  if (i >= 0) return i;
  const from = placeOf(match, id).at;
  let best = 0;
  for (let k = 1; k < ROAD_IDS.length; k++) if (dist(placeOf(match, ROAD_IDS[k]!).at, from) < dist(placeOf(match, ROAD_IDS[best]!).at, from)) best = k;
  return best;
}

/** The places walked through from `from` to `to`, ending with `to`: along the road (a start joins it at its nearest place). */
function route(match: Match, from: string, to: string): string[] {
  if (from === to) return [to];
  const a = indexOf(match, from), b = indexOf(match, to);
  const out: string[] = [];
  // A start's first leg is its way in to the road.
  if (!ROAD_IDS.includes(from)) out.push(ROAD_IDS[a]!);
  const dir = b >= a ? 1 : -1;
  for (let k = a + dir; dir > 0 ? k <= b : k >= b; k += dir) out.push(ROAD_IDS[k]!);
  if (!ROAD_IDS.includes(to)) out.push(to);
  return out;
}

/** The objectives at `place`, towers first. */
export const objectivesAt = (match: Match, place: string): AvObjective[] => match.av!.objectives.filter((o) => o.place === place);

/** Whether a tower's guards are all dead (a tower with none is open). */
const guardsDead = (match: Match, id: string): boolean => match.npcs.every((n) => n.tower !== id || n.kind !== 'guard' || n.dead);

/** The side an objective is for: a tower's owner, a graveyard's holder (null: nobody's). */
export const holderOf = (match: Match, o: AvObjective): PvpSide | null => match.bases[o.id]!.holder;

/** Whether `side` may start assaulting `o` now: not its own, not destroyed, not already assaulted by `side`, and a tower's guards dead. */
export function assaultable(match: Match, o: AvObjective, side: PvpSide): boolean {
  const b = match.bases[o.id]!;
  if (match.av!.destroyed[o.id] || b.holder === side || b.assault === side) return false;
  return o.kind === 'graveyard' || guardsDead(match, o.id);
}

/** Whether `side` may save `o`: its own, assaulted by the enemy. */
const savable = (match: Match, o: AvObjective, side: PvpSide): boolean => {
  const b = match.bases[o.id]!;
  return !match.av!.destroyed[o.id] && b.holder === side && b.assault === other(side);
};

/** An objective's clock reached its end: a tower is burnt to the ground, a graveyard changes hands. */
function finish(g: Game, match: Match, o: AvObjective, b: BgBase): void {
  const side = b.assault!;
  const bg = match.def.id;
  b.assault = null;
  b.left = 0;
  b.alone = 0;
  match.dirty = true;
  if (o.kind === 'tower') {
    match.av!.destroyed[o.id] = true;
    // (A fight already begun keeps the units it seated: they fall or the fight ends.)
    match.npcs = match.npcs.filter((n) => n.tower !== o.id);
    g.emit({ type: 'bgTower', bg, tower: o.id, name: o.name, side: b.holder!, state: 'destroyed' });
  } else {
    b.holder = side;
    g.emit({ type: 'bgTaken', bg, place: o.id, side, name: o.name });
  }
}

/** The step of the objectives of one place: the sides present, and the next objective a lone side works on. */
function placeStep(g: Game, match: Match, place: string, dt: number): void {
  const list = objectivesAt(match, place);
  if (!list.length) return;
  const here = SIDES.filter((s) => standing(match, place, s).length > 0);
  const side = here.length === 1 ? here[0]! : null;
  // What the lone side does next: save what is its own and burning, else assault the first objective it may.
  const next = side ? list.find((o) => savable(match, o, side)) ?? list.find((o) => assaultable(match, o, side)) : undefined;
  for (const o of list) {
    const b = match.bases[o.id]!;
    if (o !== next || !side) {
      b.alone = 0;
      b.aloneBy = null;
      continue;
    }
    if (b.aloneBy !== side) {
      b.aloneBy = side;
      b.alone = 0;
    }
    b.alone += dt;
    if (b.alone < A.captureMs) continue;
    b.alone = 0;
    const tower = o.kind === 'tower';
    const bg = match.def.id;
    if (savable(match, o, side)) {
      b.assault = null;
      b.left = 0;
      match.dirty = true;
      // A saved tower's guards are back, whole.
      for (const n of match.npcs) if (n.tower === o.id && n.kind === 'guard') Object.assign(n, { dead: false, hp: 100 });
      for (const p of standing(match, place, side)) p.feats[tower ? 3 : 1]++;
      g.emit({ type: 'bgDefended', bg, place: o.id, side, name: o.name });
    } else {
      b.assault = side;
      b.left = V.burnMs;
      match.dirty = true;
      for (const p of standing(match, place, side)) p.feats[tower ? 2 : 0]++;
      g.emit({ type: 'bgAssault', bg, place: o.id, side, name: o.name });
    }
  }
}

/** The general of `side`, or undefined. */
export const generalOf = (match: Match, side: PvpSide): BgNpc | undefined => match.npcs.find((n) => n.kind === 'general' && n.side === side);

/** The creatures of the map: the bowmen of each tower at it, each side's captain, its general and one marshal a tower at the general's place. */
function creatures(g: Game, av: AvDef, state: AvState): BgNpc[] {
  const list: BgNpc[] = [];
  const placeOfSpec = (pred: (s: Spec) => boolean): string => ROAD.find(pred)!.id;
  const make = (id: string, npc: string, side: PvpSide, place: string, kind: BgNpc['kind'], tower?: string): void => {
    list.push({ id, npc, name: creatureOf(g.content, npc).name, side, place, kind, hp: 100, dead: false, ...(tower ? { tower } : {}) });
  };
  for (const t of av.towers) {
    const key = towerKey(t.id);
    const at = state.objectives.find((o) => o.id === key)!.place;
    let k = 0;
    for (const guard of t.guards) for (let i = 0; i < guard.n; i++) make(`${key}:guard${k++}`, guard.npc, t.side, at, 'guard', key);
    make(`${key}:marshal`, t.marshal, t.side, placeOfSpec((s) => s.general === t.side), 'marshal', key);
  }
  for (const side of SIDES) {
    make(`captain:${side}`, av.captains[side].npc, side, placeOfSpec((s) => s.captain === side), 'captain');
    make(`general:${side}`, av.generals[side].npc, side, placeOfSpec((s) => s.general === side), 'general');
  }
  return list;
}

/** Whether a living captain or general of `side`'s enemy stands at `place`. */
const bossAt = (match: Match, place: string, side: PvpSide): boolean =>
  match.npcs.some((n) => !n.dead && n.place === place && n.side === other(side) && (n.kind === 'captain' || n.kind === 'general'));

/** Whether `place` holds something of `side`'s enemy still standing: a tower or a graveyard it holds, or a living captain or general. */
const enemyAt = (match: Match, place: string, side: PvpSide): boolean =>
  objectivesAt(match, place).some((o) => !match.av!.destroyed[o.id] && holderOf(match, o) === other(side)) || bossAt(match, place, side);

/** The time `p` takes to walk the road from `from` to `to`, leg by leg. */
function routeMs(match: Match, p: BgPlayer, from: string, to: string): number {
  let at = from, ms = 0;
  for (const id of route(match, from, to)) {
    ms += travelMs(placeOf(match, at), placeOf(match, id), p.level);
    at = id;
  }
  return ms;
}

/**
 * The place `p` should go to (the spec's order): save an own objective that burns and that he reaches inside its time; the last `av.hold`
 * at a place his side is assaulting stay; else the nearest enemy objective still standing on the road, skipping a place that already has
 * `av.crowd` of his side at it or walking to it (else a side of one mind piles on one tower and none burns), and the enemy general's
 * while he has more than `av.rushMarshals` marshals.
 */
function good(match: Match, p: BgPlayer): string {
  const foe = other(p.team);
  const near = (id: string) => routeMs(match, p, p.place, id);
  // 1. Save an own tower or graveyard that burns, reached before it falls.
  const burning = match.av!.objectives.filter((o) => {
    const b = match.bases[o.id]!;
    return !match.av!.destroyed[o.id] && b.holder === p.team && b.assault === foe && near(o.place) < b.left;
  });
  if (burning.length) return burning.reduce((a, b) => (near(b.place) < near(a.place) ? b : a)).place;
  // 2. Never leave a place his side is assaulting empty: the last `hold` there stay.
  if (objectivesAt(match, p.place).some((o) => match.bases[o.id]!.assault === p.team) && standing(match, p.place, p.team).length <= V.hold) return p.place;
  // 3. The nearest enemy objective of the road.
  const marshals = match.npcs.filter((n) => !n.dead && n.kind === 'marshal' && n.side === foe).length;
  const bound = (id: string) => match.players.filter((o) => o !== p && o.team === p.team && o.state !== 'dead' && (o.path[o.path.length - 1] ?? o.to ?? o.place) === id).length;
  const targets = ROAD_IDS.filter((id) => {
    // (A tower's guards are fought where they stand: a tower is assaultable only once they are dead, so a place of living guards is a target too.)
    const guards = match.npcs.some((n) => !n.dead && n.place === id && n.side === foe && n.kind === 'guard');
    if (!guards && !bossAt(match, id, p.team) && !objectivesAt(match, id).some((o) => assaultable(match, o, p.team))) return false;
    if (id === `av:keep:${foe}` && marshals > V.rushMarshals) return false;
    return bound(id) < V.crowd;
  });
  if (!targets.length) return p.place;
  return targets.reduce((a, b) => (near(b) < near(a) ? b : a));
}

export const alterac: BgRules = {
  places,
  route,
  setup(match, g) {
    const av = avOf(match.def);
    const objectives: AvObjective[] = [];
    for (const s of ROAD) {
      for (const id of s.towers) objectives.push({ id: towerKey(id), kind: 'tower', place: s.id, name: av.towers.find((t) => t.id === id)!.name });
      for (const id of s.graveyards) objectives.push({ id: gyKey(id), kind: 'graveyard', place: s.id, name: match.def.graveyards.find((q) => q.id === id)!.name });
    }
    for (const t of av.towers) match.bases[towerKey(t.id)] = { holder: t.side, assault: null, left: 0, alone: 0, aloneBy: null };
    for (const q of av.graveyards) match.bases[gyKey(q.id)] = { holder: q.holder, assault: null, left: 0, alone: 0, aloneBy: null };
    match.av = { objectives, destroyed: {}, generalFight: { alliance: null, horde: null }, paid: {} };
    match.npcs = creatures(g, av, match.av);
    // A keep, and a captain's own place, are named for who stands there.
    for (const s of ROAD) {
      const named = s.general ? generalOf(match, s.general) : s.captain && !s.towers.length ? match.npcs.find((n) => n.kind === 'captain' && n.side === s.captain) : undefined;
      if (named) placeOf(match, s.id).name = named.name;
    }
  },
  step(g, match, dt) {
    const av = match.av!;
    // The clocks run whoever stands there.
    for (const o of av.objectives) {
      const b = match.bases[o.id]!;
      if (!b.assault) continue;
      b.left -= dt;
      if (b.left <= 0) finish(g, match, o, b);
    }
    for (const id of ROAD_IDS) placeStep(g, match, id, dt);
    // A general's fight begins: said once, until he is left alone again.
    for (const side of SIDES) {
      const gen = generalOf(match, side);
      const fight = gen && !gen.dead ? match.fights.find((bf) => [...bf.npcs.values()].includes(gen)) : undefined;
      if (!fight) av.generalFight[side] = null;
      else if (av.generalFight[side] !== fight.no) {
        av.generalFight[side] = fight.no;
        g.emit({ type: 'bgGeneral', bg: match.def.id, side });
      }
    }
  },
  // The players of a side seated against a captain or a general: `av.bossSeats`; against anything else, `fight.max`.
  seats(_match, bf, side) {
    const boss = [...bf.npcs.values()].some((n) => !n.dead && n.side !== side && (n.kind === 'captain' || n.kind === 'general'));
    return boss ? V.bossSeats : B.fight.max;
  },
  // A captain stops a walker bound beyond him (he must be killed); the bowmen and the marshals are passed.
  blocks: (match, place, side) => match.npcs.some((n) => !n.dead && n.place === place && n.side !== side && n.kind === 'captain'),
  feats: ['gyAssaults', 'gyDefends', 'towerAssaults', 'towerDefends'],
  goodMove: good,
  // The hero's side's events, each once (`av.paid`), wherever he stands: an enemy tower destroyed, the enemy captain killed, the enemy general killed.
  paid(g, match) {
    const av = match.av!;
    const foe = other(match.hero);
    const once = (key: string): boolean => (av.paid[key] ? false : (av.paid[key] = true));
    for (const o of av.objectives) {
      if (o.kind === 'tower' && av.destroyed[o.id] && match.bases[o.id]!.holder === foe && once(o.id)) {
        killsPaid(g, match, V.towerKills);
        repGain(g, match, V.towerRep);
      }
    }
    if (match.npcs.find((n) => n.kind === 'captain' && n.side === foe)?.dead && once('captain')) {
      killsPaid(g, match, V.captainKills);
      repGain(g, match, V.captainRep);
    }
    if (generalOf(match, foe)?.dead && once('general')) {
      killsPaid(g, match, V.generalKills);
      repGain(g, match, V.generalRep);
    }
  },
  // The end of a match that ran to a general's death: each tower still standing, each graveyard held and the captain alive pay the hero's side, win or loss.
  // (The core's loop counts a tower among the nodes held, so a tower pays its own and a graveyard's reputation.)
  ended(g, match) {
    const av = match.av!;
    const me = match.hero;
    if (!match.winner || av.paid.end) return;
    av.paid.end = true;
    const held = (kind: AvObjective['kind']) => av.objectives.filter((o) => o.kind === kind && !av.destroyed[o.id] && match.bases[o.id]!.holder === me).length;
    const towers = held('tower'), graveyards = held('graveyard');
    const captain = match.npcs.some((n) => n.kind === 'captain' && n.side === me && !n.dead) ? 1 : 0;
    killsPaid(g, match, towers * V.endTowerKills + captain * V.endCaptainKills);
    const rep = towers * V.endTowerRep + (towers + graveyards) * V.endGraveyardRep + captain * V.endCaptainRep;
    if (rep > 0) repGain(g, match, rep);
  },
  canOrder: (match, aim) => (ROAD_IDS.includes(aim) ? { attack: enemyAt(match, aim, match.hero) } : null),
  orderDone: (match, order) => order.attack && !enemyAt(match, order.place, match.hero),
  // The side whose enemy general is dead; never a draw.
  winner(match) {
    for (const side of SIDES) if (generalOf(match, other(side))?.dead) return side;
    return null;
  },
  graveyardSide(match, place) {
    if (place.graveyard) return match.bases[gyKey(place.graveyard.id)]?.holder ?? null;
    if (place.kind === 'start') return place.id === 'start:horde' ? 'horde' : 'alliance';
    return null;
  },
};
