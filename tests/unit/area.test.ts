import { afterEach, describe, expect, it } from 'vitest';
import type { SpellArea } from '../../src/content/types.ts';
import type { Aura } from '../../src/sim/combat/index.ts';
import { creatureUnit } from '../../src/sim/combat/index.ts';
import { applyAura, refresh } from '../../src/sim/combat/index.ts';
import { avoidChance, reach } from '../../src/sim/combat/area.ts';
import { pickTarget } from '../../src/sim/combat/rotation.ts';
import { applyCallers, applySkill } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Rng } from '../../src/sim/rng.ts';
import { hero, mate, rankOf } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { avoided, boss, cast, castTimes, contentWith, fightIn, inert, landed, party5, playTo, spell, strike } from './helpers/area.ts';

/*
 * The fight engine's areas (combat/area.ts): who a creature's area effect reaches, and whether a person moves out of it. All on
 * synthetic spells and bosses over the real world (the committed one carries no `area` yet), a party of five whose tank is the
 * victim, a rogue and a pet in melee, a mage and a priest at range.
 */

// (CONFIG is read-only to the game, not to a test that pins a number for its own length.)
const V = CONFIG.combat.avoid as { -readonly [K in keyof typeof CONFIG.combat.avoid]: number };
const saved = { ...V };
/** Pins the avoid chance for a test (min = max): 1 always moves out, 0 never. Put back after each test. */
const pin = (p: number): void => { V.min = p; V.max = p; };
afterEach(() => Object.assign(V, saved));

/** A boss that casts `s` at 1 s and every `every` ms, against the five, up to `ms`; returns the fight and the party. */
function run(s: ReturnType<typeof spell>, ms: number, every = 100_000, seed = 1) {
  const p = party5();
  const b = boss([cast(s, { repeat: [every, every] })]);
  const f = fightIn(contentWith(s), p.all, [b], seed);
  playTo(f, ms);
  return { f, p, b };
}

