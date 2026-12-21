import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch, matchStep } from '../../../src/sim/bg/engine.ts';
import { arathi } from '../../../src/sim/bg/arathi.ts';
import { fightsStep, wavesStep } from '../../../src/sim/bg/fights.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import type { PvpSide } from '../../../src/content/types.ts';
import { Game } from '../../../src/sim/game.ts';
import { fingerprint } from '../../../src/sim/headless.ts';
import { bgHero, bgHeroLife } from '../../../src/sim/bg/view.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game, saveWith } from '../helpers/content.ts';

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
  it('counts, over a whole match, kills that never exceed the other side\'s deaths', () => {
    const g = game(1);
    g.player.level = 60;
    const match = createMatch(g, DEF, arathi, 1, rollTeams(g, new Rng(1), DEF));
    for (let i = 0; i < 45 * 60 && !match.winner; i++) matchStep(g, match, 1000);
    const sum = (side: PvpSide, k: 'kills' | 'deaths') => match.players.filter((p) => p.team === side).reduce((n, p) => n + p[k], 0);
    expect(sum('alliance', 'deaths') + sum('horde', 'deaths')).toBeGreaterThan(0);
    // Not every fall has a killer (a damage over time whose caster is gone credits nobody), so the kills never exceed the other side's deaths.
    expect(sum('alliance', 'kills')).toBeLessThanOrEqual(sum('horde', 'deaths'));
    expect(sum('horde', 'kills')).toBeLessThanOrEqual(sum('alliance', 'deaths'));
    expect(sum('alliance', 'kills') + sum('horde', 'kills')).toBeGreaterThan(0);
  }, 300_000);
});

describe('a pet\'s killing blow', () => {
  it('is credited to its owner, and a fall with no killer to nobody', () => {
    // A fight of 5 against 5 on the first seed whose sides bring a pet.
    for (let seed = 1; seed < 40; seed++) {
      const { g, match } = make(seed);
      const b = base(match, 0);
      put(match, 'alliance', b, 5);
      put(match, 'horde', b, 5);
      step(g, match);
      const f = match.fights[0]!;
      const units = [...f.combat.units.values()];
      const pet = units.find((u) => u.kind === 'pet' && u.owner && f.seats.has(u.owner) && u.alive);
      if (!pet) continue;
      const owner = f.seats.get(pet.owner!)!;
      const victim = units.find((u) => u.kind !== 'pet' && u.alive && u.side !== pet.side)!;
      const victimPlayer = f.seats.get(victim.id)!;
      const kills = owner.kills;
      const deaths = victimPlayer.deaths;
      (f.combat as unknown as { fall(u: unknown, by: unknown): void }).fall(victim, pet);
      expect(victimPlayer.deaths).toBe(deaths + 1);
      expect(owner.kills).toBe(kills + 1);
      // The pet's owner is not the victim's: nobody else was credited.
      const other = [...f.seats.values()].filter((p) => p !== owner).reduce((n, p) => n + p.kills, 0);
      expect(other).toBe(0);
      return;
    }
    throw new Error('no seed in 1..39 seated a pet');
  }, 120_000);
});

