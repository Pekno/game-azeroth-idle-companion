import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch, matchStep, matchView, orderTo, placeOf } from '../../../src/sim/bg/engine.ts';
import { placesOf, travelMs } from '../../../src/sim/bg/map.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { BgRules } from '../../../src/sim/bg/types.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
/** Rules that hold no base and never end: the engine alone. */
const STUB: BgRules = {
  setup: () => {},
  step: () => {},
  goodMove: (m, p) => m.places.find((pl) => pl.kind === 'base' && pl.id !== p.place)!.id,
  winner: () => null,
  graveyardSide: () => null,
};
const make = (seed: number, level = 60) => {
  const g = game(seed);
  g.player.level = level;
  const teams = rollTeams(g, new Rng(seed), DEF);
  return { g, match: createMatch(g, DEF, STUB, seed, teams) };
};

describe('the map', () => {
  it('has Arathi Basin\'s seven places and a place for every graveyard', () => {
    const places = placesOf(DEF);
    expect(places.filter((p) => p.kind === 'base')).toHaveLength(5);
    expect(places.filter((p) => p.kind === 'start')).toHaveLength(2);
    const ids = places.flatMap((p) => (p.graveyard ? [p.graveyard.id] : []));
    for (const gy of DEF.graveyards) expect(ids).toContain(gy.id);
    expect(places.find((p) => p.id === 'start:alliance')!.graveyard!.side).toBe('alliance');
  });
  it('travels symmetrically, and a level 60 crosses in half a level 20\'s time', () => {
    const [a, b] = placesOf(DEF).filter((p) => p.kind === 'start');
    expect(travelMs(a!, b!, 30)).toBe(travelMs(b!, a!, 30));
    expect(travelMs(a!, b!, 60) * 2).toBeCloseTo(travelMs(a!, b!, 20), -2);
    expect(travelMs(a!, a!, 20)).toBe(0);
  });
});

describe('the engine', () => {
  it('holds everyone at the starts until the gates open at 120 s', () => {
    const { g, match } = make(1);
    matchStep(g, match, CONFIG.bg.prepMs - 1000);
    expect(match.open).toBe(false);
    expect(match.players.every((p) => p.place === `start:${p.team}` && p.state === 'prep')).toBe(true);
    const ev = g.takeEvents().filter((e) => e.type === 'bgGates');
    expect(ev).toHaveLength(0);
    matchStep(g, match, 1000);
    expect(match.open).toBe(true);
    expect(g.takeEvents().filter((e) => e.type === 'bgGates')).toHaveLength(1);
  });
  it('takes a player across the map in travelMs', () => {
    const { g, match } = make(2);
    matchStep(g, match, CONFIG.bg.prepMs);
    const p = match.players[3]!;
    const to = placeOf(match, 'start:' + (p.team === 'alliance' ? 'horde' : 'alliance'));
    const ms = travelMs(placeOf(match, p.place), to, p.level);
    const t0 = match.time;
    orderTo(match, p, to.id);
    expect(p.arriveAt).toBe(t0 + ms);
    p.pickedAt = 1e12; // no new choice meanwhile
    matchStep(g, match, ms - 2000);
    expect(p.state).toBe('walk');
    matchStep(g, match, 3000);
    expect(p.state).toBe('idle');
    expect(p.place).toBe(to.id);
  });
  it('gives the same view for the same seed, and never advances the game\'s streams', () => {
    const a = make(5), b = make(5), fresh = game(5);
    matchStep(a.g, a.match, 300_000);
    matchStep(b.g, b.match, 300_000);
    expect(matchView(a.match)).toEqual(matchView(b.match));
    expect(matchView(a.match).players.some((p) => p.state === 'walk' || p.place !== `start:${p.team}`)).toBe(true);
    expect(a.g.rng.zone.next()).toBe(fresh.rng.zone.next());
  });
  it('reads places, counters and the order in the view, and moves `pos` from the start to the destination', () => {
    const { g, match } = make(2);
    const v0 = matchView(match);
    expect(v0.places).toHaveLength(7);
    expect(v0.prepLeft).toBe(CONFIG.bg.prepMs);
    expect(v0.nextWave).toBe(0);
    expect(v0.order).toBeNull();
    const me0 = v0.players.find((p) => p.me)!;
    expect([me0.kills, me0.deaths, me0.assaults, me0.defends, me0.rise]).toEqual([0, 0, 0, 0, null]);
    matchStep(g, match, CONFIG.bg.prepMs);
    expect(matchView(match).prepLeft).toBe(0);
    expect(matchView(match).nextWave).toBeGreaterThan(0);
    const p = match.players[3]!;
    const to = placeOf(match, 'start:' + (p.team === 'alliance' ? 'horde' : 'alliance'));
    const from = placeOf(match, p.place);
    const ms = travelMs(from, to, p.level);
    orderTo(match, p, to.id);
    p.pickedAt = 1e12;
    const at = () => matchView(match).players[3]!.pos;
    expect(at()).toEqual(from.map);
    matchStep(g, match, Math.floor(ms / 2000) * 1000);
    const mid = at();
    expect(mid[0] === from.map[0] && mid[1] === from.map[1]).toBe(false);
    matchStep(g, match, ms);
    expect(at()).toEqual(to.map);
  });
});
