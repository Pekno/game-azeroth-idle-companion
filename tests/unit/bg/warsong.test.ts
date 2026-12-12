import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch, matchStep, matchView } from '../../../src/sim/bg/engine.ts';
import { fightsStep } from '../../../src/sim/bg/fights.ts';
import { bgEnd, bgOrder } from '../../../src/sim/bg/hero.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import { travelMs } from '../../../src/sim/bg/map.ts';
import type { BgPlayer, Match } from '../../../src/sim/bg/types.ts';
import { warsong } from '../../../src/sim/bg/warsong.ts';
import type { Game } from '../../../src/sim/game.ts';
import { killHonor } from '../../../src/sim/honor.ts';
import { diplomacyK } from '../../../src/sim/racial-world.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { statOf } from '../../../src/sim/stats.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:2')!;
const B = CONFIG.bg;
const W = B.warsong;

/** A hero of 60 in a Warsong Gulch match, the gates open and every player parked dead, to be placed by hand (no wave raises them). */
const open = (seed = 4): { g: Game; match: Match } => {
  const g = game(seed);
  g.player.level = 60;
  const match = createMatch(g, DEF, warsong, seed, rollTeams(g, new Rng(seed), DEF));
  g.match = match;
  g.mode = 'bg';
  match.open = true;
  match.time = B.prepMs;
  match.openedAt = B.prepMs + 500;
  for (const p of match.players) p.state = 'dead';
  return { g, match };
};
const place = (match: Match, side: string, at: string, n = 1): BgPlayer[] => {
  const list = match.players.filter((p) => p.team === side && p.state === 'dead' && !p.me).slice(0, n);
  for (const p of list) Object.assign(p, { state: 'idle', place: at, hp: 100, mana: 100, to: null, path: [], target: null });
  return list;
};
const flags = (match: Match) => match.flags!;
const step = (g: Game, match: Match, ms = 1000): void => warsong.step(g, match, ms);
const events = (g: Game) => g.takeEvents().filter((e) => e.type.startsWith('bg'));

describe('Warsong Gulch: the map', () => {
  it('has the two rooms, the middle between them and the two starts', () => {
    const { match } = open();
    expect(match.places.map((p) => p.id).sort()).toEqual(['mid', 'room:alliance', 'room:horde', 'start:alliance', 'start:horde']);
    const [a, h, m] = ['room:alliance', 'room:horde', 'mid'].map((id) => match.places.find((p) => p.id === id)!);
    expect(a!.at).toEqual(DEF.flags!.alliance.at);
    expect(m!.kind).toBe('mid');
    expect(m!.at[0]).toBeCloseTo((a!.at[0] + h!.at[0]) / 2);
    expect(m!.map[1]).toBeCloseTo((a!.map[1] + h!.map[1]) / 2);
    expect(warsong.route!(match, 'room:horde', 'room:alliance')).toEqual(['mid', 'room:alliance']);
    expect(warsong.route!(match, 'start:alliance', 'room:horde')).toEqual(['room:alliance', 'mid', 'room:horde']);
    expect(warsong.route!(match, 'mid', 'room:horde')).toEqual(['room:horde']);
  });

  it('refuses a battleground with no flags', () => {
    const arathi = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
    expect(() => warsong.places(arathi)).toThrow(/no flags/);
  });
});