describe('who an area reaches', () => {
  it('a short area around the caster spares the units at range and hits the victim, the melee and the pets', () => {
    const { f, p } = run(spell([strike({ r: 8, at: 'caster' })]), 2000);
    const id = f.log.find((r) => r.kind === 'cast' && r.by === 'boss')?.spell as number;
    expect(new Set(landed(f, id))).toEqual(new Set([p.tank.id, p.rogue.id, p.pet.id]));
  });

  it('a caster fighting alone is still hit, though range.ts puts a mage at range', () => {
    const s = spell([strike({ r: 8, at: 'caster' })]);
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const f = fightIn(contentWith(s), [mage], [boss([cast(s)])]);
    playTo(f, 2000);
    expect(landed(f, s.id)).toEqual([mage.id]);
  });

  it('an area around the caster reaches the ranged from 30 yd, not under (they stand at their spells’ range)', () => {
    const s30 = spell([strike({ r: 30, at: 'caster' })], { castMs: 2000 });
    const { f, p } = run(s30, 4000);
    expect(new Set([...landed(f, s30.id), ...avoided(f, s30.id)])).toEqual(new Set(p.all.map((u) => u.id)));
    const s25 = spell([strike({ r: 25, at: 'caster' })], { castMs: 2000 });
    const r25 = run(s25, 4000);
    expect(new Set([...landed(r25.f, s25.id), ...avoided(r25.f, s25.id)])).toEqual(new Set([r25.p.tank.id, r25.p.rogue.id, r25.p.pet.id]));
  });

  it('a far area (30 yd and more) hits everyone', () => {
    for (const r of [30, 40]) {
      const s = spell([strike({ r, at: 'caster' })], { castMs: 2000 });
      const { f, p } = run(s, 4000);
      expect(new Set([...landed(f, s.id), ...avoided(f, s.id)]), `r ${r}`).toEqual(new Set(p.all.map((u) => u.id)));
    }
  });

  it('a cone of 180 degrees or more hits the victim and the melee, as the clump does', () => {
    const s = spell([strike({ r: 40, at: 'cone', angle: 180 })]);
    const { f, p } = run(s, 2000);
    expect(new Set(landed(f, s.id))).toEqual(new Set([p.tank.id, p.rogue.id, p.pet.id]));
  });

  it('a cone in front (a positive angle, or none) hits its victim and the units holding the caster, no one else', () => {
    for (const area of [{ r: 40, at: 'cone' }, { r: 40, at: 'cone', angle: 90 }] as const) {
      const s = spell([strike(area)]);
      const { f, p } = run(s, 2000);
      expect(landed(f, s.id), `${area.angle}`).toEqual([p.tank.id]);
    }
    const p = party5();
    const s = spell([strike({ r: 40, at: 'cone', angle: 90 })]);
    const f = fightIn(contentWith(s), p.all, [boss([cast(s)])]);
    p.rogue.holds = f.foes[0].id;
    expect(reach(f, f.foes[0], { r: 40, at: 'cone', angle: 90 }, s, null).map((u) => u.id)).toEqual([p.tank.id, p.rogue.id]);
  });

  it('a cone behind (a negative angle) hits the melee that is neither its victim nor a tank', () => {
    const s = spell([strike({ r: 40, at: 'cone', angle: -82 })]);
    const { f, p } = run(s, 2000);
    expect(new Set(landed(f, s.id))).toEqual(new Set([p.rogue.id, p.pet.id]));
  });

  it('a cone behind a dragon reaches only coneBehind of the melee (3, as Classic raids stood), drawn from the fight own stream', () => {
    const units = [mate('Guerrier', 60, 'tank', 'Tank'), ...Array.from({ length: 10 }, (_, i) => inert(mate('Voleur', 60, 'dps', `R${i}`)))];
    const s = spell([strike({ r: 40, at: 'cone', angle: -82 })]);
    const f = fightIn(contentWith(s), units, [boss([cast(s)])]);
    const area = { r: 40, at: 'cone', angle: -82 } as const;
    const hit = reach(f, f.foes[0], area, s, null, new Rng(1));
    expect(CONFIG.combat.area.coneBehind).toBe(3);
    expect(hit).toHaveLength(3);
    expect(hit.every((u) => u.role === 'dps')).toBe(true);
    // (Another draw, another three; the same stream, the same three.)
    expect(reach(f, f.foes[0], area, s, null, new Rng(1)).map((u) => u.id)).toEqual(hit.map((u) => u.id));
    expect(new Set([2, 3, 4, 5].flatMap((n) => reach(f, f.foes[0], area, s, null, new Rng(n)).map((u) => u.id))).size).toBeGreaterThan(3);
    // (Without a stream, a count for a decision: the first three in order.)
    expect(reach(f, f.foes[0], area, s, null)).toHaveLength(3);
    // (A cone of fewer melee than that hits them all.)
    const few = fightIn(contentWith(s), units.slice(0, 3), [boss([cast(s)])]);
    expect(reach(few, few.foes[0], area, s, null, new Rng(1))).toHaveLength(2);
  });

  it('whoever a foe is holding is in melee, though they stand at range', () => {
    const p = party5();
    const s = spell([strike({ r: 8, at: 'caster' })]);
    const add = boss(null, {}, 'add');
    const f = fightIn(contentWith(s), p.all, [boss([cast(s)]), add]);
    add.target = p.priest.id;
    expect(f.foes[0].target).toBe(p.tank.id);
    expect(reach(f, f.foes[0], { r: 8, at: 'caster' }, s, null).map((u) => u.id)).toEqual([p.tank.id, p.rogue.id, p.priest.id, p.pet.id].sort((a, b) => p.all.findIndex((u) => u.id === a) - p.all.findIndex((u) => u.id === b)));
  });

  it('an area around a target takes the target and round(r / 5) neighbours of its group, in the party’s order, wrapping round', () => {
    const p = party5();
    const s = spell([strike({ r: 5, at: 'target' })]);
    const f = fightIn(contentWith(s), p.all, [boss([cast(s)])]);
    const ids = (r: number, target: ReturnType<typeof party5>['tank']) => reach(f, f.foes[0], { r, at: 'target' }, s, target).map((u) => u.id);
    // The tank's group is the melee one: after it in the order, the rogue then the pet.
    expect(ids(5, p.tank)).toEqual([p.tank.id, p.rogue.id]);
    expect(ids(10, p.tank)).toEqual([p.tank.id, p.rogue.id, p.pet.id]);
    expect(ids(30, p.tank)).toEqual([p.tank.id, p.rogue.id, p.pet.id]);
    // The pet's: wrapping round to the tank, then the rogue.
    expect(ids(15, p.pet)).toEqual([p.pet.id, p.tank.id, p.rogue.id]);
    // A mage's group is the ranged one: the priest.
    expect(ids(30, p.mage)).toEqual([p.mage.id, p.priest.id]);
    // Under 2.5 yd: nobody beside the target.
    expect(ids(2, p.tank)).toEqual([p.tank.id]);
  });

  it('neighboursMax caps the crowd of a large area', () => {
    const units = Array.from({ length: 12 }, (_, i) => inert(mate('Voleur', 60, 'dps', `R${i}`)));
    const s = spell([strike({ r: 60, at: 'target' })]);
    const f = fightIn(contentWith(s), units, [boss([cast(s)])]);
    expect(reach(f, f.foes[0], { r: 60, at: 'target' }, s, units[0])).toHaveLength(1 + CONFIG.combat.area.neighboursMax);
  });

  it('maxTargets keeps that many, the cast’s target first', () => {
    const p = party5();
    const s = spell([strike({ r: 40, at: 'caster' })], { maxTargets: 2 });
    const f = fightIn(contentWith(s), p.all, [boss([cast(s)])]);
    expect(reach(f, f.foes[0], { r: 40, at: 'caster' }, s, null).map((u) => u.id)).toEqual([p.tank.id, p.mage.id]);
    // The target first even when it stands last.
    const t = spell([strike({ r: 40, at: 'target' })], { maxTargets: 2 });
    expect(reach(f, f.foes[0], { r: 40, at: 'target' }, t, p.pet).map((u) => u.id)).toEqual([p.pet.id, p.tank.id]);
  });

  it('maxTargets caps a party unit’s area spell too: the focus first, then the order', () => {
    const mage = hero('Mage', 60);
    const foes = Array.from({ length: 4 }, (_, i) => boss(null, { armor: 0 }, `f${i}`));
    const fb = rankOf('Mage', 'Fireball');
    const s = spell([{ kind: 'damage', school: 'fire', min: 1, max: 1, perLevel: 0, aoe: true }], { castMs: 0, maxTargets: 2 });
    const f = fightIn(contentWith(s, fb), [mage], foes);
    f.castNow(mage, s, foes[2]);
    expect(f.log.filter((r) => r.spell === s.id && ['hit', 'crit', 'resist'].includes(r.kind)).map((r) => r.to)).toEqual(['f2', 'f0']);
  });

  it('a creature’s area effect with no area is an importer bug: the fight throws, naming the spell', () => {
    const p = party5();
    const s = spell([{ kind: 'damage', school: 'fire', min: 0, max: 0, perLevel: 0, aoe: true }]);
    const f = fightIn(contentWith(s), p.all, [boss([cast(s)])]);
    expect(() => playTo(f, 2000)).toThrow(`spell ${s.id})`);
  });
});

