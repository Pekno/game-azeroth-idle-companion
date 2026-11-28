import { describe, expect, it } from 'vitest';
import { armorReduction } from '../../src/sim/combat/index.ts';
import type { Fight, Unit } from '../../src/sim/combat/index.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { Rng } from '../../src/sim/rng.ts';
import { chainHits } from '../../src/sim/combat/chain.ts';
import { boss, cast, fightIn, inert } from './helpers/area.ts';

/*
 * Three Naxxramas spells played by the engine against the dump and CMaNGOS (issue #255 and the Razuvious and Thaddius probes of 2026-11-25): the numbers
 * the raid reads, on a level 63 boss and units of known armor. The spells are the world's own.
 */

const HATEFUL = 28308;
const SHOUT = 29107;
const CHAIN = 28167;

/** A level 63 boss that casts one real spell of the world on its list's timer. */
function caster(spellId: number, every: number, target: 'victim' | 'random' | 'self' = 'victim'): Unit {
  return boss([cast(CONTENT.spells[spellId], { repeat: [every, every], target })], { level: [63, 63] });
}

/** Plays to `ms`, putting everyone's life back every 100 ms (a test reads the blows, not who survives them), after giving them a life that no blow takes. */
function play(f: Fight, ms: number): void {
  for (const u of f.party) u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
  for (let t = 100; t <= ms; t += 100) {
    f.advance(t);
    for (const u of f.party) u.hp = u.stats.hpMax;
  }
}

const blows = (f: Fight, spell: number) => f.log.filter((r) => r.spell === spell && (r.kind === 'hit' || r.kind === 'crit') && r.amount !== undefined);

describe('Patchwerk: Hateful Strike (28308)', () => {
  it('is mitigated by the victim’s armor as a physical blow, never above 29,900 x (1 - armor reduction), and crits at twice', () => {
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    tank.stats.armor = 6000;
    const b = caster(HATEFUL, 1200);
    const f = fightIn(CONTENT, [tank], [b], 3);
    play(f, 600_000);
    const red = armorReduction(6000, 63);
    // Classic's formula: 6,000 / (6,000 + 400 + 85 x 63) = 50.6 %: the strike keeps 14,770 at most (a block takes more off).
    expect(red).toBeCloseTo(0.5, 1);
    const hits = blows(f, HATEFUL);
    expect(hits.length).toBeGreaterThan(100);
    const plain = hits.filter((r) => r.kind === 'hit').map((r) => r.amount as number);
    const crits = hits.filter((r) => r.kind === 'crit').map((r) => r.amount as number);
    const cap = 29_900 * (1 - red);
    expect(Math.max(...plain)).toBeLessThanOrEqual(cap + 1);
    expect(Math.max(...plain)).toBeGreaterThan(22_100 * (1 - red) * 0.95);
    for (const c of crits) expect(c).toBeLessThanOrEqual(cap * 2 + 1);
  });
});

describe('Razuvious: Disrupting Shout (29107)', () => {
  it('burns 4,050-4,950 mana of the mana users in 45 yd and hits each for twice the mana burned, armor taken off (physical), the rage users untouched', () => {
    const mage = inert(mate('Mage', 60, 'dps', 'Mage'));
    const warrior = inert(mate('Guerrier', 60, 'tank', 'Warrior'));
    const b = caster(SHOUT, 100_000, 'self');
    const f = fightIn(CONTENT, [mage, warrior], [b], 5);
    mage.base.manaMax = mage.stats.manaMax = mage.mana = 20_000;
    play(f, 1_100);
    const burned = 20_000 - mage.mana;
    expect(burned).toBeGreaterThanOrEqual(4050);
    expect(burned).toBeLessThanOrEqual(4950);
    const hit = f.log.find((r) => r.spell === SHOUT && r.to === mage.id && (r.kind === 'hit' || r.kind === 'crit'))!;
    expect(hit.kind).toBe('hit');
    // (The mana regenerated in the second since the burn moves the estimate by a share of a percent.)
    expect(Math.abs((hit.amount as number) / (2 * burned * (1 - armorReduction(mage.stats.armor, 63))) - 1)).toBeLessThan(0.03);
    expect(f.log.some((r) => r.spell === SHOUT && r.to === warrior.id && r.amount)).toBe(false);
  });
});

describe("Thaddius: Chain Lightning (28167)", () => {
  it('jumps up to 15 targets and hits every jump in full: the spell’s DmgMultiplier is 1 (the 0.7 is the shamans’ own)', () => {
    const party = Array.from({ length: 6 }, (_, i) => {
      const u = inert(mate(i ? 'Mage' : 'Guerrier', 60, i ? 'dps' : 'tank', `P${i}`));
      return u;
    });
    expect(CONTENT.spells[CHAIN].multiplier[0]).toBe(1);
    expect(CONTENT.spells[421].multiplier[0]).toBe(0.7);
    const b = caster(CHAIN, 15_000);
    const f = fightIn(CONTENT, party, [b], 7);
    play(f, 200_000);
    const hits = blows(f, CHAIN).map((r) => r.amount as number).filter((a) => a < 2150 * 1.2);
    expect(hits.length).toBeGreaterThan(30);
    // Six jumps a cast: with a falloff the last ones would keep 0.7^5 = 17 %; each keeps its 1,850-2,150.
    expect(Math.min(...hits)).toBeGreaterThan(1850 * 0.85);
  });
});