describe('Warsong Gulch: the flags', () => {
  it('lets a lone attacker take the flag, and a second one not', () => {
    const { g, match } = open();
    const [a, b] = place(match, 'alliance', 'room:horde', 2);
    step(g, match);
    expect(flags(match).horde).toMatchObject({ state: 'carried', carrier: a!.name });
    expect(b!.state).toBe('idle');
    expect(events(g)).toContainEqual({ type: 'bgFlagTaken', bg: 'bg:2', flag: 'horde', by: a!.name });
  });

  it('seats an attacker who faces an idle defender, and he takes nothing', () => {
    const { g, match } = open();
    place(match, 'alliance', 'room:horde');
    place(match, 'horde', 'room:horde');
    fightsStep(g, match);
    step(g, match);
    expect(match.fights).toHaveLength(1);
    expect(flags(match).horde.state).toBe('home');
  });

  it('has the carrier walk home on foot through the middle', () => {
    const { g, match } = open();
    const [c] = place(match, 'alliance', 'room:horde');
    step(g, match);
    expect(warsong.onFoot!(match, c!)).toBe(true);
    matchStep(g, match, 1000);
    expect(c).toMatchObject({ state: 'walk', to: 'mid', path: ['room:alliance'] });
    const leg = travelMs(match.places.find((p) => p.id === 'room:horde')!, match.places.find((p) => p.id === 'mid')!, 60, true);
    expect(c!.arriveAt - match.time).toBeGreaterThanOrEqual(leg - 1000);
    // twice as slow as a mount at 60
    expect(Math.abs(leg - 2 * travelMs(match.places.find((p) => p.id === 'room:horde')!, match.places.find((p) => p.id === 'mid')!, 60))).toBeLessThanOrEqual(1);
    expect(matchView(match).flags!.horde.state).toBe('carried');
    expect(matchView(match).flags!.horde.pos).toEqual(matchView(match).players.find((p) => p.name === c!.name)!.pos);
  });

  it('captures only with the own flag at home, scores, and brings the flag back after 23 s', () => {
    const { g, match } = open();
    const [c] = place(match, 'alliance', 'room:horde');
    step(g, match);
    c!.place = 'room:alliance';
    flags(match).alliance = { state: 'dropped', carrier: null, place: 'mid', left: 5000, deaths: 0 };
    step(g, match, 1000);
    expect(match.score.alliance).toBe(0);
    step(g, match, 4000); // the own flag goes home by itself, and the carrier captures in the same step
    expect(match.score.alliance).toBe(1);
    expect(c!.feats[0]).toBe(1);
    expect(flags(match).horde).toMatchObject({ state: 'back', carrier: null, place: 'room:horde' });
    expect(events(g)).toContainEqual({ type: 'bgCapture', bg: 'bg:2', flag: 'horde', side: 'alliance', by: c!.name });
    step(g, match, W.respawnMs - 1000);
    expect(flags(match).horde.state).toBe('back');
    step(g, match, 1000);
    expect(flags(match).horde.state).toBe('home');
  });

  it('drops the flag with a dead carrier and sends it home after 10 s', () => {
    const { g, match } = open();
    const [c] = place(match, 'alliance', 'mid');
    flags(match).horde = { state: 'carried', carrier: c!.name, place: 'mid', left: 0, deaths: 0 };
    c!.state = 'dead';
    step(g, match);
    expect(flags(match).horde).toMatchObject({ state: 'dropped', carrier: null, place: 'mid', left: W.dropMs });
    expect(events(g)).toContainEqual({ type: 'bgFlagDropped', bg: 'bg:2', flag: 'horde', by: c!.name });
    step(g, match, W.dropMs - 1000);
    expect(flags(match).horde.state).toBe('dropped');
    step(g, match, 1000);
    expect(flags(match).horde.state).toBe('home');
    expect(events(g)).toContainEqual({ type: 'bgFlagReturned', bg: 'bg:2', flag: 'horde', by: null });
  });

  it('has a defender standing on the dropped flag return it, an attacker take it', () => {
    const { g, match } = open();
    const [d] = place(match, 'horde', 'mid');
    flags(match).horde = { state: 'dropped', carrier: null, place: 'mid', left: 5000, deaths: 0 };
    step(g, match);
    expect(flags(match).horde.state).toBe('home');
    expect(d!.feats[1]).toBe(1);
    d!.state = 'dead';
    const [t] = place(match, 'alliance', 'mid');
    flags(match).horde = { state: 'dropped', carrier: null, place: 'mid', left: 5000, deaths: 0 };
    step(g, match);
    expect(flags(match).horde).toMatchObject({ state: 'carried', carrier: t!.name });
  });

  it('makes exactly one draw on a contested drop', () => {
    const { g, match } = open();
    const [c] = place(match, 'alliance', 'mid');
    const own = place(match, 'horde', 'mid', 2);
    const foe = place(match, 'alliance', 'mid', 1);
    for (const p of [...own, ...foe]) p.state = 'fight';
    flags(match).horde = { state: 'carried', carrier: c!.name, place: 'mid', left: 0, deaths: 0 };
    c!.state = 'dead';
    match.rng = new Rng(7);
    const mirror = new Rng(7);
    const win = mirror.chance(2 / 3);
    step(g, match);
    expect(match.rng.state).toBe(mirror.state);
    if (win) expect(flags(match).horde).toMatchObject({ state: 'home' });
    else expect(flags(match).horde).toMatchObject({ state: 'carried', carrier: foe[0]!.name });
  });

  it('has the third capture win, the cap give the leader, and equal scores a draw', () => {
    const { match } = open();
    match.score.alliance = 2;
    expect(warsong.winner(match)).toBeNull();
    match.score.alliance = W.win;
    expect(warsong.winner(match)).toBe('alliance');
    match.score = { alliance: 1, horde: 2 };
    expect(warsong.winner(match)).toBeNull();
    match.time = W.capMs;
    expect(warsong.winner(match)).toBe('horde');
    match.score = { alliance: 1, horde: 1 };
    expect(warsong.winner(match)).toBe('draw');
  });

  it('warns once when a side reaches two captures', () => {
    const { g, match } = open();
    match.score.horde = W.nearWin;
    step(g, match);
    step(g, match);
    expect(events(g).filter((e) => e.type === 'bgNear')).toHaveLength(1);
  });
});