/** The share of a spell’s resolutions on a unit that it moved out of, over 2,000 casts. */
function rate(s: ReturnType<typeof spell>, u: ReturnType<typeof mate>, others: ReturnType<typeof party5>['all'] = []): number {
  const tank = mate('Guerrier', 60, 'tank', 'Tank');
  const b = boss([cast(s, { initial: [1000, 1000], repeat: [3000, 3000] })]);
  const f = fightIn(contentWith(s), [tank, inert(u), ...others], [b], 5);
  f.log.length = 0;
  playTo(f, 6_000_000, 6_000_000);
  const moved = avoided(f, s.id).filter((x) => x === u.id).length;
  const hit = landed(f, s.id).filter((x) => x === u.id).length;
  return moved / (moved + hit);
}

describe('moving out of an area', () => {
  it('the rate follows the formula by mastery, for a cast-time spell and an instant one', () => {
    const rates: string[] = [];
    for (const [name, castMs, base] of [['cast', 2000, V.cast], ['instant', 0, V.instant]] as const) {
      for (const m of [20, 50, 80]) {
        const s = spell([strike({ r: 8, at: 'caster' })], { castMs });
        const u = mate('Voleur', 60, 'dps', 'Walker');
        u.mastery = m;
        const got = rate(s, u);
        const want = Math.min(V.max, Math.max(V.min, base + (m - 50) * V.perPoint));
        rates.push(`${name} m${m}: ${(100 * got).toFixed(1)} % (formula ${(100 * want).toFixed(1)} %)`);
        expect(Math.abs(got - want), `${name} ${m}`).toBeLessThan(0.05);
      }
    }
    console.log(rates.join('\n'));
  });

  it('a short cast time sits between the instant base and the cast base', () => {
    const s = spell([strike({ r: 8, at: 'caster' })], { castMs: V.castMs / 2 });
    const u = mate('Voleur', 60, 'dps', 'Walker');
    const f = fightIn(contentWith(s), [mate('Guerrier', 60, 'tank', 'Tank'), u], [boss([cast(s)])]);
    expect(avoidChance(f, f.foes[0], s, { r: 8, at: 'caster' }, u, false)).toBeCloseTo((V.instant + V.cast) / 2, 6);
  });

  it('the victim never moves out; a stunned unit, a pet and an away unit never do either', () => {
    pin(1);
    const s = spell([strike({ r: 8, at: 'caster' })]);
    const p = party5();
    const stunned = inert(mate('Voleur', 60, 'dps', 'Stunned'));
    stunned.stunnedUntil = 1e9;
    const away = inert(mate('Voleur', 60, 'dps', 'Away'));
    away.idle = true;
    const walker = inert(mate('Voleur', 60, 'dps', 'Walker'));
    const f = fightIn(contentWith(s), [p.tank, p.pet, stunned, away, walker], [boss([cast(s, { repeat: [3000, 3000] })])]);
    playTo(f, 30_000);
    expect(new Set(avoided(f, s.id))).toEqual(new Set([walker.id]));
    expect(landed(f, s.id).filter((x) => x === p.tank.id).length).toBeGreaterThan(5);
    expect(landed(f, s.id)).toContain(stunned.id);
    expect(landed(f, s.id)).toContain(away.id);
    expect(landed(f, s.id)).toContain(p.pet.id);
  });

  it('an instant area over maxYd cannot be outrun; a cast one of the same radius can', () => {
    pin(1);
    const big = spell([strike({ r: V.maxYd + 5, at: 'caster' })]);
    const u = inert(mate('Voleur', 60, 'dps', 'Walker'));
    const f = fightIn(contentWith(big), [mate('Guerrier', 60, 'tank', 'Tank'), u], [boss([cast(big)])]);
    playTo(f, 3000);
    expect(landed(f, big.id)).toContain(u.id);
    expect(avoided(f, big.id)).toEqual([]);
    const timed = spell([strike({ r: V.maxYd + 5, at: 'caster' })], { castMs: 2000 });
    const u2 = inert(mate('Voleur', 60, 'dps', 'Walker'));
    const g = fightIn(contentWith(timed), [mate('Guerrier', 60, 'tank', 'Tank'), u2], [boss([cast(timed)])]);
    playTo(g, 5000);
    expect(avoided(g, timed.id)).toEqual([u2.id]);
  });

  it('a spell with a damage and an aura on the same area rolls once per unit', () => {
    const s = spell([strike({ r: 8, at: 'caster' }), { kind: 'aura', aura: 'dot', target: 'enemies', min: 0, max: 0, perLevel: 0, periodMs: 1000, school: 'fire', area: { r: 8, at: 'caster' } }], { durationMs: 1000 });
    const u = mate('Voleur', 60, 'dps', 'Walker');
    u.mastery = 50;
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const f = fightIn(contentWith(s), [tank, inert(u)], [boss([cast(s, { repeat: [3000, 3000] })])], 9);
    playTo(f, 900_000);
    const casts = castTimes(f, 'boss', s.id);
    // (The tick of the dot rolls again, at its own base: only the moves made at a cast are this test's.)
    const moved = f.log.filter((r) => r.kind === 'avoid' && r.to === u.id && casts.includes(r.t)).map((r) => r.t);
    const hits = f.log.filter((r) => (r.kind === 'hit' || r.kind === 'crit') && r.spell === s.id && r.to === u.id).map((r) => r.t);
    const gains = f.log.filter((r) => r.kind === 'gain' && r.spell === s.id && r.to === u.id).map((r) => r.t);
    const resists = f.log.filter((r) => r.kind === 'resist' && r.partial === undefined && r.spell === s.id && r.to === u.id).map((r) => r.t);
    // Every cast either moved the unit out (neither effect lands) or did not (both do, bar a hit roll lost for both together).
    expect(moved.length + hits.length + resists.length).toBe(casts.length);
    expect(gains.length).toBe(hits.length);
    for (const t of moved) expect(hits).not.toContain(t);
    for (const t of moved) expect(gains).not.toContain(t);
    expect(moved.length).toBeGreaterThan(20);
  });

  it('moving loses the cast in progress and delays the next action by moveMs', () => {
    pin(1);
    // A far area announced by a short cast reaches the mage, who is mid-way through a long Fireball when it lands.
    const s = spell([strike({ r: 40, at: 'caster' })], { castMs: 500 });
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const fb = rankOf('Mage', 'Fireball');
    const f = fightIn(contentWith(s), [tank, mage], [boss([cast(s, { initial: [800, 800] })])]);
    // (The tank holds the boss whatever the mage does.)
    f.foes[0].threat.set(tank.id, 1e12);
    playTo(f, 800);
    const started = f.log.filter((r) => r.kind === 'cast' && r.by === mage.id && r.t < 800);
    expect(started.length, 'the mage is casting when the boss casts').toBeGreaterThan(0);
    expect(fb.castMs).toBeGreaterThan(1500);
    playTo(f, 10_000);
    const t = f.log.find((r) => r.kind === 'avoid' && r.to === mage.id)?.t as number;
    expect(t).toBeGreaterThan(0);
    // The cast started before the move does not land: no blow of that spell between the move and the next cast.
    const next = f.log.find((r) => r.kind === 'cast' && r.by === mage.id && r.t > t);
    expect(next, 'he casts again').toBeDefined();
    expect((next as { t: number }).t).toBeGreaterThanOrEqual(t + V.moveMs);
    const lost = started[started.length - 1];
    expect(f.log.some((r) => r.by === mage.id && r.spell === lost.spell && r.t > t && r.t < (next as { t: number }).t && ['hit', 'crit', 'resist'].includes(r.kind))).toBe(false);
  });

  it('a periodic area: a unit that stays takes every tick, a unit that leaves at a tick takes none after', () => {
    const s = spell(
      [{ kind: 'aura', aura: 'dot', target: 'enemies', min: 0, max: 0, perLevel: 0, periodMs: 1000, school: 'fire', area: { r: 8, at: 'caster', ground: true } }],
      { durationMs: 6000 },
    );
    const mk = () => {
      const stays = inert(mate('Voleur', 60, 'dps', 'Stays'));
      const leaves = inert(mate('Voleur', 60, 'dps', 'Leaves'));
      const f = fightIn(contentWith(s), [mate('Guerrier', 60, 'tank', 'Tank'), stays, leaves], [boss([cast(s)])]);
      return { f, stays, leaves };
    };
    pin(0);
    const a = mk();
    playTo(a.f, 12_000);
    const ticks = (f: typeof a.f, id: string) => f.log.filter((r) => r.kind === 'periodic' && r.spell === s.id && r.to === id).length;
    expect(ticks(a.f, a.stays.id)).toBe(6);
    expect(avoided(a.f, s.id)).toEqual([]);
    // Same fight, but from the third second the units move out at every roll: the first tick after that ends the aura.
    const b = mk();
    playTo(b.f, 2500);
    expect(ticks(b.f, b.stays.id)).toBe(1);
    pin(1);
    playTo(b.f, 12_000);
    expect(ticks(b.f, b.stays.id)).toBe(1);
    expect(avoided(b.f, s.id).sort()).toEqual([b.leaves.id, b.stays.id].sort());
    expect(b.stays.auras.filter((x) => x.spell === s)).toEqual([]);
  });

  it('the pulses of a channelled periodic cast skip a unit that moved out of it, and roll for the others', () => {
    const pulse = spell([strike({ r: 8, at: 'caster' })]);
    const inferno = spell([{ kind: 'aura', aura: 'periodicTrigger', target: 'self', min: 0, max: 0, perLevel: 0, periodMs: 1000, spell: pulse.id }], { channelMs: 8000 });
    const mk = () => {
      const a = inert(mate('Voleur', 60, 'dps', 'A'));
      const f = fightIn(contentWith(pulse, inferno), [mate('Guerrier', 60, 'tank', 'Tank'), a], [boss([cast(inferno)])]);
      return { f, a };
    };
    pin(0);
    const stay = mk();
    playTo(stay.f, 12_000);
    expect(landed(stay.f, pulse.id).filter((x) => x === stay.a.id).length).toBe(8);
    const go = mk();
    playTo(go.f, 3500);
    const before = landed(go.f, pulse.id).filter((x) => x === go.a.id).length;
    expect(before).toBe(2);
    pin(1);
    playTo(go.f, 4500);
    expect(avoided(go.f, pulse.id)).toEqual([go.a.id]);
    // It stays out until the cast ends, even when the rolls would fail: no more pulses on it, no more records.
    pin(0);
    playTo(go.f, 12_000);
    expect(landed(go.f, pulse.id).filter((x) => x === go.a.id).length).toBe(before);
    expect(avoided(go.f, pulse.id)).toEqual([go.a.id]);
  });
});

