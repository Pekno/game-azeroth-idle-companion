import { describe, expect, it } from 'vitest';
import type { CreatureCast, SpellDef } from '../../src/content/types.ts';
import { reactMs, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { mate, rankOf } from './helpers/combat.ts';
import { avoided, boss, cast, castTimes, contentWith, fightIn, inert, spell, strike } from './helpers/area.ts';

/*
 * Lockouts, silence and the reaction time, for everyone (combat/lock.ts): an interrupt locks the school of the cast it cut for the
 * interrupt's duration, a silence keeps every spell but the physical school's, a person starts again reactMs after, a kicker answers a
 * cast reactMs after it began, and a tank runs at a caster that stands back reactMs + closeMs after. Synthetic creatures over the real world.
 */

const R = CONFIG.combat.react;
const CLOSE = CONFIG.combat.closeMs;

/** A timed cast of a school. */
const timed = (school: SpellDef['school'], castMs: number) => spell([strike(undefined, [1, 1])], { school, castMs });

/** A person of the party with this mastery. */
const person = (cls: string, role: 'dps' | 'tank' | 'heal', name: string, mastery: number, lines?: string[], side: 'party' | 'foe' = 'party'): Unit => {
  const u = mate(cls, 60, role, name, null, lines, { side });
  u.mastery = mastery;
  return u;
};

/** The Kick of a rogue, usable once (its cooldown lasts), or `always` at whatever stands there. */
function onceKick(u: Unit, cond?: 'always'): Unit {
  u.rotation = u.rotation.map((r) => ({ ...r, spell: { ...r.spell, cooldownMs: 600_000 }, ...(cond ? { cond } : {}) }));
  return u;
}

const interrupts = (f: Fight) => f.log.filter((r) => r.kind === 'interrupt');

describe('reactMs', () => {
  it('is 600 at mastery 50 and for a unit with none, falls as mastery rises, and is clamped', () => {
    expect(reactMs({ mastery: 50 })).toBe(R.ms);
    expect(reactMs({})).toBe(R.ms);
    expect(R.ms).toBe(600);
    let last = Infinity;
    for (let m = 1; m <= 99; m++) {
      const v = reactMs({ mastery: m });
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    }
    expect(reactMs({ mastery: 500 })).toBe(R.min);
    expect(reactMs({ mastery: -500 })).toBe(R.max);
    expect(reactMs({ mastery: 99 })).toBeLessThan(reactMs({ mastery: 10 }));
  });
});

describe('an interrupt locks the school of the cast it cut', () => {
  const fire = timed('fire', 2000);
  const frost = timed('frost', 1500);
  const entries = (): CreatureCast[] => [
    cast(fire, { initial: [1000, 1000], repeat: [2000, 2000] }),
    cast(frost, { initial: [3500, 3500], repeat: [3000, 3000] }),
  ];

  it('the fire cast cannot be cast for the lockout (and a person\'s reaction time), the frost one can', () => {
    const rogue = onceKick(person('Voleur', 'dps', 'Rogue', 50, ['Kick']));
    const b = boss(entries());
    const f = fightIn(contentWith(fire, frost), [rogue], [b], 4);
    f.advance(20_000);
    const k = interrupts(f);
    expect(k).toHaveLength(1);
    expect(k[0].spell).toBe(fire.id);
    const kick = rogue.rotation[0].spell.durationMs;
    expect(kick).toBe(5000);
    // (A creature waits nothing more than the lockout.)
    const end = k[0].t + kick;
    expect(b.lockedUntil?.fire).toBe(end);
    expect(b.lockedUntil?.frost).toBeUndefined();
    const fires = castTimes(f, 'boss', fire.id);
    expect(fires.filter((t) => t > k[0].t && t < end)).toEqual([]);
    expect(fires.some((t) => t >= end)).toBe(true);
    expect(castTimes(f, 'boss', frost.id).some((t) => t > k[0].t && t < end)).toBe(true);
  });

  it('a target that is not casting gets no lockout', () => {
    const rogue = onceKick(person('Voleur', 'dps', 'Rogue', 50, ['Kick']), 'always');
    const idle = boss([]);
    const f = fightIn(contentWith(), [rogue], [idle], 4);
    f.advance(3000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === rogue.id)).toBe(true);
    expect(interrupts(f)).toHaveLength(0);
    expect(idle.lockedUntil).toBeUndefined();
  });

  it('a monster\'s interrupt on a party healer locks the healer\'s school', () => {
    const bash = spell([{ kind: 'interrupt' }], { school: 'physical', durationMs: 4000 });
    const priest = person('Prêtre', 'dps', 'Priest', 50, ['Smite']);
    const smite = priest.rotation[0].spell;
    const b = boss([cast(bash, { initial: [3000, 3000], repeat: [600_000, 600_000] })]);
    const f = fightIn(contentWith(bash), [priest], [b], 2);
    f.advance(20_000);
    const k = interrupts(f);
    expect(k).toHaveLength(1);
    expect(k[0].to).toBe(priest.id);
    const end = k[0].t + 4000 + reactMs(priest);
    expect(priest.lockedUntil?.[smite.school]).toBe(end);
    const casts = castTimes(f, priest.id, smite.id);
    expect(casts.filter((t) => t > k[0].t && t < end)).toEqual([]);
    const after = casts.find((t) => t >= end);
    expect(after).toBeDefined();
    expect(after!).toBeLessThan(end + 3000);
  });
});