/** The hero's seat, the foe's side and a flag in a state, for the picks and the order. */
const hero = (match: Match): BgPlayer => match.players.find((p) => p.me)!;
const foeOf = (match: Match): 'alliance' | 'horde' => (match.hero === 'alliance' ? 'horde' : 'alliance');
const carry = (match: Match, flag: 'alliance' | 'horde', p: BgPlayer, at = p.place): void => {
  flags(match)[flag] = { state: 'carried', carrier: p.name, place: at, left: 0, deaths: p.deaths };
};
/** Mates of `side` put idle at `at` (the hero left dead). */
const mates = (match: Match, side: string, at: string, n: number): BgPlayer[] => place(match, side, at, n);

describe('Warsong Gulch: the picks', () => {
  it('goes for the own flag when the enemy carries it, or when it lies where he arrives before it goes home', () => {
    const { match } = open();
    const [p, c] = mates(match, 'alliance', 'room:alliance', 2) as [BgPlayer, BgPlayer];
    const [e] = mates(match, 'horde', 'room:horde', 1) as [BgPlayer];
    carry(match, 'alliance', e);
    expect(warsong.goodMove(match, p)).toBe('flag:alliance');
    flags(match).alliance = { state: 'dropped', carrier: null, place: 'room:alliance', left: 5000, deaths: 0 };
    expect(warsong.goodMove(match, p)).toBe('flag:alliance');
    flags(match).alliance = { state: 'dropped', carrier: null, place: 'room:horde', left: 5000, deaths: 0 };
    expect(warsong.goodMove(match, p)).not.toBe('flag:alliance'); // too far inside 5 s
    void c;
  });

  it('escorts his side\'s carrier: a healer always, the others while fewer than two aim at him', () => {
    const { match } = open();
    const list = mates(match, 'alliance', 'mid', 5);
    const [c, a, b, d] = list as [BgPlayer, BgPlayer, BgPlayer, BgPlayer];
    carry(match, 'horde', c);
    for (const p of list) p.role = 'dps';
    a.target = 'flag:horde';
    expect(warsong.goodMove(match, d)).toBe('flag:horde'); // one escort so far
    b.target = 'flag:horde';
    expect(warsong.goodMove(match, d)).not.toBe('flag:horde'); // two already
    d.role = 'heal';
    expect(warsong.goodMove(match, d)).toBe('flag:horde');
  });

  it('defends the own room until three of his side stand in or walk to it, then goes for the flag', () => {
    const { match } = open();
    const [p, ...rest] = mates(match, 'alliance', 'start:alliance', 5) as BgPlayer[];
    for (const o of [p!, ...rest]) o.role = 'dps';
    expect(warsong.goodMove(match, p!)).toBe('room:alliance');
    rest[0]!.place = 'room:alliance';
    rest[1]!.place = 'mid';
    Object.assign(rest[1]!, { state: 'walk', to: 'room:alliance', path: [] });
    expect(warsong.goodMove(match, p!)).toBe('room:alliance'); // two so far
    rest[2]!.place = 'room:alliance';
    expect(warsong.goodMove(match, p!)).toBe('flag:horde');
  });
});