describe('the tags’ levers on moving out', () => {
  const chance = (u: ReturnType<typeof mate>, s: ReturnType<typeof spell>): number => {
    const f = fightIn(contentWith(s), [mate('Guerrier', 60, 'tank', 'Tank'), u], [boss([cast(s)])]);
    return avoidChance(f, f.foes[0], s, { r: 8, at: 'caster' }, u, false) as number;
  };
  const instant = spell([strike({ r: 8, at: 'caster' })]);
  const timed = spell([strike({ r: 8, at: 'caster' })], { castMs: 2000 });

  it('careful adds its points, tunnel halves, laggy halves the instant ones only', () => {
    const plain = mate('Voleur', 60, 'dps', 'P');
    applySkill(plain, 50, []);
    expect(chance(plain, instant)).toBeCloseTo(V.instant, 6);
    const careful = mate('Voleur', 60, 'dps', 'C');
    applySkill(careful, 50, ['careful']);
    expect(chance(careful, instant)).toBeCloseTo(V.instant + (CONFIG.tags.rules.careful.avoid ?? 0) / 100, 6);
    const tunnel = mate('Voleur', 60, 'dps', 'T');
    applySkill(tunnel, 50, ['tunnel']);
    expect(chance(tunnel, instant)).toBeCloseTo(V.instant * 0.5, 6);
    expect(chance(tunnel, timed)).toBeCloseTo(V.cast * 0.5, 6);
    const laggy = mate('Voleur', 60, 'dps', 'L');
    applySkill(laggy, 50, ['laggy']);
    expect(chance(laggy, instant)).toBeCloseTo(V.instant * 0.5, 6);
    expect(chance(laggy, timed)).toBeCloseTo(V.cast, 6);
  });

  it('a caller helps the others and not themselves, two callers at most', () => {
    const pts = CONFIG.tags.rules.caller.groupAvoid as number;
    const make = (tags: Array<readonly ['caller'] | readonly []>) => {
      const people = tags.map((t, i) => ({ u: mate('Voleur', 60, 'dps', `X${i}`), traits: [...t] as Array<'caller'> }));
      for (const p of people) applySkill(p.u, 50, p.traits);
      applyCallers(people);
      return people.map((p) => p.u.avoidPts ?? 0);
    };
    expect(make([['caller'], []])).toEqual([0, pts]);
    expect(make([['caller'], ['caller'], []])).toEqual([pts, pts, 2 * pts]);
    expect(make([['caller'], ['caller'], ['caller'], []])).toEqual([2 * pts, 2 * pts, 2 * pts, 2 * pts]);
    expect(make([[], []])).toEqual([0, 0]);
  });
});

