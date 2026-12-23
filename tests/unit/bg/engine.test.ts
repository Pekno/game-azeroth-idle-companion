import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch, matchStep, matchView, orderTo, placeOf } from '../../../src/sim/bg/engine.ts';
import { placesOf, startsOf, withGraveyards, travelMs } from '../../../src/sim/bg/map.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { BgRules } from '../../../src/sim/bg/types.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
/** Rules that hold no base and never end: the engine alone. */
const STUB: BgRules = {
  places: placesOf,
  setup: () => {},
  step: () => {},
  goodMove: (m, p) => m.places.find((pl) => pl.kind === 'base' && pl.id !== p.place)!.id,
  winner: () => null,
  graveyardSide: () => null,
  feats: ['assaults', 'defends'],
  paid: () => {},
  canOrder: () => null,
  orderDone: () => false,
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
    expect([me0.kills, me0.deaths, ...me0.feats, me0.rise]).toEqual([0, 0, 0, 0, null]);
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

/** Three places in a line: the two starts and a middle. Aims `flag:<side>` stand for the start of that side's enemy (a place that moves with `aimAt`). */
const LINE = (opts: { aimAt?: () => string; foot?: () => boolean; forced?: (p: { me?: true }) => string | null } = {}): BgRules => ({
  ...STUB,
  goodMove: () => 'mid',
  places: (def) => {
    const [a, h] = startsOf(def);
    const mid = { id: 'mid', name: 'Middle', at: [(a!.at[0] + h!.at[0]) / 2, (a!.at[1] + h!.at[1]) / 2] as [number, number], kind: 'mid' as const, graveyard: null, map: [0.5, 0.5] as [number, number] };
    return withGraveyards([a!, mid, h!], def);
  },
  route: (_m, from, to) => {
    const line = ['start:alliance', 'mid', 'start:horde'];
    const i = line.indexOf(from), j = line.indexOf(to);
    return i < j ? line.slice(i + 1, j + 1) : line.slice(j, i).reverse();
  },
  locate: (_m, _p, aim) => (aim === 'aim' ? opts.aimAt?.() ?? 'start:horde' : null),
  onFoot: () => opts.foot?.() ?? false,
  forced: (_m, p) => opts.forced?.(p) ?? null,
});
const line = (opts?: Parameters<typeof LINE>[0], level = 60) => {
  const g = game(1);
  g.player.level = level;
  const match = createMatch(g, DEF, LINE(opts), 1, rollTeams(g, new Rng(1), DEF));
  for (const p of match.players) p.pickedAt = 1e12; // no pick of its own
  matchStep(g, match, CONFIG.bg.prepMs);
  return { g, match, a: match.players.find((p) => p.team === 'alliance' && !p.me)!, h: match.players.find((p) => p.team === 'horde')! };
};

/** An order after which the player picks nothing of his own. */
const go = (match: ReturnType<typeof line>['match'], p: ReturnType<typeof line>['a'], to: string) => {
  orderTo(match, p, to);
  p.pickedAt = 1e12;
};

describe('rules that give the places and the routes', () => {
  it('walks two legs through the middle, `pos` moving along each', () => {
    const { g, match, a } = line();
    for (const p of match.players) if (p !== a) p.state = 'prep'; // alone on the map
    a.target = null;
    go(match, a, 'start:horde');
    expect([a.to, a.path]).toEqual(['mid', ['start:horde']]);
    const leg1 = travelMs(placeOf(match, 'start:alliance'), placeOf(match, 'mid'), 60);
    const idx = match.players.indexOf(a);
    matchStep(g, match, Math.floor(leg1 / 2000) * 1000);
    const [x] = matchView(match).players[idx]!.pos;
    expect(x).toBeGreaterThan(placeOf(match, 'start:alliance').map[0]);
    expect(x).toBeLessThan(0.5);
    matchStep(g, match, leg1);
    expect([a.place, a.to, a.state]).toEqual(['mid', 'start:horde', 'walk']);
    matchStep(g, match, travelMs(placeOf(match, 'mid'), placeOf(match, 'start:horde'), 60) + 2000);
    expect([a.place, a.state, a.target]).toEqual(['start:horde', 'idle', null]);
  });
  it('stops at the middle when an enemy stands there', () => {
    const { g, match, a, h } = line();
    // (A weaker enemy: the test is about the stop, not about who wins a duel of two 60s, which the casts' pushback turned, #579.)
    Object.assign(h, { place: 'mid', state: 'idle', target: 'mid', level: 50 });
    go(match, a, 'start:horde');
    matchStep(g, match, 120_000);
    expect([a.place, a.state, a.path, a.target]).toEqual(['mid', 'idle', [], null]);
  });
  it('turns at the next place when an aim moves', () => {
    let at = 'start:horde';
    const { g, match, a } = line({ aimAt: () => at });
    go(match, a, 'aim');
    expect(a.to).toBe('mid');
    at = 'start:alliance';
    matchStep(g, match, travelMs(placeOf(match, 'start:alliance'), placeOf(match, 'mid'), 60) + 2000);
    expect(a.target).toBe('aim');
    expect([a.place, a.to]).toEqual(['mid', 'start:alliance']);
    matchStep(g, match, travelMs(placeOf(match, 'mid'), placeOf(match, 'start:alliance'), 60) + 1000);
    expect([a.place, a.state, a.target]).toEqual(['start:alliance', 'idle', null]);
  });
  it('sends a forced player at once, with no draw', () => {
    const { g, match, a } = line({ forced: (p) => (p.me ? null : 'mid') });
    const before = match.rng.state;
    matchStep(g, match, 2000);
    expect([a.to, a.target]).toEqual(['mid', 'mid']);
    const state = match.players.filter((p) => p.state === 'walk').length;
    expect(state).toBeGreaterThan(0);
    // the other players (not forced) have not drawn either: pickedAt is far ahead
    expect(match.rng.state).toBe(before);
  });
  it('walks a level 60 on foot at the speed of a level 1', () => {
    const mounted = line();
    const foot = line({ foot: () => true });
    go(mounted.match, mounted.a, 'mid');
    go(foot.match, foot.a, 'mid');
    expect(foot.a.arriveAt - foot.match.time).toBe(2 * (mounted.a.arriveAt - mounted.match.time));
  });
});