describe('a silence keeps the spells, not the physical school', () => {
  const hush = (): SpellDef => spell([{ kind: 'aura', aura: 'silence', target: 'enemies', min: 0, max: 0, perLevel: 0, area: { r: 100, at: 'caster' } }], { school: 'shadow', durationMs: 4000, dmgClass: 'none' });

  it('a party mage casts nothing while silenced (and a reaction time after), a rogue goes on with his strikes', () => {
    const mage = person('Mage', 'dps', 'Mage', 50, ['Fireball']);
    const rogue = person('Voleur', 'dps', 'Rogue', 50, ['Sinister Strike']);
    const fb = mage.rotation[0].spell;
    const ss = rogue.rotation[0].spell;
    const h = hush();
    const b = boss([cast(h, { initial: [3000, 3000], repeat: [600_000, 600_000], target: 'self' })]);
    const f = fightIn(contentWith(h), [mage, rogue], [b], 3);
    f.advance(14_000);
    const at = castTimes(f, 'boss', h.id)[0];
    expect(at).toBe(3000);
    const end = at + 4000 + reactMs(mage);
    expect(mage.silencedUntil).toBe(end);
    expect(castTimes(f, mage.id, fb.id).filter((t) => t > at && t < end)).toEqual([]);
    expect(castTimes(f, mage.id, fb.id).some((t) => t >= end)).toBe(true);
    expect(castTimes(f, rogue.id, ss.id).filter((t) => t > at && t < at + 4000).length).toBeGreaterThan(0);
  });

  it('a silenced creature casts no spell and the party\'s silence puts it on', () => {
    const h = hush();
    const bolt = timed('fire', 0);
    const mage = person('Mage', 'dps', 'Mage', 50, ['Fireball']);
    mage.rotation = [{ ...mage.rotation[0], spell: { ...h, dmgClass: 'none', effects: [{ kind: 'aura', aura: 'silence', target: 'enemy', min: 0, max: 0, perLevel: 0 }], cooldownMs: 600_000 }, cond: 'always' }];
    const b = boss([cast(bolt, { initial: [500, 500], repeat: [500, 500] })]);
    const f = fightIn(contentWith(h, bolt), [mage], [b], 5);
    f.advance(10_000);
    const cs = castTimes(f, 'boss', bolt.id);
    expect(cs.length).toBeGreaterThan(2);
    const sil = b.silencedUntil;
    expect(sil).toBeDefined();
    const from = sil! - 4000;
    expect(cs.filter((t) => t > from + 100 && t < sil!)).toEqual([]);
    expect(cs.some((t) => t >= sil!)).toBe(true);
  });
});