describe('the hero\'s fight as the screen reads it', () => {
  /** A level 60 game in a match, with the combat log on or off. */
  const inMatch = (log: boolean): Game => {
    const g = new Game({ seed: 21, content: CONTENT, save: structuredClone(saveWith({ level: 60 })), combatLog: log });
    g.dispatch({ type: 'bgQueue', bg: 'bg:3' });
    for (let i = 0; i < 6 * 60 && g.mode !== 'bg'; i++) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    return g;
  };
  it('fills the game\'s ring only while the hero fights with the log on, and never with it off', () => {
    const run = (log: boolean) => {
      const g = inMatch(log);
      let fighting = 0;
      let idle = 0;
      let leaked = 0;
      for (let i = 0; i < 6000 && g.match; i++) {
        const had = !!bgHero(g)?.scene;
        const before = g.combat.seq;
        g.advance(100);
        const now = !!bgHero(g)?.scene;
        if (had && now) fighting += g.combat.seq - before;
        else if (!had && !now) { idle++; leaked += g.combat.seq - before; }
      }
      return { fighting, idle, leaked, log: g.combat.log.length };
    };
    const on = run(true);
    expect(on.fighting).toBeGreaterThan(0);
    expect(on.leaked).toBe(0);
    expect(on.idle).toBeGreaterThan(0);
    const off = run(false);
    expect(off).toMatchObject({ fighting: 0, leaked: 0, log: 0 });
  }, 300_000);

  it('holds the hero and the living enemy players in the scene, and a new key when a seat changes', () => {
    const g = inMatch(true);
    const keys = new Map<object, Set<object>>();
    const bad: string[] = [];
    for (let i = 0; i < 6000 && g.match; i++) {
      g.advance(100);
      const h = bgHero(g);
      if (!h?.scene) continue;
      const s = h.scene;
      keys.set(h.fight!, (keys.get(h.fight!) ?? new Set()).add(s.key));
      if (![...s.units.values()].some((m) => m.me)) bad.push('no hero');
      if (s.pvp.length !== s.foeIds.length) bad.push('lengths');
      if (s.pvp.some((p) => p.state !== 'fight')) bad.push('not living');
      s.foeIds.forEach((id, k) => { if (h.fight!.seats.get(id) !== s.pvp[k]) bad.push('order'); });
    }
    expect(bad).toEqual([]);
    // (A seat that changes in one fight is a new key in that same fight.)
    expect(Math.max(0, ...[...keys.values()].map((k) => k.size))).toBeGreaterThan(1);
    const h = bgHeroLife(g);
    if (g.match) expect(h).not.toBeNull();
  }, 300_000);

  it('keeps a raised player in the fight he joined when the one he fell in ends', () => {
    const g = inMatch(false);
    const bad: string[] = [];
    let raised = 0;
    for (let i = 0; i < 6000 && g.match; i++) {
      g.advance(100);
      const living = new Set<object>();
      const fallen = new Set<object>();
      for (const f of g.match?.fights ?? []) for (const [id, p] of f.seats) {
        if (!f.combat.units.get(id)!.alive) { fallen.add(p); continue; }
        if (p.state !== 'fight') bad.push(`${p.name} ${p.state}`);
        if (living.has(p)) bad.push(`${p.name} twice`);
        living.add(p);
      }
      for (const p of living) if (fallen.has(p)) raised++;
    }
    expect(raised).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  }, 300_000);

  it('is null out of a match and for a fight the hero is not in', () => {
    const g = game(3);
    expect(bgHero(g)).toBeNull();
    expect(bgHeroLife(g)).toBeNull();
    const m = inMatch(true);
    expect(bgHero(m)!.scene).toBeNull();
    for (const bf of m.match!.fights) if (!bf.seats.size || ![...bf.seats.values()].some((p) => p.me)) expect(bf.scene).toBeNull();
  });

  it('plays the same match with the log on as with it off', () => {
    const run = (log: boolean): string => {
      const g = inMatch(log);
      for (let i = 0; i < 1500 && g.match; i++) g.advance(1000);
      return fingerprint(g);
    };
    expect(run(true)).toBe(run(false));
  }, 300_000);
});

describe('a player the rules put first', () => {
  it('is seated in a full fight, in one extra seat, and marked prey', () => {
    const { g, match } = make();
    const b = base(match, 0);
    const mine = put(match, match.hero, b, 6);
    put(match, match.hero === 'alliance' ? 'horde' : 'alliance', b, 5);
    const last = mine[5]!;
    match.rules = { ...match.rules, first: (_m, p) => p === last };
    step(g, match);
    const f = match.fights[0]!;
    expect(f.combat.party.filter((u) => u.kind !== 'pet')).toHaveLength(5);
    expect(last.state).toBe('fight');
    // Another waits: the first one comes in only past the seats.
    const late = put(match, match.hero, b, 1)[0]!;
    match.rules = { ...match.rules, first: (_m, p) => p === late };
    step(g, match);
    expect(late.state).toBe('fight');
    expect([...f.seats].find(([, p]) => p === late)).toBeTruthy();
    const unit = f.combat.units.get([...f.seats].find(([, p]) => p === late)![0])!;
    expect(unit.prey).toBe(true);
  });
});
