import { describe, expect, it } from 'vitest';
import type { CreatureCast, CreatureDef } from '../../src/content/types.ts';
import { foeMode, inReach, reactMs, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { mate } from './helpers/combat.ts';
import { boss, cast, castTimes, contentWith, fightIn, inert, spell, strike } from './helpers/area.ts';

/*
 * A caster or a shooter (`CreatureDef.ranged`) stands back like the core's UnitAI (TYPE_PROXIMITY) and walks in when its victim is on
 * it, it has no mana for its main spell or the spell is prevented (range.ts). On synthetic creatures over the real world.
 */

const CLOSE = CONFIG.combat.closeMs;
/** A melee victim without a mastery (a unit of the test) is reached after its reaction (lock.ts reactMs: 600 at 50) plus closeMs. */
const REACH = CLOSE + reactMs({});
const CR = CONFIG.combat.creature;
const BLOWS = new Set(['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance', 'crush']);

/** A bolt: instant, `c` mana. */
const bolt = (c = 0, over: Parameters<typeof spell>[1] = {}) => spell([strike(undefined, [1, 1])], { cost: c, ...over });

/** A ranged boss: its main spell, these casts, a pool, and a white blow that does something. */
function caster(main: ReturnType<typeof spell>[], casts: CreatureCast[], mana: number, over: Partial<CreatureDef> = {}): Unit {
  return boss(casts, { mana: [mana, mana], dmg: [5, 5], ranged: { main: main.map((s) => s.id), chase: 25 }, ...over });
}

const whites = (f: Fight, from = 0, to = Infinity): number[] =>
  f.log.filter((r) => r.by === 'boss' && r.spell === 0 && BLOWS.has(r.kind) && r.t >= from && r.t < to).map((r) => r.t);

/** The boss's modes over time, sampled every `step`: [t, mode] at each change (the start included). */
function watch(f: Fight, b: Unit, ms: number, step = 100): Array<[number, string]> {
  const out: Array<[number, string]> = [[0, b.mode ?? 'melee']];
  for (let t = step; t <= ms; t += step) {
    f.advance(t);
    const m = b.mode ?? 'melee';
    if (m !== out[out.length - 1][1]) out.push([t, m]);
  }
  return out;
}

const mage = () => mate('Mage', 60, 'dps', 'Mage');
const warrior = () => mate('Guerrier', 60, 'tank', 'Tank');

describe('standing back against a solo mage', () => {
  it('casts its main spell without a white blow while its mana lasts, then walks in (oom) and swings a walk later', () => {
    const s = bolt(100);
    const b = caster([s], [cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], 450);
    const f = fightIn(contentWith(s), [mage()], [b], 3);
    const modes = watch(f, b, 20_000);
    expect(modes[0]).toEqual([0, 'ranged']);
    expect(modes[1][1]).toBe('melee');
    const at = modes[1][0];
    expect(castTimes(f, 'boss', s.id).filter((t) => t < at)).toHaveLength(4);
    expect(at).toBeGreaterThan(4000);
    expect(whites(f, 0, at)).toEqual([]);
    const w = whites(f);
    expect(w.length).toBeGreaterThan(0);
    // The victim is at range: the first blow waits closeMs after the switch.
    expect(w[0]).toBeGreaterThanOrEqual(b.modeSince! + CLOSE);
    expect(b.ranged!.oom).toBe(true);
    expect(foeMode(f, b)).toBe('melee');
  });

  it('goes back to ranged once its mana is over twice the cost, and casts again', () => {
    const s = bolt(400);
    const b = caster([s], [cast(s, { mode: 'ranged', initial: [1000, 1000], repeat: [1000, 1000] })], 2000);
    const f = fightIn(contentWith(s), [mage()], [b], 3);
    const modes = watch(f, b, 90_000);
    expect(modes.map((m) => m[1]).slice(0, 3)).toEqual(['ranged', 'melee', 'ranged']);
    const back = modes[2][0];
    expect(castTimes(f, 'boss', s.id).some((t) => t > back)).toBe(true);
  });
});

describe('walking in against a melee victim', () => {
  it('a solo warrior has it swinging from closeMs after the pull', () => {
    const s = bolt(0);
    const b = caster([s], [cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], 1e6);
    const f = fightIn(contentWith(s), [warrior()], [b], 5);
    const modes = watch(f, b, 12_000);
    expect(modes).toEqual([[0, 'ranged'], [REACH, 'melee']]);
    const w = whites(f);
    expect(w.length).toBeGreaterThan(0);
    expect(w[0]).toBeGreaterThanOrEqual(REACH);
    expect(w[0]).toBeLessThan(REACH + 2500);
  });

  it('a caster whose victim fights another foe keeps standing back and casting', () => {
    const s = bolt(1);
    const b = caster([s], [cast(s, { initial: [1000, 1000], repeat: [1500, 1500] })], 1e6);
    const other = boss(null, { hp: [1e12, 1e12] }, 'other');
    const tank = warrior();
    const f = fightIn(contentWith(s), [tank, inert(mate('Prêtre', 60, 'heal', 'Priest'))], [other, b], 3);
    expect(b.target).toBe(tank.id);
    const modes = watch(f, b, 30_000);
    expect(modes).toEqual([[0, 'ranged']]);
    expect(whites(f)).toEqual([]);
    expect(castTimes(f, 'boss', s.id).length).toBeGreaterThan(15);
  });

  it('a rooted victim leaves it standing back; the root lifted, it walks in', () => {
    const s = bolt(0);
    const b = caster([s], [cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], 1e6);
    const tank = warrior();
    const f = fightIn(contentWith(s), [tank], [b], 3);
    tank.auras.push({ id: 9999, kind: 'root', key: 'root', by: 'boss', target: tank.id, until: 10_000, amount: 0, school: 'physical', stacks: 1, spell: s, effect: 0 });
    const modes = watch(f, b, 20_000);
    expect(modes[0]).toEqual([0, 'ranged']);
    expect(modes[1][1]).toBe('melee');
    const at = modes[1][0];
    expect(at).toBeGreaterThanOrEqual(10_000);
    expect(whites(f, 0, at)).toEqual([]);
  });

  it('a melee-mode creature goes back to ranged when its victim is rooted', () => {
    const s = bolt(0);
    const b = caster([s], [], 1e6);
    const tank = warrior();
    const f = fightIn(contentWith(s), [tank], [b], 3);
    f.advance(REACH + 100);
    expect(b.mode).toBe('melee');
    tank.auras.push({ id: 9999, kind: 'root', key: 'root', by: 'boss', target: tank.id, until: 1e9, amount: 0, school: 'physical', stacks: 1, spell: s, effect: 0 });
    f.advance(REACH + 100 + 2 * CONFIG.combat.regenMs);
    expect(b.mode).toBe('ranged');
  });
});

describe('casts by mode, near and chance', () => {
  it('twin entries play in their own mode', () => {
    const r = bolt(0);
    const m = bolt(0);
    const b = caster([r], [cast(r, { mode: 'ranged', repeat: [1000, 1000] }), cast(m, { mode: 'melee', repeat: [1000, 1000] })], 1e6);
    const f = fightIn(contentWith(r, m), [warrior()], [b], 3);
    f.advance(15_000);
    const rt = castTimes(f, 'boss', r.id);
    const mt = castTimes(f, 'boss', m.id);
    expect(rt.length).toBeGreaterThan(0);
    expect(mt.length).toBeGreaterThan(5);
    expect(Math.max(...rt)).toBeLessThanOrEqual(REACH);
    expect(Math.min(...mt)).toBeGreaterThanOrEqual(REACH);
  });

  it('a shooter entry is never cast in melee', () => {
    const shot = bolt(0);
    const b = caster([shot], [cast(shot, { mode: 'ranged', initial: [500, 500], repeat: [500, 500] })], 1e6);
    const f = fightIn(contentWith(shot), [warrior()], [b], 3);
    f.advance(20_000);
    const t = castTimes(f, 'boss', shot.id);
    expect(t.length).toBeGreaterThan(0);
    expect(Math.max(...t)).toBeLessThanOrEqual(REACH);
  });

  it('a near entry is cast only once it has reached its victim', () => {
    const nova = bolt(0);
    const s = bolt(0);
    const casts = (): CreatureCast[] => [cast(s, { repeat: [1000, 1000] }), cast(nova, { near: true, initial: [500, 500], repeat: [1000, 1000] })];
    const w = caster([s], casts(), 1e6);
    const fw = fightIn(contentWith(s, nova), [warrior()], [w], 3);
    fw.advance(10_000);
    const tw = castTimes(fw, 'boss', nova.id);
    expect(tw.length).toBeGreaterThan(3);
    expect(Math.min(...tw)).toBeGreaterThanOrEqual(CLOSE);
    // Against a mage with mana to spare, the caster stays back: the nova never goes off.
    const m = caster([s], casts(), 1e6);
    const fm = fightIn(contentWith(s, nova), [mage()], [m], 3);
    fm.advance(30_000);
    expect(m.mode).toBe('ranged');
    expect(castTimes(fm, 'boss', nova.id)).toEqual([]);
    expect(inReach(fm, m)).toBe(false);
  });

  it('a chance entry casts at about 75 % per list tick in ranged mode, and a repeat of 0 is not a cast per gcd', () => {
    const s = bolt(0);
    const total = (chance: CreatureCast['chance']): number => {
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const b = caster([s], [cast(s, { initial: [CR.listTickMs, CR.listTickMs], repeat: [0, 0], ...(chance ? { chance } : {}) })], 1e6);
        const f = fightIn(contentWith(s), [mage()], [b], seed);
        f.advance(60_000);
        n += castTimes(f, 'boss', s.id).length;
      }
      return n / 40;
    };
    const ticks = 60_000 / CR.listTickMs;
    const rolled = total([75, 25]);
    expect(rolled).toBeGreaterThan(0.65 * ticks);
    expect(rolled).toBeLessThan(0.85 * ticks);
    // (Without a chance, a repeat of 0 casts at every gcd.)
    expect(total(undefined)).toBeGreaterThan(0.9 * (60_000 / CR.gcdMs));
  });

  it('a chance entry rolls its melee share in melee mode', () => {
    const s = bolt(0);
    const b = caster([s], [cast(s, { initial: [CR.listTickMs, CR.listTickMs], repeat: [0, 0], chance: [100, 0] })], 1e6);
    const f = fightIn(contentWith(s), [warrior()], [b], 3);
    f.advance(30_000);
    // Always cast in ranged mode (the first 2 s), never after.
    const t = castTimes(f, 'boss', s.id);
    expect(t.length).toBeGreaterThan(0);
    expect(Math.max(...t)).toBeLessThanOrEqual(REACH);
  });
});

