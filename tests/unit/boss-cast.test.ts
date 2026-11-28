import { describe, expect, it } from 'vitest';
import type { CreatureCast } from '../../src/content/types.ts';
import { creatureUnit } from '../../src/sim/combat/index.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { boss, cast, castTimes, contentWith, fightIn, party5, playTo, spell, strike } from './helpers/area.ts';

/*
 * A creature's timed casts (ai.ts castsChoose, fight.ts aiAct): a timer makes a spell ready, it does not cast it; a creature that
 * can act casts a ready one, by weight or in the list's order; a stun or a cast in progress delays instead of dropping. On synthetic
 * bosses over the real world (the committed one carries no `casts` yet).
 */

const tank = () => mate('Guerrier', 60, 'tank', 'Tank');
const single = () => spell([strike()]);

/** One fight of a boss with these casts against a tank, played to `ms`. */
function fight(casts: CreatureCast[], spells: ReturnType<typeof spell>[], ms: number, seed = 1, setup?: (b: ReturnType<typeof boss>) => void, pickKey?: string) {
  const b = boss(casts);
  setup?.(b);
  const f = fightIn(contentWith(...spells), [tank()], [b], seed, pickKey ? { pickKey } : {});
  playTo(f, ms);
  return { f, b };
}

describe('a creature’s timed casts', () => {
  it('a weight-1 entry is cast at every repeat', () => {
    const s = single();
    const { f } = fight([cast(s, { initial: [1000, 1000], repeat: [2000, 2000] })], [s], 8000);
    expect(castTimes(f, 'boss', s.id)).toEqual([1000, 3000, 5000, 7000]);
  });

  it('two ready entries of weight 0 go in the list’s order; a weighted one goes before a 0 one', () => {
    const [z0, z1, w] = [single(), single(), single()];
    const casts = [cast(z0, { weight: 0, initial: [500, 500] }), cast(z1, { weight: 0, initial: [500, 500] }), cast(w, { weight: 3, initial: [500, 500] })];
    // A stunned boss: all three are ready when it can act again, at 3 s.
    const { f } = fight(casts, [z0, z1, w], 8000, 1, (b) => { b.stunnedUntil = 3000; });
    const order = f.log.filter((r) => r.kind === 'cast' && r.by === 'boss').map((r) => [r.spell, r.t]);
    expect(order).toEqual([[w.id, 3000], [z0.id, 4000], [z1.id, 5000]]);
    // Without the weighted one: the list's order.
    const g = fight(casts.slice(0, 2), [z0, z1], 8000, 1, (b) => { b.stunnedUntil = 3000; });
    expect(g.f.log.filter((r) => r.kind === 'cast' && r.by === 'boss').map((r) => r.spell)).toEqual([z0.id, z1.id]);
  });

  it('a stunned creature casts when it is free instead of dropping the spell', () => {
    const s = single();
    const { f } = fight([cast(s, { initial: [1000, 1000], repeat: [100_000, 100_000] })], [s], 6000, 1, (b) => { b.stunnedUntil = 4000; });
    expect(castTimes(f, 'boss', s.id)).toEqual([4000]);
  });

  it('a creature that is casting waits for the cast to end', () => {
    const slow = spell([strike()], { castMs: 3000 });
    const s = single();
    const { f } = fight([cast(slow, { initial: [1000, 1000] }), cast(s, { initial: [1500, 1500] })], [slow, s], 8000);
    expect(castTimes(f, 'boss', slow.id)).toEqual([1000]);
    // Ready at 1.5 s, cast when the 3 s cast has ended (and the 1 s since its start have passed).
    expect(castTimes(f, 'boss', s.id)).toEqual([4000]);
  });

  it('two weighted entries ready together are drawn by weight', () => {
    const [light, heavy] = [single(), single()];
    const casts = [cast(light, { weight: 1, initial: [500, 500] }), cast(heavy, { weight: 3, initial: [500, 500] })];
    let heavyFirst = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { f } = fight(casts, [light, heavy], 3500, seed, (b) => { b.stunnedUntil = 3000; });
      const first = f.log.find((r) => r.kind === 'cast' && r.by === 'boss');
      if (first?.spell === heavy.id) heavyFirst++;
    }
    console.log(`weights 1 and 3: the heavy one first in ${heavyFirst} fights of 200`);
    expect(heavyFirst).toBeGreaterThan(130);
    expect(heavyFirst).toBeLessThan(170);
  });

  it('a `once` entry is cast once, whatever its repeat', () => {
    const s = single();
    const { f } = fight([cast(s, { once: true, initial: [1000, 1000], repeat: [1000, 1000] })], [s], 20_000);
    expect(castTimes(f, 'boss', s.id)).toEqual([1000]);
  });

  it('an hp window: not cast above it, cast once inside, asked again every gcdMs', () => {
    const s = single();
    const b = boss([cast(s, { hp: [0, 50], initial: [1000, 1000], repeat: [100_000, 100_000] })]);
    const f = fightIn(contentWith(s), [tank()], [b]);
    playTo(f, 5000);
    expect(castTimes(f, 'boss', s.id)).toEqual([]);
    b.hp = 0.4 * b.stats.hpMax;
    playTo(f, 9000);
    expect(castTimes(f, 'boss', s.id)).toEqual([6000]);
  });

  it('ifMissing: not cast while the target carries the aura, cast again when it has ended', () => {
    const buff = spell([{ kind: 'aura', aura: 'damageDonePct', target: 'self', min: 10, max: 10, perLevel: 0 }], { durationMs: 10_000 });
    const { f } = fight([cast(buff, { target: 'self', ifMissing: true, initial: [1000, 1000], repeat: [1000, 1000] })], [buff], 14_000);
    const t = castTimes(f, 'boss', buff.id);
    expect(t).toHaveLength(2);
    expect(t[0]).toBe(1000);
    expect(t[1]).toBeGreaterThan(10_000);
    expect(t[1]).toBeLessThanOrEqual(12_000);
  });

  it('availability 50 keeps the entry in about half of the fights', () => {
    const s = single();
    let n = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { f } = fight([cast(s, { availability: 50 })], [s], 2000, seed);
      if (castTimes(f, 'boss', s.id).length) n++;
    }
    console.log(`availability 50: ${n} fights of 200`);
    expect(n).toBeGreaterThan(70);
    expect(n).toBeLessThan(130);
  });

  it('of the casts that share a pick group a fight plays one, the same for the same pickKey, another with another', () => {
    const [a, b, c] = [single(), single(), single()];
    const casts = [a, b, c].map((s) => cast(s, { pick: 'breath' }));
    const played = (seed: number, key?: string) => {
      const { f } = fight(casts, [a, b, c], 2500, seed, undefined, key);
      return [...new Set(f.log.filter((r) => r.kind === 'cast' && r.by === 'boss').map((r) => r.spell))];
    };
    const same = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const got = played(seed, 'week 1');
      expect(got).toHaveLength(1);
      same.add(got[0]);
    }
    expect(same.size).toBe(1);
    const keys = new Set<number>();
    for (let k = 0; k < 24; k++) keys.add(played(1, `week ${k}`)[0]);
    expect(keys.size).toBeGreaterThanOrEqual(2);
    // Without a key, the fight’s Rng state picks.
    const dflt = new Set<number>();
    for (let seed = 1; seed <= 24; seed++) {
      const got = played(seed);
      expect(got).toHaveLength(1);
      dflt.add(got[0]);
    }
    expect(dflt.size).toBeGreaterThanOrEqual(2);
  });

  it('a creature with `casts: []` casts nothing, and so does one with no `casts` (there is no bar of spells any more)', () => {
    const s = single();
    const quiet = boss(null, { casts: [] });
    const f = fightIn(contentWith(s), [tank()], [quiet]);
    playTo(f, 60_000);
    expect(f.log.filter((r) => r.kind === 'cast' && r.by === 'boss')).toEqual([]);
    const bare = boss(null, {});
    const g = fightIn(contentWith(s), [tank()], [bare]);
    playTo(g, 60_000);
    expect(g.log.filter((r) => r.kind === 'cast' && r.by === 'boss')).toEqual([]);
    expect(bare.ai).toBeUndefined();
  });
});