describe('Warsong Gulch: the order and the pay', () => {
  it('allows an order on a flag or the middle only; the enemy flag is an attack', () => {
    const { match } = open();
    const foe = foeOf(match);
    expect(warsong.canOrder(match, `flag:${foe}`)).toEqual({ attack: true });
    expect(warsong.canOrder(match, `flag:${match.hero}`)).toEqual({ attack: false });
    expect(warsong.canOrder(match, 'mid')).toEqual({ attack: false });
    expect(warsong.canOrder(match, `room:${foe}`)).toBeNull();
    expect(warsong.canOrder(match, 'start:alliance')).toBeNull();
    expect(warsong.orderDone(match, { place: `flag:${foe}`, attack: true })).toBe(false);
  });

  it('sends the hero to the enemy room, then to the carrier, then to the drop', () => {
    const { g, match } = open();
    const foe = foeOf(match);
    const h = hero(match);
    Object.assign(h, { state: 'idle', place: `start:${match.hero}`, hp: 100, mana: 100 });
    expect(bgOrder(g, `flag:${foe}`)).toBe(true);
    expect(h.state).toBe('walk');
    expect([h.to, ...h.path].pop()).toBe(`room:${foe}`);
    const [ally] = mates(match, match.hero, 'mid', 1) as [BgPlayer];
    carry(match, foe, ally);
    expect(warsong.locate!(match, h, `flag:${foe}`)).toBe('mid');
    ally.state = 'dead';
    flags(match)[foe] = { state: 'dropped', carrier: null, place: 'mid', left: 5000, deaths: 0 };
    expect(warsong.locate!(match, h, `flag:${foe}`)).toBe('mid');
  });

  it('chases the carrier when the order is on his own flag', () => {
    const { g, match } = open();
    const foe = foeOf(match);
    const h = hero(match);
    Object.assign(h, { state: 'idle', place: `room:${match.hero}`, hp: 100, mana: 100 });
    const [e] = mates(match, foe, 'mid', 1) as [BgPlayer];
    carry(match, match.hero, e);
    expect(bgOrder(g, `flag:${match.hero}`)).toBe(true);
    expect([h.to, ...h.path].pop()).toBe('mid');
  });

  it('keeps the order through the hero\'s own carry and capture', () => {
    const { g, match } = open();
    const foe = foeOf(match);
    const h = hero(match);
    Object.assign(h, { state: 'idle', place: `room:${foe}`, hp: 100, mana: 100, to: null, path: [], target: null });
    bgOrder(g, `flag:${foe}`);
    step(g, match);
    expect(flags(match)[foe]).toMatchObject({ state: 'carried', carrier: h.name });
    expect(match.order).toMatchObject({ place: `flag:${foe}`, attack: true });
    Object.assign(h, { state: 'idle', place: `room:${match.hero}`, to: null, path: [] });
    step(g, match);
    expect(match.score[match.hero]).toBe(1);
    expect(match.order).toMatchObject({ place: `flag:${foe}` });
    expect(warsong.orderDone(match, match.order!)).toBe(false);
  });

  it('pays a capture once: 35 reputation before Diplomacy and two kills\' honor', () => {
    const { g, match } = open();
    const faction = DEF.factions[match.hero];
    const rep = () => g.player.reputations[faction] ?? 0;
    const [r0, p0] = [rep(), g.player.honor.points];
    warsong.paid(g, match);
    expect([rep(), g.player.honor.points]).toEqual([r0, p0]);
    match.score[match.hero] = 1;
    warsong.paid(g, match);
    warsong.paid(g, match);
    expect(match.bonus).toBe(1);
    expect(rep() - r0).toBeCloseTo(CONFIG.bg.rep.capture * diplomacyK(g), 5);
    const pts = killHonor(60, 60, 0, 1) * W.captureKills;
    expect(g.player.honor.points - p0).toBe(pts);
    expect(match.honorPts).toBe(pts);
    match.score[foeOf(match)] = 2; // the other side's captures pay nothing
    warsong.paid(g, match);
    expect(match.bonus).toBe(1);
  });
});

describe('Warsong Gulch: a whole match', () => {
  for (const seed of [1, 2, 3]) {
    it(`ends with a winner or the cap, seed ${seed}`, () => {
      const g = game(seed);
      g.player.level = 60;
      const match = createMatch(g, DEF, warsong, seed, rollTeams(g, new Rng(seed), DEF));
      g.match = match;
      g.mode = 'bg';
      let end: { score: [number, number]; won: boolean } | null = null;
      for (let t = 0; t <= W.capMs + 600_000 && g.match; t += 10_000) {
        g.advance(10_000);
        for (const e of g.takeEvents()) if (e.type === 'bgEnd') end = e;
      }
      expect(g.match).toBeNull();
      expect(end).not.toBeNull();
      const [mine, theirs] = end!.score;
      expect(statOf(g, 'bgMatches')).toBe(1);
      expect(end!.won).toBe(mine > theirs);
    }, 600_000);
  }
});

describe('Warsong Gulch: the win\'s honor', () => {
  const one = killHonor(60, 60, 0, 1) * W.winKills;
  const end = (win: 'hero' | 'foe' | 'draw', quit = false, forfeit = false) => {
    const { g, match } = open();
    match.winner = win === 'hero' ? match.hero : win === 'foe' ? foeOf(match) : 'draw';
    const before = g.player.honor.points;
    g.takeEvents();
    bgEnd(g, match, quit, forfeit);
    const e = g.takeEvents().find((x) => x.type === 'bgEnd') as { view: { honorPts: number } };
    return { gain: g.player.honor.points - before, match, e };
  };

  it('pays a win one kill\'s honor of his level, in the event and the match\'s total', () => {
    const { gain, match, e } = end('hero');
    expect(one).toBeGreaterThan(0);
    expect(gain).toBe(one);
    expect(match.honorPts).toBe(one);
    // the event's view and the night's result (nightResult reads match.honorPts) carry the win
    expect(e.view.honorPts).toBe(match.honorPts);
  });

  it('pays a loss, a draw, a desertion and a forfeit nothing', () => {
    expect(end('foe').gain).toBe(0);
    expect(end('draw').gain).toBe(0);
    expect(end('hero', true).gain).toBe(0);
    expect(end('hero', false, true).gain).toBe(0);
  });
});