describe('a ranged creature kicked on its main bolt', () => {
  it('goes melee, and back to ranged when the lockout is over', () => {
    const bolt = timed('fire', 2000);
    const mage = person('Mage', 'dps', 'Mage', 50, ['Counterspell']);
    const priest = inert(person('Prêtre', 'heal', 'Priest', 50));
    const cs = rankOf('Mage', 'Counterspell');
    expect(cs.durationMs).toBe(10_000);
    const b = boss([cast(bolt, { initial: [1000, 1000], repeat: [1000, 1000] })], { mana: [1e6, 1e6], dmg: [5, 5], ranged: { main: [bolt.id], chase: 25 } });
    const f = fightIn(contentWith(bolt), [mage, priest], [b], 3);
    const modes: Array<[number, string]> = [[0, b.mode ?? 'melee']];
    for (let t = 100; t <= 20_000; t += 100) {
      f.advance(t);
      const m = b.mode ?? 'melee';
      if (m !== modes[modes.length - 1][1]) modes.push([t, m]);
    }
    const k = interrupts(f);
    expect(k.length).toBeGreaterThanOrEqual(1);
    const end = k[0].t + 10_000;
    expect(modes.map((m) => m[1]).slice(0, 3)).toEqual(['ranged', 'melee', 'ranged']);
    expect(modes[1][0]).toBeLessThanOrEqual(k[0].t + 100);
    expect(modes[2][0]).toBeGreaterThanOrEqual(end);
    expect(modes[2][0]).toBeLessThanOrEqual(end + 100);
  });
});

describe('a kicker answers a cast after their reaction time', () => {
  const kickAt = (mastery: number, castMs: number, seed = 6): { at: number | undefined; start: number } => {
    const s = timed('fire', castMs);
    const rogue = onceKick(person('Voleur', 'dps', 'Rogue', mastery, ['Kick']));
    const b = boss([cast(s, { initial: [1000, 1000], repeat: [600_000, 600_000] })]);
    const f = fightIn(contentWith(s), [rogue], [b], seed);
    f.advance(8000);
    return { at: interrupts(f)[0]?.t, start: castTimes(f, 'boss', s.id)[0] };
  };

  it('a 90-mastery rogue kicks a 3 s cast earlier than a 10-mastery one, on the same seed', () => {
    const a = kickAt(90, 3000);
    const c = kickAt(10, 3000);
    expect(a.at).toBeDefined();
    expect(c.at).toBeDefined();
    expect(a.at!).toBeLessThan(c.at!);
    expect(a.at! - a.start).toBeGreaterThanOrEqual(reactMs({ mastery: 90 }));
    expect(a.at! - a.start).toBeLessThan(reactMs({ mastery: 90 }) + 100);
    expect(c.at! - c.start).toBeGreaterThanOrEqual(reactMs({ mastery: 10 }));
    expect(c.at! - c.start).toBeLessThan(reactMs({ mastery: 10 }) + 100);
  });

  it('a short cast is missed by a slow kicker, and caught by a quick one', () => {
    expect(kickAt(90, 600).at).toBeDefined();
    expect(kickAt(10, 600).at).toBeUndefined();
  });
});

describe('a tank reaches a caster that stands back by their reaction time', () => {
  const reachAt = (mastery: number): number => {
    const bolt = timed('fire', 0);
    const tank = person('Guerrier', 'tank', 'Tank', mastery);
    const b = boss([cast(bolt, { initial: [1000, 1000], repeat: [1000, 1000] })], { mana: [1e6, 1e6], dmg: [5, 5], ranged: { main: [bolt.id], chase: 25 } });
    const f = fightIn(contentWith(bolt), [tank], [b], 5);
    f.advance(100);
    return b.ranged!.reachAt!;
  };

  it('a 90-mastery tank is on it sooner than a 10-mastery one: reactMs + closeMs after it began', () => {
    const a = reachAt(90);
    const c = reachAt(10);
    expect(a).toBeLessThan(c);
    expect(c - a).toBe(reactMs({ mastery: 10 }) - reactMs({ mastery: 90 }));
    expect(a).toBe(reactMs({ mastery: 90 }) + CLOSE);
  });
});