describe('who a timed cast is cast on', () => {
  /** The unit a boss’s cast went to, over `n` seeds, with this party (the tank holds the boss whatever else happens). */
  function targets(kind: CreatureCast['target'], make: () => { all: ReturnType<typeof mate>[]; tank: ReturnType<typeof mate> }, n = 30, extra?: (b: ReturnType<typeof boss>) => void) {
    const s = single();
    const out: string[] = [];
    for (let seed = 1; seed <= n; seed++) {
      const p = make();
      const b = boss([cast(s, { target: kind })]);
      extra?.(b);
      const f = fightIn(contentWith(s), p.all, [b], seed);
      b.threat.set(p.tank.id, 1e12);
      playTo(f, 1500);
      const rec = f.log.find((r) => r.kind === 'cast' && r.by === 'boss' && r.spell === s.id);
      if (rec) out.push(rec.to);
    }
    expect(out).toHaveLength(n);
    return out;
  }
  const five = () => party5();
  const alone = () => { const t = tank(); return { tank: t, all: [t] }; };

  it('self, victim and ally', () => {
    expect(new Set(targets('self', five, 5))).toEqual(new Set(['boss']));
    expect(new Set(targets('victim', five, 5))).toEqual(new Set(['Tank']));
    // The weakest friend: a second foe at a tenth of its life.
    const add = boss(null, {}, 'add');
    add.hp = add.stats.hpMax / 10;
    const s = single();
    const p = party5();
    const b = boss([cast(s, { target: 'ally' })]);
    const f = fightIn(contentWith(s), p.all, [b, add]);
    playTo(f, 1500);
    expect(f.log.find((r) => r.kind === 'cast' && r.by === 'boss')?.to).toBe('add');
  });

  it('random: any enemy', () => {
    const got = new Set(targets('random', five));
    expect(got.size).toBeGreaterThanOrEqual(3);
  });

  it('other: never the victim, the victim when alone', () => {
    const got = targets('other', five);
    expect(got).not.toContain('Tank');
    expect(new Set(got).size).toBeGreaterThanOrEqual(2);
    expect(new Set(targets('other', alone, 5))).toEqual(new Set(['Tank']));
  });

  it('ranged: an enemy at range, any when none', () => {
    const got = new Set(targets('ranged', five));
    expect([...got].sort()).toEqual(['Mage', 'Priest']);
    const melee = () => { const t = tank(); const r = mate('Voleur', 60, 'dps', 'Rogue'); return { tank: t, all: [t, r] }; };
    expect(new Set(targets('ranged', melee))).toEqual(new Set(['Tank', 'Rogue']));
  });

  it('melee: an enemy not at range, any when none', () => {
    const got = new Set(targets('melee', five));
    expect([...got].sort()).toEqual(['Pet', 'Rogue', 'Tank']);
    const casters = () => { const t = mate('Mage', 60, 'dps', 'Mage'); const p = mate('Prêtre', 60, 'heal', 'Priest'); return { tank: t, all: [t, p] }; };
    expect(new Set(targets('melee', casters))).toEqual(new Set(['Mage', 'Priest']));
  });
});

