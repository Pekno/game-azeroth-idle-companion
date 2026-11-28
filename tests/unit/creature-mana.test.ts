import { describe, expect, it } from 'vitest';
import type { CreatureCast } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { cost } from '../../src/sim/combat/spells.ts';
import { mate } from './helpers/combat.ts';
import { boss, cast, castTimes, contentWith, fightIn, playTo, spell, strike } from './helpers/area.ts';

/*
 * A creature pays its casts' mana and gets it back as CMaNGOS's Creature::RegeneratePower does (Creature.cpp:792-835): nothing
 * within 5 s of a spend, then maxMana / 20 per 5 s (spread on the engine's 2 s tick). A cast it cannot pay is skipped, a `free` one
 * costs nothing. On synthetic bosses over the real world.
 */

const CR = CONFIG.combat.creature;
const tank = () => mate('Guerrier', 60, 'tank', 'Tank');
/** A spell of the mana cost given (the dump's flat cost). */
const costing = (c: number, over: Parameters<typeof spell>[1] = {}) => spell([strike()], { cost: c, ...over });

/** A boss with `mana`, these casts, against a tank, played to `ms`. */
function run(casts: CreatureCast[] | null, spells: ReturnType<typeof spell>[], mana: number, ms: number, over: Parameters<typeof boss>[1] = {}) {
  const b = boss(casts, { mana: [mana, mana], ...over });
  const f = fightIn(contentWith(...spells), [tank()], [b], 1);
  playTo(f, ms);
  return { f, b };
}

describe('a creature pays its casts', () => {
  it('loses the spell’s cost at each cast, a flat cost or a share of its base mana', () => {
    const s = costing(100);
    const { f, b } = run([cast(s, { initial: [1000, 1000], repeat: [2000, 2000] })], [s], 1000, 5500);
    expect(castTimes(f, 'boss', s.id)).toEqual([1000, 3000, 5000]);
    // (No regen inside the five seconds after the last spend, at 5000.)
    expect(b.mana).toBe(700);
    const pct = costing(0, { costPct: 10 });
    const g = run([cast(pct)], [pct], 1000, 1500);
    expect(cost(g.b, pct)).toBe(100);
    expect(g.b.mana).toBe(900);
  });

  it('regains nothing within 5 s of a spend, then maxMana / 20 per 5 s on the 2 s tick', () => {
    const s = costing(400);
    const casts = [cast(s, { initial: [1000, 1000], repeat: [1e6, 1e6] })];
    const per = (1000 * CR.manaRegen * CONFIG.combat.regenMs) / CR.regenTickMs;
    expect(per).toBe(20);
    expect(run(casts, [s], 1000, 5999).b.mana).toBe(600);
    // The spend was at 1000: the tick of 6000 is the first at 5 s.
    expect(run(casts, [s], 1000, 6000).b.mana).toBeCloseTo(600 + per, 9);
    expect(run(casts, [s], 1000, 10000).b.mana).toBeCloseTo(600 + 3 * per, 9);
  });

  it('never regenerates above its pool', () => {
    const s = costing(10);
    const { b } = run([cast(s, { repeat: [1e6, 1e6] })], [s], 1000, 60000);
    expect(b.mana).toBe(1000);
  });

  it('skips a cast it cannot pay while an affordable entry still goes, and casts it once it can', () => {
    const big = costing(600);
    const small = costing(100);
    const casts = [cast(big, { initial: [1000, 1000], repeat: [1e6, 1e6] }), cast(small, { initial: [1500, 1500], repeat: [1e6, 1e6] })];
    // 500 mana: the big one (ready first) is out of reach, the small one goes at 1.5 s.
    const a = run(casts, [big, small], 500, 20000);
    expect(castTimes(a.f, 'boss', big.id)).toEqual([]);
    expect(castTimes(a.f, 'boss', small.id)).toEqual([1500]);
    // 1,000 mana: the big one goes at 1 s (400 left), the second big-priced entry waits ready, cast on a gcd look once the regen pays it.
    const again = costing(600);
    const b = run([cast(big, { initial: [1000, 1000], repeat: [1e6, 1e6] }), cast(again, { initial: [1500, 1500], repeat: [1e6, 1e6] })], [big, again], 1000, 30000);
    const t = castTimes(b.f, 'boss', again.id);
    expect(castTimes(b.f, 'boss', big.id)).toEqual([1000]);
    expect(t).toHaveLength(1);
    // 400 + 20 per tick from 6 s: 600 at the tick of 24 s, cast at the next gcd look (24.5 s).
    expect(t[0]).toBeGreaterThanOrEqual(24000);
    expect(t[0]).toBeLessThan(26000);
  });

  it('casts a free entry for nothing, even with no mana, and instantly', () => {
    const dear = costing(900, { castMs: 3000 });
    const { f, b } = run([cast(dear, { free: true, repeat: [2000, 2000] })], [dear], 100, 5500);
    expect(castTimes(f, 'boss', dear.id)).toEqual([1000, 3000, 5000]);
    expect(b.mana).toBe(100);
    // (Instant: no cast in progress, the next one is not held by the 3 s cast time.)
    expect(b.casting).toBeNull();
  });

  it('a creature with no mana never casts a costed spell, but a free-of-cost one goes', () => {
    const dear = costing(1);
    const none = costing(0);
    const { f } = run([cast(dear), cast(none)], [dear, none], 0, 20000);
    expect(castTimes(f, 'boss', dear.id)).toEqual([]);
    expect(castTimes(f, 'boss', none.id)).toEqual([1000]);
  });
});