describe('the avoid rolls leave the fight’s stream alone', () => {
  it('a fight where no area lands on an eligible unit replays record for record against the same fight without the area', () => {
    const area = spell([strike({ r: 8, at: 'caster' })]);
    const single = spell([strike()]);
    const play = (s: ReturnType<typeof spell>) => {
      const f = fightIn(contentWith(s), [mate('Guerrier', 60, 'tank', 'Tank')], [boss([cast(s, { repeat: [3000, 3000] })])], 4);
      playTo(f, 60_000);
      return f;
    };
    const a = play(area);
    const b = play(single);
    const norm = (f: ReturnType<typeof play>, id: number) => JSON.stringify(f.log.map((r) => ({ ...r, spell: r.spell === id ? 1 : r.spell })));
    expect(a.log.length).toBeGreaterThan(30);
    expect(norm(a, area.id)).toBe(norm(b, single.id));
    expect(a.rng.state).toBe(b.rng.state);
  });
});

describe('healing reduction', () => {
  it('a heal on a unit under a -50 % healing aura heals half', () => {
    const heal = rankOf('Prêtre', 'Flash Heal');
    const total = (cut: number): number => {
      const priest = mate('Prêtre', 60, 'heal', 'Priest');
      const target = mate('Guerrier', 60, 'tank', 'Target');
      target.hp = 10;
      if (cut) {
        const a: Aura = { id: 1, kind: 'healingTakenPct', key: 'mortal', by: 'x', target: target.id, until: Infinity, amount: cut, school: 'physical', stacks: 1, spell: heal, effect: 0, pct: true };
        applyAura(target, a);
        refresh(target);
      }
      const f = fightIn(CONTENT, [priest, target], [boss(null)], 3);
      playTo(f, 10_000);
      const r = f.log.find((x) => x.kind === 'heal' && x.by === priest.id && x.to === target.id) as { amount: number; over?: number };
      return r.amount + (r.over ?? 0);
    };
    const full = total(0);
    expect(full).toBeGreaterThan(100);
    expect(total(-50)).toBeCloseTo(full / 2, -1);
    expect(total(-100)).toBe(0);
    expect(total(-150)).toBe(0);
  });
});