describe('a fight with timed casts replays whatever the step', () => {
  it('17 ms against 100 ms against one go: the same records, the same Rng', () => {
    const dot = spell([{ kind: 'aura', aura: 'dot', target: 'enemies', min: 5, max: 5, perLevel: 0, periodMs: 1000, school: 'fire', area: { r: 40, at: 'caster', ground: true } }], { castMs: 1500, durationMs: 4000 });
    const stun = spell([{ kind: 'aura', aura: 'stun', target: 'enemy', min: 0, max: 0, perLevel: 0 }], { durationMs: 2000 });
    const nuke = spell([strike({ r: 10, at: 'target' }, [20, 40])]);
    const once = spell([strike({ r: 8, at: 'cone' }, [10, 30])]);
    const casts = [
      cast(dot, { weight: 2, initial: [2000, 3000], repeat: [6000, 9000] }),
      cast(stun, { weight: 1, initial: [2500, 2500], repeat: [8000, 10_000], target: 'other' }),
      cast(nuke, { weight: 0, initial: [1000, 1500], repeat: [3000, 4000], target: 'random' }),
      cast(once, { weight: 0, once: true, initial: [4000, 4000], hp: [0, 100] }),
    ];
    const play = (step: number) => {
      const party = [mate('Guerrier', 60, 'tank', 'Tank'), mate('Mage', 60, 'dps', 'Mage'), mate('Prêtre', 60, 'heal', 'Priest'), mate('Voleur', 60, 'dps', 'Rogue')];
      const f = fightIn(contentWith(dot, stun, nuke, once), party, [boss(casts)], 21);
      playTo(f, 60_000, step);
      return f;
    };
    const a = play(60_000);
    const b = play(17);
    const c = play(100);
    expect(a.log.filter((r) => r.kind === 'cast' && r.by === 'boss').length).toBeGreaterThan(10);
    expect(a.log.some((r) => r.kind === 'avoid')).toBe(true);
    expect(JSON.stringify(b.log)).toBe(JSON.stringify(a.log));
    expect(JSON.stringify(c.log)).toBe(JSON.stringify(a.log));
    expect(b.rng.state).toBe(a.rng.state);
    expect(c.rng.state).toBe(a.rng.state);
  });
});

