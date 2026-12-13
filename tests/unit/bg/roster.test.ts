import { describe, expect, it } from 'vitest';
import { enemyUnits, foeId } from '../../../src/sim/combat-party.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { bracketFor, bracketOf, rollTeams } from '../../../src/sim/bg/roster.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const AV = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:1')!;
const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
const heroAt = (seed: number, level: number) => {
  const g = game(seed);
  g.player.level = level;
  return g;
};
const teams = (seed: number, level: number) => {
  const g = heroAt(seed, level);
  return { g, t: rollTeams(g, new Rng(seed), DEF) };
};

describe('bracketOf', () => {
  it('maps a level to its bracket', () => {
    expect([10, 19, 20, 29, 30, 49, 50, 59, 60].map(bracketOf)).toEqual([0, 0, 1, 1, 2, 3, 4, 4, 5]);
  });
});

describe('bracketFor', () => {
  it('gives Alterac Valley its own bracket at any level and the others the level\'s', () => {
    expect(bracketFor(AV, 60)).toEqual({ lo: 51, hi: 60, twink: 0 });
    expect(bracketFor(AV, 55)).toEqual({ lo: 51, hi: 60, twink: 0 });
    expect(bracketFor(DEF, 25)).toEqual({ lo: 20, hi: 29, twink: 0.15 });
    expect(bracketFor(DEF, 60)).toEqual({ lo: 60, hi: 60, twink: 0 });
    expect(bracketFor(undefined, 45)).toEqual({ lo: 40, hi: 49, twink: 0.05 });
  });
});

describe('rollTeams', () => {
  it('rolls 40 a side of levels 51-60 with no twink for a level 60 hero at Alterac Valley', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const g = heroAt(seed, 60);
      const t = rollTeams(g, new Rng(seed), AV);
      for (const side of t) {
        expect(side).toHaveLength(40);
        for (const p of side) {
          expect(p.twink).toBeUndefined();
          if (!p.me) {
            expect(p.level).toBeGreaterThanOrEqual(51);
            expect(p.level).toBeLessThanOrEqual(60);
          }
        }
      }
      expect(t.flat().some((p) => p.level < 60)).toBe(true);
    }
  });
  it('rolls strangers of level 10-19 for a level 15 hero', () => {
    const { t } = teams(5, 15);
    for (const p of t.flat().filter((x) => x.slot !== undefined && x.name !== undefined && x.level !== 15)) {
      expect(p.level).toBeGreaterThanOrEqual(10);
      expect(p.level).toBeLessThanOrEqual(19);
    }
  });
  it('seats 15 a side, a healer on each, all names different', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const level of [25, 60]) {
        const { t } = teams(seed, level);
        for (const side of t) {
          expect(side).toHaveLength(DEF.maxPlayers);
          expect(side.some((p) => p.role === 'heal')).toBe(true);
        }
        const names = t.flat().map((p) => p.name);
        expect(new Set(names).size).toBe(names.length);
      }
    }
  });
  it('puts the hero first on his faction, the others on the other', () => {
    const { g, t } = teams(3, 25);
    expect(t[0][0]!.me).toBe(true);
    expect(t[0].every((p) => p.team === g.hero.race.faction)).toBe(true);
    expect(t[1].every((p) => p.team !== g.hero.race.faction)).toBe(true);
    for (const p of t.flat()) expect(CONTENT.races.find((r) => r.id === p.race)!.faction).toBe(p.team);
  });
  it('draws levels inside the bracket, more often in its top half, and twinks only under 50 near their share', () => {
    let top = 0, all = 0, twinks = 0, strangers = 0, twinks60 = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const t = teams(seed, 25).t;
      for (const p of t.flat()) {
        if (p.me) continue;
        expect(p.level).toBeGreaterThanOrEqual(20);
        expect(p.level).toBeLessThanOrEqual(29);
        all++;
        strangers++;
        if (p.twink) { twinks++; expect(p.level).toBe(29); expect(p.gs).toBe(CONFIG.bg.twink.gs); }
        else if (p.level >= 25) top++;
      }
      for (const p of teams(seed, 60).t.flat()) if (p.twink) twinks60++;
    }
    expect(top / (all - twinks)).toBeGreaterThan(0.6);
    expect(Math.abs(twinks / strangers - CONFIG.bg.twink.share[0]!)).toBeLessThan(0.03);
    expect(twinks60).toBe(0);
  });
  it('gives the same teams for the same seed', () => {
    expect(teams(9, 40).t).toEqual(teams(9, 40).t);
  });
  it('seats the given guild members after the hero', () => {
    const g = heroAt(2, 25);
    const m = { name: 'Zorg', race: g.player.race, cls: g.player.cls, gender: 'm' as const, role: 'dps' as const, level: 24 };
    const [home] = rollTeams(g, new Rng(2), DEF, [m]);
    expect(home[1]).toMatchObject({ name: 'Zorg', guild: true, slot: 1 });
    expect(home).toHaveLength(DEF.maxPlayers);
  });
});

describe('enemyUnits with options', () => {
  const enemies = () => teams(5, 60).t[1].slice(0, 6);
  it('without options is what it was', () => {
    const g = heroAt(5, 60);
    const us = enemyUnits(g, enemies());
    expect(us.every((u) => u.side === 'foe')).toBe(true);
    expect(us.map((u) => u.id)).toEqual(us.map((_, i) => foeId(i)));
  });
  it('gives party-side units with the given ids, the pets on their owner side', () => {
    const g = heroAt(5, 60);
    const us = enemyUnits(g, enemies(), { side: 'party', idOf: (i) => `x${i}` });
    expect(us.every((u) => u.side === 'party')).toBe(true);
    expect(us.map((u) => u.id)).toEqual(us.map((_, i) => `x${i}`));
    const base = enemyUnits(heroAt(5, 60), enemies());
    expect(us.map((u) => [u.name, u.level, u.stats.hpMax])).toEqual(base.map((u) => [u.name, u.level, u.stats.hpMax]));
  });
});