describe('a real area of the world', () => {
  it('Mandokir’s Intimidating Shout (8 yards around him) reaches the victim and the melee, not the mage and the priest', () => {
    const shout = CONTENT.spells[19134];
    const area = (shout.effects.find((e) => e.kind === 'aura' && e.target === 'enemies') as { area?: SpellArea }).area!;
    expect(area).toMatchObject({ r: 8, at: 'caster' });
    const p = party5();
    const def = Object.values(CONTENT.creatures).find((c) => c.name === 'Bloodlord Mandokir')!;
    const f = fightIn(CONTENT, p.all, [creatureUnit(CONTENT, def, 63, { id: 'boss' })]);
    const got = reach(f, f.units.get('boss')!, area, shout, null).map((u) => u.id);
    expect(new Set(got)).toEqual(new Set([p.tank.id, p.rogue.id, p.pet.id]));
  });
});

/*
 * A party unit's area follows the same rule with the sides swapped (area.ts reach, standsBack): a creature standing back (ranged mode)
 * or running away, or an enemy player at range, is out of a short area around the caster, and is hit when it is the cast's target.
 */
describe('a party unit’s area', () => {
  const foes = (n: number) => Array.from({ length: n }, (_, i) => boss(null, {}, `f${i}`));
  const ids = (us: ReturnType<typeof foes>) => us.map((u) => u.id);
  const warrior = () => inert(mate('Guerrier', 60, 'dps', 'Whirler'));

  it('a short area around the caster spares a foe standing back, and hits it once it is in melee', () => {
    const s = spell([strike({ r: 8, at: 'caster' })]);
    const fs = foes(3);
    fs[1].mode = 'ranged';
    const f = fightIn(contentWith(s), [warrior()], fs);
    expect(reach(f, f.party[0], { r: 8, at: 'caster' }, s, fs[0]).map((u) => u.id)).toEqual([fs[0].id, fs[2].id]);
    fs[1].mode = 'melee';
    expect(reach(f, f.party[0], { r: 8, at: 'caster' }, s, fs[0]).map((u) => u.id)).toEqual(ids(fs));
  });

  it('a range-0 area around the caster spares its focus when it stands back', () => {
    const s = spell([strike({ r: 8, at: 'caster' })], { range: 0 });
    const fs = foes(3);
    fs[1].mode = 'ranged';
    const f = fightIn(contentWith(s), [warrior()], fs);
    expect(reach(f, f.party[0], { r: 8, at: 'caster' }, s, fs[1]).map((u) => u.id)).toEqual([fs[0].id, fs[2].id]);
  });

  it('an aimed area (range 5) keeps its target though it stands back', () => {
    const s = spell([strike({ r: 8, at: 'caster' })], { range: 5 });
    const fs = foes(3);
    fs[1].mode = 'ranged';
    const f = fightIn(contentWith(s), [warrior()], fs);
    expect(reach(f, f.party[0], { r: 8, at: 'caster' }, s, fs[1]).map((u) => u.id)).toEqual(ids(fs));
  });

  it('the party’s self-centred areas of the world are range 0 and short', () => {
    const list: Array<[string, string]> = [['Mage', 'Arcane Explosion'], ['Guerrier', 'Thunder Clap'], ['Paladin', 'Consecration'], ['Mage', 'Frost Nova'], ['Mage', 'Blast Wave'], ['Mage', 'Cone of Cold'], ['Guerrier', 'Whirlwind']];
    for (const [cls, line] of list) {
      const sp = rankOf(cls, line);
      const shape = sp.effects.map((e) => ('area' in e ? e.area : undefined)).find((a) => a) as SpellArea;
      expect(sp.range, line).toBe(0);
      expect(['caster', 'cone'], line).toContain(shape.at);
      expect(shape.r, line).toBeLessThan(CONFIG.combat.area.rangedYd);
    }
  });

  it('the bar holds Arcane Explosion while its only foe stands back, and casts it once the foe is in melee', () => {
    const ae = rankOf('Mage', 'Arcane Explosion');
    const m = inert(mate('Mage', 60, 'dps', 'Exploder', null, ['Arcane Explosion']));
    const fs = foes(3);
    fs.forEach((u) => { u.mode = 'ranged'; });
    const f = fightIn(contentWith(), [m], fs);
    const r = { line: 'Arcane Explosion', spell: ae, cond: 'aoe' as const };
    expect(pickTarget(m, r, f)).toBeNull();
    fs.forEach((u) => { u.mode = 'melee'; });
    expect(pickTarget(m, r, f)).not.toBeNull();
  });

  it('a foe running away is spared by a short area, not by a far one', () => {
    const fs = foes(2);
    fs[1].fleeUntil = 1e9;
    const short = spell([strike({ r: 10, at: 'caster' })]);
    const far = spell([strike({ r: 40, at: 'caster' })]);
    const f = fightIn(contentWith(short, far), [warrior()], fs);
    expect(reach(f, f.party[0], { r: 10, at: 'caster' }, short, fs[0]).map((u) => u.id)).toEqual([fs[0].id]);
    expect(reach(f, f.party[0], { r: 40, at: 'caster' }, far, fs[0]).map((u) => u.id)).toEqual(ids(fs));
  });

  it('a cone reaches the melee foes only too', () => {
    const s = spell([strike({ r: 10, at: 'cone' })]);
    const fs = foes(3);
    fs[2].mode = 'ranged';
    const f = fightIn(contentWith(s), [warrior()], fs);
    expect(reach(f, f.party[0], { r: 10, at: 'cone' }, s, fs[0]).map((u) => u.id)).toEqual([fs[0].id, fs[1].id]);
  });

  it('a person’s cone plays as the clump whatever its angle', () => {
    const s = spell([strike({ r: 10, at: 'cone', angle: 90 })]);
    const fs = foes(3);
    const f = fightIn(contentWith(s), [warrior()], fs);
    expect(reach(f, f.party[0], { r: 10, at: 'cone', angle: 90 }, s, fs[0]).length).toBe(3);
  });

  it('an area on a target that stands back takes its neighbours of the same group', () => {
    const s = spell([strike({ r: 10, at: 'target' })]);
    const fs = foes(5);
    fs[1].mode = 'ranged';
    fs[3].mode = 'ranged';
    const f = fightIn(contentWith(s), [warrior()], fs);
    const sh = { r: 10, at: 'target' } as const;
    expect(reach(f, f.party[0], sh, s, fs[1]).map((u) => u.id)).toEqual([fs[1].id, fs[3].id]);
    expect(reach(f, f.party[0], sh, s, fs[0]).map((u) => u.id)).toEqual([fs[0].id, fs[2].id, fs[4].id]);
  });

  it('enemy players at range are spared by Whirlwind, the ones in melee are hit', () => {
    const ww = rankOf('Guerrier', 'Whirlwind');
    const shape = ww.effects.find((e) => e.kind === 'weapon')?.area as SpellArea;
    expect(shape).toMatchObject({ at: 'caster' });
    const w = mate('Guerrier', 60, 'dps', 'Whirler');
    const foeMate = (cls: string, role: 'tank' | 'dps' | 'heal', name: string) => mate(cls, 60, role, name, null, undefined, { side: 'foe' });
    const fs = [foeMate('Guerrier', 'tank', 'Ft'), foeMate('Mage', 'dps', 'Fm'), foeMate('Prêtre', 'heal', 'Fp'), foeMate('Voleur', 'dps', 'Fr')];
    const f = fightIn(contentWith(), [w], fs);
    expect(reach(f, w, shape, ww, fs[0]).map((u) => u.id)).toEqual([fs[0].id, fs[3].id]);
  });

  it('a Whirlwind in the fight lands on the melee foes and leaves the one standing back', () => {
    const ww = rankOf('Guerrier', 'Whirlwind');
    const w = inert(mate('Guerrier', 60, 'dps', 'Whirler'));
    const fs = foes(3);
    fs[2].mode = 'ranged';
    const f = fightIn(contentWith(), [w], fs);
    f.castNow(w, ww, fs[0]);
    const hit = new Set(f.log.filter((r) => r.spell === ww.id && ['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance', 'crush'].includes(r.kind)).map((r) => r.to));
    expect(hit.has(fs[2].id)).toBe(false);
    expect(hit.has(fs[0].id) && hit.has(fs[1].id)).toBe(true);
  });

  it('the same rule the other way: an enemy player’s Whirlwind spares the party’s casters', () => {
    const ww = rankOf('Guerrier', 'Whirlwind');
    const shape = ww.effects.find((e) => e.kind === 'weapon')?.area as SpellArea;
    const p = party5();
    const fw = mate('Guerrier', 60, 'dps', 'Foe', null, undefined, { side: 'foe' });
    const f = fightIn(contentWith(), p.all, [fw]);
    const got = reach(f, fw, shape, ww, p.tank).map((u) => u.id);
    expect(got).toEqual(expect.arrayContaining([p.tank.id, p.rogue.id, p.pet.id]));
    expect(got).not.toContain(p.mage.id);
  });
});
