import { describe, expect, it } from 'vitest';
import type { PvpSide } from '../../../src/content/types.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { alterac, assaultable, generalOf, objectivesAt, ROAD } from '../../../src/sim/bg/alterac.ts';
import { createMatch } from '../../../src/sim/bg/engine.ts';
import { fightsStep, graveyardFor } from '../../../src/sim/bg/fights.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import type { Game } from '../../../src/sim/game.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:1')!;
const B = CONFIG.bg;

/** A match with the gates open, every player parked dead, a level 60 hero on `hero`'s side. */
const make = (hero: PvpSide = 'alliance', seed = 1): { g: Game; match: Match } => {
  const g = game(seed, hero === 'horde' ? { race: 'orc', cls: 'Guerrier' } : {});
  g.player.level = 60;
  const match = createMatch(g, DEF, alterac, seed, rollTeams(g, new Rng(seed), DEF));
  expect(match.hero).toBe(hero);
  match.open = true;
  match.openedAt = B.prepMs;
  match.time = B.prepMs;
  for (const p of match.players) p.state = 'dead';
  return { g, match };
};
const put = (match: Match, side: PvpSide, at: string, n: number): void => {
  for (const p of match.players.filter((x) => x.team === side && x.state === 'dead').slice(0, n)) Object.assign(p, { state: 'idle', place: at, hp: 100, mana: 100, to: null, path: [], target: null });
};
/** The rules' step alone, `ms` of match time (no fight: the guards are killed first where the test wants no fight). */
const run = (g: Game, match: Match, ms: number): void => { for (let t = 0; t < ms; t += B.stepMs) { match.time += B.stepMs; alterac.step(g, match, B.stepMs); } };
const killGuards = (match: Match, tower: string): void => { for (const n of match.npcs) if (n.tower === tower && n.kind === 'guard') n.dead = true; };
const NORTH = 'av:tower:8';

describe('the map', () => {
  it('is the 13 places of the road in order, then the two starts, each holding what the world puts there', () => {
    const { match } = make();
    expect(match.places.map((p) => p.id)).toEqual([...ROAD.map((s) => s.id), 'start:alliance', 'start:horde']);
    expect(ROAD).toHaveLength(13);
    const objectives = match.av!.objectives;
    expect(objectives.filter((o) => o.kind === 'tower')).toHaveLength(8);
    expect(objectives.filter((o) => o.kind === 'graveyard')).toHaveLength(7);
    expect(match.places.filter((p) => p.graveyard)).toHaveLength(7);
    // (At a place the towers come before the graveyard; a keep is at its general's spot and named for him.)
    expect(objectivesAt(match, 'av:tower:10').map((o) => o.kind)).toEqual(['tower', 'graveyard']);
    const keep = match.places.find((p) => p.id === 'av:keep:horde')!;
    expect(keep.at).toEqual(DEF.av!.generals.horde.at);
    expect(keep.name).toBe(generalOf(match, 'horde')!.name);
    expect(match.npcs.filter((n) => n.kind === 'guard')).toHaveLength(32);
    expect(match.npcs.filter((n) => n.kind === 'marshal').every((n) => n.place === `av:keep:${n.side}`)).toBe(true);
  });

  it('is walked along the road, from a start by its nearest place', () => {
    const { match } = make();
    const ids = ROAD.map((s) => s.id);
    expect(alterac.route!(match, ids[0]!, ids[12]!)).toEqual(ids.slice(1));
    expect(alterac.route!(match, ids[12]!, ids[0]!)).toEqual(ids.slice(0, 12).reverse());
    expect(alterac.route!(match, ids[3]!, ids[3]!)).toEqual([ids[3]]);
    expect(alterac.route!(match, 'start:alliance', ids[3]!)).toEqual(ids.slice(1, 4));
    expect(alterac.route!(match, 'start:horde', ids[9]!)).toEqual([ids[9]]);
    expect(alterac.route!(match, 'start:horde', ids[12]!)).toEqual(ids.slice(9).concat());
    expect(alterac.route!(match, ids[2]!, 'start:alliance')).toEqual([ids[1], 'start:alliance']);
  });
});