describe('chain growth: chainHits', () => {
  it('draws 3 at mastery 0, 1 at 100 and 2 at 50 or with none', () => {
    const r = new Rng(1);
    expect(chainHits(0, r)).toBe(3);
    expect(chainHits(100, r)).toBe(1);
    expect(chainHits(50, r)).toBe(2);
    expect(chainHits(undefined, r)).toBe(2);
  });

  it('draws 2 or 3 at mastery 25, 2.5 on average', () => {
    const r = new Rng(7);
    const n = 2000;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const h = chainHits(25, r);
      expect([2, 3]).toContain(h);
      sum += h;
    }
    expect(Math.abs(sum / n - 2.5)).toBeLessThan(0.05);
  });

  it('leaves the stream alone at a whole cap', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    for (const m of [0, 50, 100, undefined]) chainHits(m, a);
    expect(a.next()).toBe(b.next());
  });
});

const WRATH = 28883;

describe('Zeliek: Holy Wrath (28883)', () => {
  const effect = CONTENT.spells[WRATH].effects.findIndex((e) => e.kind === 'damage' && (e.chain ?? 0) > 1);

  it('is a damage chain of multiplier 2 in the world, with the four others the dump has above 1 (left clamped)', () => {
    expect(effect).toBeGreaterThanOrEqual(0);
    expect(CONTENT.spells[WRATH].multiplier[effect]).toBe(2);
    const growing = Object.values(CONTENT.spells)
      .filter((sp) => sp.effects.some((e, i) => e.kind === 'damage' && (e.chain ?? 0) > 1 && (sp.multiplier[i] || 0) > 1))
      .map((sp) => sp.id);
    // (The others: Venoxis's Holy Wrath 23979 ×1.3, Wushoolay's Lightning Wave 24819 ×1.2, Eye Beam 26134 ×1.5, Valthalak's Shadow Wrath 27286 ×1.5: only 28883 grows, they stay clamped at 1 until measured, issue #258.)
    expect(growing).toEqual([23979, 24819, 26134, 27286, WRATH]);
  });

  /** The casts' hits, grouped by time, each as its amount and whether it is a plain one (no crit, no partial resist) that reads a ratio. */
  function casts(mastery: number, spell = WRATH): { amount: number; plain: boolean }[][] {
    const party = Array.from({ length: 6 }, (_, i) => {
      // (Six alike mages: a tank's own mitigation would move the first hit's ratio.)
      const u = inert(mate('Mage', 60, 'dps', `P${i}`));
      u.mastery = mastery;
      return u;
    });
    const f = fightIn(CONTENT, party, [caster(spell, 15_000)], 7);
    play(f, 120_000);
    const by = new Map<number, { amount: number; plain: boolean }[]>();
    // (Every landed record counts: a miss, a dodge or a full resist is a jump too.)
    for (const r of f.log.filter((r) => r.spell === spell && r.kind !== 'cast' && r.kind !== 'periodic')) by.set(r.t, [...(by.get(r.t) ?? []), { amount: r.amount ?? 0, plain: r.kind === 'hit' && !r.partial }]);
    return [...by.values()];
  }

  /** The median ratio of hit `b` to hit `a` over the casts whose first `n` hits are all plain. */
  function ratio(list: { amount: number; plain: boolean }[][], a: number, b: number, n: number): number {
    const rs = list.filter((c) => c.length >= n && c.slice(0, n).every((h) => h.plain)).map((c) => c[b].amount / c[a].amount).sort((x, y) => x - y);
    expect(rs.length).toBeGreaterThan(2);
    return rs[Math.floor(rs.length / 2)];
  }

  it('hits 3 players of a party at mastery 0, each about twice the one before', () => {
    const list = casts(0);
    expect(list.length).toBeGreaterThan(4);
    for (const c of list) expect(c.length).toBe(3);
    expect(Math.abs(ratio(list, 0, 1, 3) / 2 - 1)).toBeLessThan(0.15);
    expect(Math.abs(ratio(list, 1, 2, 3) / 2 - 1)).toBeLessThan(0.15);
  });

  it('leaves Eye Beam (26134, multiplier above 1 in the dump) clamped: its jumps stay as strong, never growing', () => {
    const list = casts(0, 26134);
    expect(list.length).toBeGreaterThan(4);
    expect(Math.max(...list.map((c) => c.length))).toBeGreaterThan(2);
    // (Its own damage range is wide: the means of the second and third hits, whose targets differ in school resistance; unclamped they would be 1.5 apart.)
    const mean = (k: number) => list.filter((c) => c[k]?.plain).reduce((t, c, _, a) => t + c[k].amount / a.length, 0);
    expect(Math.abs(mean(2) / mean(1) - 1)).toBeLessThan(0.25);
  });

  it('hits only the primary at mastery 100', () => {
    const list = casts(100);
    expect(list.length).toBeGreaterThan(4);
    for (const c of list) expect(c.length).toBe(1);
  });
});