describe('the estimate of a creature with timed casts', () => {
  const dmg = spell([strike(undefined, [100, 100])]);
  const withSpell = (casts: CreatureCast[]) => creatureUnit(contentWith(dmg), { ...boss(casts).creature!, casts }, 60, { id: 'e' }).spellEst!;

  it('counts each entry at availability × the share of the life range ÷ the mean repeat; a once entry counts 0', () => {
    const base = cast(dmg, { repeat: [10_000, 10_000] });
    const full = withSpell([base]).dps;
    expect(full).toBeGreaterThan(0);
    expect(withSpell([{ ...base, availability: 50 }]).dps).toBeCloseTo(full / 2, 6);
    expect(withSpell([{ ...base, hp: [0, 50] }]).dps).toBeCloseTo(full / 2, 6);
    expect(withSpell([{ ...base, hp: [20, 30], availability: 50 }]).dps).toBeCloseTo(full / 20, 6);
    expect(withSpell([{ ...base, once: true }]).dps).toBe(0);
    expect(withSpell([{ ...base, repeat: [5000, 5000] }]).dps).toBeCloseTo(full * 2, 6);
    expect(withSpell([base, base]).dps).toBeCloseTo(full * 2, 6);
  });

  it('the estimate is the casts’: none, or an empty list, is no spell damage', () => {
    const real = Object.values(CONTENT.creatures).find((c) => c.name === 'Defias Pillager')!;
    expect(creatureUnit(CONTENT, real, 14, { id: 'o' }).spellEst!.dps).toBeGreaterThan(0);
    expect(creatureUnit(CONTENT, { ...real, casts: null }, 14, { id: 'o' }).spellEst).toEqual({ dps: 0, stun: 0, immune: 0 });
    expect(creatureUnit(CONTENT, { ...real, casts: [] }, 14, { id: 'o' }).spellEst).toEqual({ dps: 0, stun: 0, immune: 0 });
  });
});

describe('a real boss of the world', () => {
  it('Bloodlord Mandokir casts each of his spells on the timers of his list, never before its first time', () => {
    const def = Object.values(CONTENT.creatures).find((c) => c.name === 'Bloodlord Mandokir')!;
    expect(def.casts!.length).toBeGreaterThanOrEqual(4);
    const p = party5();
    const b = creatureUnit(CONTENT, def, 63, { id: 'boss' });
    for (const u of p.all) u.hp = u.stats.hpMax = u.base.hpMax = 1e9;
    b.hp = b.stats.hpMax = b.base.hpMax = 1e12;
    const f = fightIn(CONTENT, p.all, [b], 3);
    playTo(f, 90_000);
    for (const c of def.casts!) {
      const times = castTimes(f, 'boss', c.spell);
      if (!times.length) continue;
      expect(times[0], `spell ${c.spell}`).toBeGreaterThanOrEqual(c.initial[0]);
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1], `spell ${c.spell}`).toBeGreaterThanOrEqual(c.repeat[0] - 1);
    }
    expect(def.casts!.filter((c) => castTimes(f, 'boss', c.spell).length > 0).length).toBeGreaterThanOrEqual(3);
  });
});