describe('a tower', () => {
  it('cannot be assaulted while its guards live', () => {
    const { g, match } = make();
    put(match, 'horde', NORTH, 5);
    const north = match.av!.objectives.find((o) => o.id === 'tower:8')!;
    expect(assaultable(match, north, 'horde')).toBe(false);
    run(g, match, 30_000);
    expect(match.bases['tower:8']!.assault).toBeNull();
    killGuards(match, 'tower:8');
    expect(assaultable(match, north, 'horde')).toBe(true);
    expect(assaultable(match, north, 'alliance')).toBe(false);
  });

  it('is assaulted after 10 s alone, burns for burnMs and is destroyed for good, with its guards and marshal', () => {
    const { g, match } = make();
    killGuards(match, 'tower:8');
    put(match, 'horde', NORTH, 5);
    expect(match.npcs.some((n) => n.tower === 'tower:8' && n.kind === 'marshal')).toBe(true);
    g.takeEvents();
    run(g, match, A_CAPTURE - 1000);
    expect(match.bases['tower:8']!.assault).toBeNull();
    run(g, match, 1000);
    const b = match.bases['tower:8']!;
    expect(b.assault).toBe('horde');
    expect(b.left).toBe(V.burnMs);
    // (The place's next objective waits for its own 10 s.)
    expect(match.bases['tower:7']!.assault).toBeNull();
    expect(g.takeEvents().filter((e) => e.type === 'bgAssault')).toEqual([{ type: 'bgAssault', bg: DEF.id, place: 'tower:8', side: 'horde', name: 'Dunbaldar North' }]);
    run(g, match, A_CAPTURE);
    expect(match.bases['tower:7']!.assault).toBeNull();
    killGuards(match, 'tower:7');
    run(g, match, A_CAPTURE);
    expect(match.bases['tower:7']!.assault).toBe('horde');
    run(g, match, V.burnMs);
    expect(match.av!.destroyed['tower:8']).toBe(true);
    expect(match.bases['tower:8']!.assault).toBeNull();
    expect(match.npcs.some((n) => n.tower === 'tower:8')).toBe(false);
    expect(match.npcs.some((n) => n.tower === 'tower:7')).toBe(false);
    expect(g.takeEvents().filter((e) => e.type === 'bgTower')).toEqual([
      { type: 'bgTower', bg: DEF.id, tower: 'tower:8', name: 'Dunbaldar North', side: 'alliance', state: 'destroyed' },
      { type: 'bgTower', bg: DEF.id, tower: 'tower:7', name: 'Dunbaldar South', side: 'alliance', state: 'destroyed' },
    ]);
    // A destroyed tower is not assaulted again.
    const north = match.av!.objectives.find((o) => o.id === 'tower:8')!;
    expect(assaultable(match, north, 'horde')).toBe(false);
    expect(match.players.filter((p) => p.team === 'horde').reduce((n, p) => n + p.feats[2]!, 0)).toBe(10);
  });

  it('is saved by its owner alone for 10 s, and its guards are back whole', () => {
    const { g, match } = make();
    killGuards(match, 'tower:8');
    put(match, 'horde', NORTH, 3);
    run(g, match, A_CAPTURE);
    expect(match.bases['tower:8']!.assault).toBe('horde');
    // (The attackers leave; the owner arrives.)
    for (const p of match.players.filter((x) => x.team === 'horde')) p.place = 'av:gy:689';
    put(match, 'alliance', NORTH, 3);
    run(g, match, A_CAPTURE - 1000);
    expect(match.bases['tower:8']!.assault).toBe('horde');
    run(g, match, 1000);
    const b = match.bases['tower:8']!;
    expect(b.assault).toBeNull();
    expect(b.holder).toBe('alliance');
    const guards = match.npcs.filter((n) => n.tower === 'tower:8' && n.kind === 'guard');
    expect(guards).toHaveLength(4);
    expect(guards.every((n) => !n.dead && n.hp === 100)).toBe(true);
    expect(match.av!.destroyed['tower:8']).toBeUndefined();
    expect(match.players.filter((p) => p.team === 'alliance').reduce((n, p) => n + p.feats[3]!, 0)).toBe(3);
  });
});