describe('an enemy player steps out of a party area at their mastery, a monster never does', () => {
  const nova = (): SpellDef => spell([{ kind: 'damage', school: 'fire', min: 5, max: 5, perLevel: 0, aoe: true, area: { r: 10, at: 'caster' } }], { gcdMs: 1500, cooldownMs: 1500, castMs: 0 });
  const caster = (n: SpellDef): Unit => {
    const mage = person('Mage', 'dps', 'Mage', 50, ['Fireball']);
    mage.rotation = [{ ...mage.rotation[0], spell: n, cond: 'always' }];
    return mage;
  };

  it('a 99-mastery player avoids most, a 1-mastery one hardly any', () => {
    const n = nova();
    const sharp = inert(person('Voleur', 'dps', 'Sharp', 99, undefined, 'foe'));
    const dull = inert(person('Voleur', 'dps', 'Dull', 1, undefined, 'foe'));
    sharp.stats.hpMax = dull.stats.hpMax = sharp.hp = dull.hp = 1e9;
    const f = fightIn(contentWith(n), [caster(n)], [sharp, dull], 7);
    f.advance(60_000);
    const total = castTimes(f, caster(n).id, n.id).length;
    expect(total).toBeGreaterThan(30);
    const out = avoided(f, n.id);
    const s = out.filter((id) => id === sharp.id).length;
    const d = out.filter((id) => id === dull.id).length;
    expect(s).toBeGreaterThan(total * 0.7);
    expect(d).toBeLessThan(total * 0.2);
  });

  it('a monster takes the area without a roll', () => {
    const n = nova();
    const a = boss(null, {}, 'a');
    const b = boss(null, {}, 'b');
    const f = fightIn(contentWith(n), [caster(n)], [a, b], 7);
    f.advance(30_000);
    expect(avoided(f, n.id)).toEqual([]);
  });
});

describe('a party unit steps out of an enemy player area at its mastery, a monster victim stays held', () => {
  const nova = (): SpellDef => spell([{ kind: 'damage', school: 'fire', min: 5, max: 5, perLevel: 0, aoe: true, area: { r: 10, at: 'caster' } }], { gcdMs: 1500, cooldownMs: 1500, castMs: 0 });
  const rich = (u: Unit): Unit => { u.stats.hpMax = u.hp = 1e9; return u; };

  it('a 99-mastery party member avoids most of an enemy mage nova, a 1-mastery one hardly any', () => {
    const n = nova();
    const mage = person('Mage', 'dps', 'Foe Mage', 50, ['Fireball'], 'foe');
    mage.rotation = [{ ...mage.rotation[0], spell: n, cond: 'always' }];
    rich(mage);
    const sharp = rich(inert(person('Voleur', 'dps', 'Sharp', 99)));
    const dull = rich(inert(person('Voleur', 'dps', 'Dull', 1)));
    const f = fightIn(contentWith(n), [sharp, dull], [mage], 7);
    f.advance(60_000);
    const total = castTimes(f, mage.id, n.id).length;
    expect(total).toBeGreaterThan(30);
    const out = avoided(f, n.id);
    expect(out.filter((id) => id === sharp.id).length).toBeGreaterThan(total * 0.7);
    expect(out.filter((id) => id === dull.id).length).toBeLessThan(total * 0.2);
  });

  it('a monster nova: its victim is hit every time, a bystander moves out at their mastery', () => {
    const n = spell([strike({ r: 10, at: 'caster' }, [1, 1])], { gcdMs: 0 });
    const tank = rich(person('Guerrier', 'tank', 'Held', 99));
    const by = rich(inert(person('Voleur', 'dps', 'Free', 99)));
    const b = boss([cast(n, { initial: [1000, 1000], repeat: [2000, 2000] })], { mana: [0, 0] });
    const f = fightIn(contentWith(n), [tank, by], [b], 3);
    f.advance(60_000);
    expect(avoided(f, n.id).filter((id) => id === tank.id)).toEqual([]);
    expect(avoided(f, n.id).filter((id) => id === by.id).length).toBeGreaterThan(5);
  });
});