describe('what keeps it from its spell', () => {
  it('a silenced caster walks in, and stands back again when the silence is over', () => {
    const s = bolt(0);
    const b = caster([s], [cast(s, { repeat: [1000, 1000] })], 1e6);
    const m = mage();
    const f = fightIn(contentWith(s), [m], [b], 3);
    f.advance(3000);
    expect(b.mode).toBe('ranged');
    const hush = spell([{ kind: 'aura', aura: 'silence', target: 'enemy', min: 0, max: 0, perLevel: 0 }], { durationMs: 5000 });
    f.castNow(m, hush, b);
    expect(b.auras.some((a) => a.kind === 'silence')).toBe(true);
    expect(b.mode).toBe('melee');
    f.advance(3000 + 5000 + 2 * CONFIG.combat.regenMs);
    expect(b.mode).toBe('ranged');
  });
});

describe('a creature that never swings still reads its threat', () => {
  it('turns on the second at 130 % of the first’s threat', () => {
    const b = caster([], [], 0, { ranged: { main: [], chase: 25, noMelee: true } });
    const tank = inert(warrior());
    const m = inert(mage());
    const f = fightIn(contentWith(), [tank, m], [b], 3);
    expect(b.target).toBe(tank.id);
    b.threat.set(tank.id, 100);
    b.threat.set(m.id, 125);
    f.advance(6000);
    expect(b.target).toBe(tank.id);
    b.threat.set(m.id, 131);
    f.advance(12_000);
    expect(b.target).toBe(m.id);
    expect(whites(f)).toEqual([]);
  });
});