describe('a graveyard', () => {
  it('changes hands after burnMs, and raises the new holder\'s dead', () => {
    const { g, match } = make();
    const place = match.places.find((p) => p.id === 'av:gy:689')!;
    expect(alterac.graveyardSide(match, place)).toBe('alliance');
    put(match, 'horde', place.id, 4);
    run(g, match, A_CAPTURE);
    expect(match.bases['gy:689']!.assault).toBe('horde');
    run(g, match, V.burnMs);
    expect(match.bases['gy:689']!.holder).toBe('horde');
    expect(alterac.graveyardSide(match, place)).toBe('horde');
    const dead = match.players.find((p) => p.team === 'horde' && p.state === 'dead')!;
    dead.place = 'av:keep:alliance';
    expect(graveyardFor(match, dead).id).toBe('av:gy:689');
    // (A graveyard no side holds raises nobody's.)
    expect(alterac.graveyardSide(match, match.places.find((p) => p.id === 'av:gy:169')!)).toBeNull();
    expect(match.players.filter((p) => p.team === 'horde').reduce((n, p) => n + p.feats[0]!, 0)).toBe(4);
  });

  it('is held again by the side it was taken from', () => {
    const { g, match } = make();
    put(match, 'horde', 'av:gy:689', 2);
    run(g, match, A_CAPTURE + V.burnMs);
    expect(match.bases['gy:689']!.holder).toBe('horde');
    for (const p of match.players.filter((x) => x.team === 'horde')) p.state = 'dead';
    put(match, 'alliance', 'av:gy:689', 2);
    run(g, match, A_CAPTURE);
    expect(match.bases['gy:689']!.assault).toBe('alliance');
    run(g, match, V.burnMs);
    expect(match.bases['gy:689']!.holder).toBe('alliance');
  });

  it('is not assaulted while both sides stand there', () => {
    const { g, match } = make();
    put(match, 'horde', 'av:gy:689', 2);
    put(match, 'alliance', 'av:gy:689', 2);
    run(g, match, 30_000);
    expect(match.bases['gy:689']!.assault).toBeNull();
  });
});

describe('the generals and the captains', () => {
  it('names the winner when a general dies, and nobody before', () => {
    const { match } = make();
    expect(alterac.winner(match)).toBeNull();
    generalOf(match, 'horde')!.dead = true;
    expect(alterac.winner(match)).toBe('alliance');
    const again = make('horde');
    generalOf(again.match, 'horde')!.dead = false;
    generalOf(again.match, 'alliance')!.dead = true;
    expect(alterac.winner(again.match)).toBe('horde');
  });

  it('seats 15 against a captain and the engine\'s cap against a tower\'s guards', () => {
    const { g, match } = make();
    put(match, 'alliance', 'av:captain:horde', 20);
    match.time += B.stepMs;
    fightsStep(g, match);
    const f = match.fights[0]!;
    expect([...f.seats.values()].filter((p) => p.team === 'alliance')).toHaveLength(V.bossSeats);
    // (Galvangar's place holds Iceblood Tower's guards too: the captain decides.)
    const tower = make();
    put(tower.match, 'alliance', 'av:tower:12', 20);
    tower.match.time += B.stepMs;
    fightsStep(tower.g, tower.match);
    expect([...tower.match.fights[0]!.seats.values()].filter((p) => p.team === 'alliance')).toHaveLength(B.fight.max);
  });

  it('says a general is fought once for each fight, and lets a walker pass a marshal and a guard but stop at a captain', () => {
    const { g, match } = make();
    put(match, 'alliance', 'av:keep:horde', 6);
    g.takeEvents();
    for (let i = 0; i < 5; i++) { match.time += B.stepMs; fightsStep(g, match); alterac.step(g, match, B.stepMs); }
    expect(g.takeEvents().filter((e) => e.type === 'bgGeneral')).toEqual([{ type: 'bgGeneral', bg: DEF.id, side: 'horde' }]);
    expect(alterac.blocks!(match, 'av:captain:horde', 'alliance')).toBe(true);
    expect(alterac.blocks!(match, 'av:captain:horde', 'horde')).toBe(false);
    expect(alterac.blocks!(match, 'av:keep:horde', 'alliance')).toBe(false);
    expect(alterac.blocks!(match, NORTH, 'horde')).toBe(false);
  });
});

const V = B.av;
const A_CAPTURE = B.arathi.captureMs;
