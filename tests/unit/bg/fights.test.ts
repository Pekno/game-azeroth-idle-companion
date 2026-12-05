import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch, matchStep } from '../../../src/sim/bg/engine.ts';
import { arathi } from '../../../src/sim/bg/arathi.ts';
import { fightsStep, wavesStep } from '../../../src/sim/bg/fights.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import type { PvpSide } from '../../../src/content/types.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
const B = CONFIG.bg;

/** A match with the gates open, every player parked dead, to be placed by hand. */
const make = (seed = 1) => {
  const g = game(seed);
  g.player.level = 60;
  const match = createMatch(g, DEF, arathi, seed, rollTeams(g, new Rng(seed), DEF));
  match.open = true;
  match.openedAt = B.prepMs;
  match.time = B.prepMs;
  for (const p of match.players) p.state = 'dead';
  return { g, match };
};
const base = (match: Match, i: number) => match.places.filter((p) => p.kind === 'base')[i]!.id;
const put = (match: Match, side: PvpSide, at: string, n: number) => {
  const free = match.players.filter((p) => p.team === side && p.state === 'dead').slice(0, n);
  for (const p of free) Object.assign(p, { state: 'idle', place: at, hp: 100, mana: 100, to: null });
  return free;
};
const step = (g: ReturnType<typeof make>['g'], match: Match) => { match.time += B.stepMs; fightsStep(g, match); wavesStep(g, match); };

describe('fights at a place', () => {
  it('seats 5 against 3 of 7 against 3 and brings the others in as seats open', () => {
    const { g, match } = make();
    const b = base(match, 0);
    put(match, match.hero, b, 7);
    put(match, match.hero === 'alliance' ? 'horde' : 'alliance', b, 3);
    step(g, match);
    expect(match.fights).toHaveLength(1);
    const f = match.fights[0]!;
    expect(f.combat.party.filter((u) => u.kind !== 'pet')).toHaveLength(5);
    expect(f.combat.foes.filter((u) => u.kind !== 'pet')).toHaveLength(3);
    expect(match.players.filter((p) => p.state === 'fight')).toHaveLength(8);
    // Wound the 2 who wait, then the seated: seats free up and the waiting come in.
    for (const p of match.players) if (p.team === match.hero && p.state === 'fight') p.hp = 1;
    for (const u of f.combat.party) if (u.kind !== 'pet') u.hp = Math.min(u.hp, 5);
    let deaths = 0;
    const seated = new Set<string>(f.seats.keys());
    for (let i = 0; i < 400 && match.fights.length; i++) {
      step(g, match);
      for (const id of f.seats.keys()) seated.add(id);
      deaths = match.players.filter((p) => p.state === 'dead').length;
    }
    expect(deaths).toBeGreaterThan(0);
    // the fight lasted longer than 5 players' worth: more than 5 of the hero's side took part, or the 3 fell
    expect([...f.seats.values()].filter((p) => p.team === match.hero).length).toBeGreaterThan(5);
    expect(seated.size).toBeGreaterThan(8);
  });

  it('raises a dead player at a multiple of 30 s after the gates, at full life, at a graveyard of his side', () => {
    const { g, match } = make();
    const [p] = put(match, 'alliance', base(match, 0), 1);
    p!.state = 'dead';
    p!.hp = 0;
    const seen: number[] = [];
    for (let i = 0; i < 61; i++) {
      step(g, match);
      if ((p!.state as string) === 'idle') { seen.push(match.time - B.prepMs); break; }
    }
    expect(seen).toEqual([B.waveMs]);
    expect(p!.hp).toBe(100);
    const place = match.places.find((pl) => pl.id === p!.place)!;
    expect(place.graveyard).not.toBeNull();
    expect(arathi.graveyardSide(match, place)).toBe('alliance');
  });

  it('moves the dead of a lost base to another graveyard', () => {
    const { g, match } = make();
    const b = base(match, 0);
    const [p] = put(match, 'alliance', b, 1);
    p!.state = 'dead';
    match.bases[b]!.holder = 'horde';
    for (let i = 0; i < 40 && (p!.state as string) === 'dead'; i++) step(g, match);
    expect(p!.state as string).toBe('idle');
    expect(p!.place).not.toBe(b);
    expect(arathi.graveyardSide(match, match.places.find((pl) => pl.id === p!.place)!)).toBe('alliance');
  });
});

describe('a whole match', () => {
  const play = () => {
    const g = game(1);
    g.player.level = 60;
    const match = createMatch(g, DEF, arathi, 1, rollTeams(g, new Rng(1), DEF));
    for (let i = 0; i < 45 * 60 && !match.winner; i++) matchStep(g, match, 1000);
    return match;
  };
  it('ends with a winner at 2,000 in under 45 min, with no stalemate, and is the same twice', () => {
    const a = play();
    expect(a.winner).not.toBeNull();
    expect(Math.max(a.score.alliance, a.score.horde)).toBeGreaterThanOrEqual(B.arathi.win);
    expect(a.time).toBeLessThan(45 * 60_000);
    expect(a.stalemates).toBe(0);
    const b = play();
    expect([b.score, b.time]).toEqual([a.score, a.time]);
  }, 300_000);
});

describe('the per-player counters', () => {
  it('counts, over a whole match, the kills of one side as the deaths of the other', () => {
    const g = game(1);
    g.player.level = 60;
    const match = createMatch(g, DEF, arathi, 1, rollTeams(g, new Rng(1), DEF));
    for (let i = 0; i < 45 * 60 && !match.winner; i++) matchStep(g, match, 1000);
    const sum = (side: PvpSide, k: 'kills' | 'deaths') => match.players.filter((p) => p.team === side).reduce((n, p) => n + p[k], 0);
    expect(sum('alliance', 'deaths') + sum('horde', 'deaths')).toBeGreaterThan(0);
    // Every fall is a killing blow of the other side (a death with no killer, a pet's included, credits its owner).
    expect(sum('alliance', 'kills')).toBeLessThanOrEqual(sum('horde', 'deaths'));
    expect(sum('horde', 'kills')).toBeLessThanOrEqual(sum('alliance', 'deaths'));
    expect(sum('alliance', 'kills') + sum('horde', 'kills')).toBeGreaterThan(0);
  }, 300_000);
});