describe('the mode events replay whatever the step', () => {
  it('17 ms against 100 ms against one go: the same records', () => {
    const s = bolt(100);
    const play = (step: number) => {
      const b = caster([s], [cast(s, { initial: [1000, 1000], repeat: [1000, 1000], chance: [75, 25] })], 900);
      const f = fightIn(contentWith(s), [warrior(), mage()], [b], 9);
      for (let t = step; t < 40_000; t += step) f.advance(t);
      f.advance(40_000);
      return f;
    };
    const a = play(40_000);
    expect(castTimes(a, 'boss', s.id).length).toBeGreaterThan(0);
    expect(JSON.stringify(play(17).log)).toBe(JSON.stringify(a.log));
    expect(JSON.stringify(play(100).log)).toBe(JSON.stringify(a.log));
  });
});

describe('flee', () => {
  const bolt0 = () => bolt(0);
  /** A boss that casts a bolt each second and white-swings, with this much life and flee threshold; the tank does nothing of its own. */
  function runner(over: Partial<CreatureDef> = {}, b0 = bolt0()): { b: Unit; f: Fight; tank: Unit } {
    const b = boss([cast(b0, { initial: [500, 500], repeat: [1000, 1000] })], { hp: [1e6, 1e6], dmg: [5, 5], ...over });
    const tank = inert(warrior());
    return { b, tank, f: fightIn(contentWith(b0), [tank], [b], 4) };
  }
  /** A blow on the boss from this unit, for this share of its life (the fight's own strike: the hook every hp loss goes through). */
  const hitFor = (f: Fight, by: Unit, b: Unit, pct: number): void =>
    (f as unknown as { strike(...a: unknown[]): void }).strike(by, b, (b.stats.hpMax * pct) / 100, 'physical', 0, 'hit', true, false);
  const fleeRecs = (f: Fight) => f.log.filter((r) => r.kind === 'flee');
  const bossActs = (f: Fight, from: number, to: number) => f.log.filter((r) => r.by === 'boss' && r.kind !== 'flee' && r.t > from && r.t < to);

  it('one flee record at or under its threshold, none above it, none for a creature with no flee', () => {
    const a = runner({ flee: 15 });
    a.f.advance(2000);
    hitFor(a.f, a.tank, a.b, 80);
    a.f.advance(3000);
    expect(fleeRecs(a.f)).toEqual([]);
    hitFor(a.f, a.tank, a.b, 6);
    expect(fleeRecs(a.f)).toHaveLength(1);
    expect(fleeRecs(a.f)[0]).toMatchObject({ by: 'boss', to: 'boss' });
    expect(a.b.hp / a.b.stats.hpMax).toBeLessThanOrEqual(0.15);
    expect(a.b.fled).toBe(true);
    const n = runner();
    n.f.advance(2000);
    hitFor(n.f, n.tank, n.b, 99);
    n.f.advance(20_000);
    expect(fleeRecs(n.f)).toEqual([]);
  });

  it('no swing and no cast for fleeMs, then it acts again; never a second flee', () => {
    const { b, f, tank } = runner({ flee: 50 });
    f.advance(2000);
    expect(bossActs(f, 0, 2000).length).toBeGreaterThan(0);
    hitFor(f, tank, b, 60);
    const t0 = fleeRecs(f)[0].t;
    f.advance(t0 + CR.fleeMs - 1);
    expect(foeMode(f, b)).toBe('flee');
    expect(bossActs(f, t0, t0 + CR.fleeMs)).toEqual([]);
    f.advance(t0 + CR.fleeMs + 4000);
    expect(foeMode(f, b)).toBe('melee');
    expect(bossActs(f, t0 + CR.fleeMs - 1, t0 + CR.fleeMs + 4000).length).toBeGreaterThan(0);
    // It is hit down again after it came back: it does not run twice.
    hitFor(f, tank, b, 20);
    f.advance(t0 + 3 * CR.fleeMs);
    expect(fleeRecs(f)).toHaveLength(1);
  });

  it('a cast in progress is cancelled by the flee: it never lands, and no lockout is left', () => {
    const slow = bolt(0, { castMs: 3000 });
    const { b, f, tank } = runner({ flee: 50 }, slow);
    f.advance(1500);
    expect(b.casting).not.toBeNull();
    hitFor(f, tank, b, 60);
    expect(b.casting).toBeNull();
    f.advance(1500 + CR.fleeMs - 100);
    expect(f.log.filter((r) => r.by === 'boss' && r.spell === slow.id && r.kind !== 'cast')).toEqual([]);
    expect(b.lockedUntil?.[slow.school] ?? 0).toBe(0);
  });

  it('meleeBelow keeps a ranged creature in melee for good', () => {
    const s = bolt(10);
    const b = caster([s], [cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], 1e6, { hp: [1e6, 1e6], ranged: { main: [s.id], chase: 25, meleeBelow: 50 } });
    const m = inert(mage());
    const f = fightIn(contentWith(s), [m], [b], 6);
    f.advance(3000);
    expect(b.mode).toBe('ranged');
    hitFor(f, m, b, 60);
    f.advance(3500);
    expect(b.ranged!.off).toBe(true);
    expect(b.mode).toBe('melee');
    f.advance(30_000);
    expect(b.mode).toBe('melee');
  });

  it('a party melee unit lands no hit on the fleer for its reaction time, a ranged one keeps hitting', () => {
    const play = (mastery: number) => {
      const tank = warrior();
      tank.mastery = mastery;
      const m = mage();
      const b = boss(null, { hp: [1e6, 1e6], flee: 99.9999 });
      const f = fightIn(contentWith(), [tank, m], [b], 8);
      f.advance(30_000);
      const t0 = fleeRecs(f)[0].t;
      return { f, tank, m, t0, react: reactMs(tank) };
    };
    for (const mastery of [1, 50, 99]) {
      const { f, tank, m, t0, react } = play(mastery);
      const hits = (id: string, from: number, to: number) => f.log.filter((r) => r.by === id && r.to === 'boss' && BLOWS.has(r.kind) && r.t > from && r.t < to);
      expect(hits(tank.id, t0, t0 + react)).toEqual([]);
      expect(hits(tank.id, t0 + react - 1, t0 + CR.fleeMs).length).toBeGreaterThan(0);
      expect(hits(m.id, t0, t0 + CR.fleeMs).length).toBeGreaterThan(0);
    }
    expect(play(1).react).toBeGreaterThan(play(99).react);
  });

  it('replays the same whatever the step, with a flee in the fight', () => {
    const play = (step: number) => {
      const tank = warrior();
      const b = boss([cast(bolt(0), { initial: [500, 500], repeat: [1000, 1000] })], { hp: [20_000, 20_000], dmg: [5, 5], flee: 60 });
      const f = fightIn(contentWith(), [tank, mage()], [b], 12);
      for (let t = step; t < 40_000; t += step) f.advance(t);
      f.advance(40_000);
      return f;
    };
    const a = play(40_000);
    expect(a.log.filter((r) => r.kind === 'flee')).toHaveLength(1);
    expect(JSON.stringify(play(17).log)).toBe(JSON.stringify(a.log));
    expect(JSON.stringify(play(100).log)).toBe(JSON.stringify(a.log));
  });
});
