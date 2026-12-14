import { describe, expect, it } from 'vitest';
import type { PvpSide } from '../../../src/content/types.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch, matchStep } from '../../../src/sim/bg/engine.ts';
import { fightsStep } from '../../../src/sim/bg/fights.ts';
import { startsOf } from '../../../src/sim/bg/map.ts';
import { withGraveyards } from '../../../src/sim/bg/map.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { BgNpc, BgRules, Match } from '../../../src/sim/bg/types.ts';
import type { Game } from '../../../src/sim/game.ts';
import { fingerprint } from '../../../src/sim/headless.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
const B = CONFIG.bg;
/** A level-62 elite of the world with a life that lasts: Drek'Thar. */
const BOSS = 'npc:11946';
const SEATS = 15;

/** A test-only rule set of two places (`a`, `b`) between the starts; nothing scores, nothing ends. */
const STUB: BgRules = {
  places: (def) => {
    const [a, h] = startsOf(def);
    const at = (id: string, x: number): BgNpcPlace => ({ id, name: id.toUpperCase(), at: [a!.at[0] + (h!.at[0] - a!.at[0]) * x, a!.at[1] + (h!.at[1] - a!.at[1]) * x], kind: 'base', graveyard: null, map: [x, 0.5] });
    return withGraveyards([a!, at('a', 0.33), at('b', 0.66), h!], def);
  },
  setup: () => {},
  step: () => {},
  goodMove: () => 'a',
  winner: () => null,
  graveyardSide: () => null,
  feats: [],
  paid: () => {},
  canOrder: () => null,
  orderDone: () => false,
  seats: () => SEATS,
};
type BgNpcPlace = ReturnType<BgRules['places']>[number];

/** A match with the gates open, every player parked dead; `hero` is the side the hero's team is on. */
const make = (hero: PvpSide, seed = 1): { g: Game; match: Match } => {
  const g = game(seed, hero === 'horde' ? { race: 'orc', cls: 'Guerrier' } : {});
  g.player.level = 60;
  const match = createMatch(g, DEF, STUB, seed, rollTeams(g, new Rng(seed), DEF));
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
const npc = (match: Match, side: PvpSide, place: string, over: Partial<BgNpc> = {}): BgNpc => {
  const n: BgNpc = { id: `n${match.npcs.length}`, npc: BOSS, name: 'Boss', side, place, kind: 'general', hp: 100, dead: false, ...over };
  match.npcs.push(n);
  return n;
};
const step = (g: Game, match: Match, n = 1): void => { for (let i = 0; i < n; i++) { match.time += B.stepMs; fightsStep(g, match); } };
const other = (s: PvpSide): PvpSide => (s === 'alliance' ? 'horde' : 'alliance');

describe.each(['alliance', 'horde'] as const)('NPCs in a fight (hero %s)', (hero) => {
  it.each([hero, other(hero)])('seats the NPC of %s past the cap, beside its own full side', (side) => {
    const { g, match } = make(hero);
    npc(match, side, 'a');
    put(match, side, 'a', 7);
    put(match, other(side), 'a', 3);
    step(g, match);
    const f = match.fights[0]!;
    const units = [...f.combat.party, ...f.combat.foes].filter((u) => u.kind !== 'pet');
    expect(units.filter((u) => f.npcs.has(u.id))).toHaveLength(1);
    expect(units.filter((u) => f.seats.has(u.id) && (side === hero ? f.combat.party : f.combat.foes).includes(u))).toHaveLength(B.fight.max);
    expect(units).toHaveLength(B.fight.max + 1 + 3);
  });

  it('seats 15 attackers against it and none past that', () => {
    const { g, match } = make(hero);
    const foe = other(hero);
    npc(match, foe, 'a');
    put(match, hero, 'a', 20);
    step(g, match);
    const f = match.fights[0]!;
    expect(f.combat.party.filter((u) => u.kind !== 'pet')).toHaveLength(SEATS);
    expect(f.combat.foes.filter((u) => u.kind !== 'pet')).toHaveLength(1);
  });
});

describe('an NPC\'s fight', () => {
  it('is not broken off at the fight\'s time limit while an NPC is seated', () => {
    const fight = B.fight as { maxMs: number };
    const was = fight.maxMs;
    fight.maxMs = 10_000;
    try {
      const { g, match } = make('alliance');
      npc(match, 'horde', 'a');
      put(match, 'alliance', 'a', 15);
      step(g, match, 40);
      expect(match.stalemates).toBe(0);
      expect(match.fights[0]?.t ?? 0).toBeGreaterThan(10_000);
    } finally {
      fight.maxMs = was;
    }
  });

  it('is whole again once the attackers have fallen or left', () => {
    const { g, match } = make('alliance');
    const n = npc(match, 'horde', 'a');
    put(match, 'alliance', 'a', 6);
    step(g, match, 20);
    const f = match.fights[0]!;
    const unit = [...f.combat.foes].find((u) => f.npcs.has(u.id))!;
    expect(unit.hp).toBeLessThan(unit.stats.hpMax);
    // (Six attackers fall to him: the fight ends with nobody of theirs standing.)
    for (let i = 0; i < 600 && match.fights.length; i++) step(g, match);
    expect(match.fights).toHaveLength(0);
    expect(n.dead).toBe(false);
    expect(n.hp).toBe(100);
  });

  it('stays dead once killed, and the event names it', () => {
    const { g, match } = make('alliance');
    const n = npc(match, 'horde', 'a', { npc: 'npc:3', kind: 'guard' });
    put(match, 'alliance', 'a', 5);
    g.takeEvents();
    step(g, match, 40);
    expect(n.dead).toBe(true);
    expect(g.takeEvents().filter((e) => e.type === 'bgNpcDead')).toEqual([{ type: 'bgNpcDead', bg: DEF.id, npc: 'npc:3', name: 'Boss', kind: 'guard', side: 'horde' }]);
    step(g, match, 10);
    expect(match.fights).toHaveLength(0);
    expect(n.dead).toBe(true);
    expect(match.players.some((p) => p.state === 'fight')).toBe(false);
  });

  it('stops a walker at a place where living enemy NPCs stand, unless the rules let him pass', () => {
    const run = (blocks: boolean | undefined) => {
      const g = game(1);
      g.player.level = 60;
      const rules: BgRules = { ...STUB, route: (_m, _f, to) => (to === 'b' ? ['a', 'b'] : [to]), ...(blocks === undefined ? {} : { blocks: () => blocks }) };
      const match = createMatch(g, DEF, rules, 1, rollTeams(g, new Rng(1), DEF));
      matchStep(g, match, B.prepMs);
      for (const p of match.players) p.pickedAt = 1e12;
      npc(match, other(match.hero), 'a');
      const p = match.players.find((x) => x.team === match.hero && !x.me)!;
      Object.assign(p, { state: 'walk', place: `start:${p.team}`, to: 'a', path: ['b'], arriveAt: match.time + 1 });
      matchStep(g, match, 600_000);
      return p;
    };
    expect(run(undefined).place).not.toBe('b');
    expect(run(true).place).not.toBe('b');
    expect(run(false).place).toBe('b');
  });

  it('is the same fight twice for one seed', () => {
    const play = (): string => {
      const { g, match } = make('alliance', 7);
      g.match = match;
      g.mode = 'bg';
      npc(match, 'horde', 'a');
      put(match, 'alliance', 'a', 10);
      put(match, 'horde', 'a', 3);
      step(g, match, 60);
      return fingerprint(g);
    };
    expect(play()).toBe(play());
  });
});
