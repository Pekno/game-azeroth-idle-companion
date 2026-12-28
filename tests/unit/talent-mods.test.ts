import { describe, expect, it } from 'vitest';
import type { Content, SpellDef, SpellEffectDef, TalentDef, TalentFx } from '../../src/content/types.ts';
import { applyAura, applyForm, creatureUnit, newFight, petUnit, recompute, totemUnit, unitDps, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { castTime, categoryCooldownMs, cooldownMs, cost, durationMs, isInstant, isInstantFor, ownCooldownMs } from '../../src/sim/combat/spells.ts';
import { pointsRange, spellDamage, spellPoints, weaponBlow, weaponDamageAt } from '../../src/sim/combat/damage.ts';
import { attachTalents, compileTalents, modsOf, NO_MODS, ppmChance, talentSetOf, type SpellMods } from '../../src/sim/combat/mods.ts';
import { SCRIPTS } from '../../src/sim/combat/talent-scripts/index.ts';
import { critChance, critMult, spellHit, spellTable } from '../../src/sim/combat/table.ts';
import { threatOf } from '../../src/sim/combat/threat.ts';
import { spellPreview } from '../../src/sim/combat/preview.ts';
import { FORM_BITS } from '../../src/sim/combat/spells.ts';
import { fnv1a, Rng } from '../../src/sim/rng.ts';
import { totemDrops } from '../../src/sim/totems.ts';
import { CONTENT } from './helpers/content.ts';
import { creatureNamed, dummy, hero, mate, plainCreature } from './helpers/combat.ts';
import { playBaseline } from './helpers/fight-baseline.ts';
import { spell } from './helpers/area.ts';
import { FIXTURE_IDS, withTalents } from './helpers/talents.ts';

/*
 * The modifier layer (src/sim/combat/mods.ts): each spell modifier op changes its own quantity and no other, the fight, the estimate and the
 * preview read every quantity through the same function, the passive stats fold into recompute, a charged modifier is spent by the cast it
 * changed, the procs roll on their own stream, the scripts' hooks run, a pet and a totem take their owner's talents, and a fight where nobody
 * has a talent replays record for record.
 *
 * The spells here are made up (family 99, flags 1): a modifier touches them and nothing of the real world.
 */

const FAM = 99;

/** A direct fire spell of the made-up family, 100 points, 2 s, 50 mana, an 8 s cooldown. */
const bolt = spell([{ kind: 'damage', school: 'fire', min: 100, max: 100, perLevel: 0 }], { name: 'Test Bolt', family: FAM, familyFlags: '1', castMs: 2000, cost: 50, cooldownMs: 8000, gcdMs: 1500, spellLevel: 1 });
/** The same with no cost, cast time or cooldown: a cheap spell to cast many times. */
const quick = spell([{ kind: 'damage', school: 'fire', min: 100, max: 100, perLevel: 0 }], { name: 'Test Quick', family: FAM, familyFlags: '1', castMs: 0, cost: 0, cooldownMs: 0, gcdMs: 1000, spellLevel: 1 });
/** A damage over time of the family: 20 per 3 s tick for 12 s. */
const rot = spell([{ kind: 'aura', aura: 'dot', target: 'enemy', min: 20, max: 20, perLevel: 0, periodMs: 3000, school: 'fire' }], { name: 'Test Rot', family: FAM, familyFlags: '1', castMs: 0, gcdMs: 1000, durationMs: 12000, spellLevel: 1, school: 'fire' });
/** A strike of the weapon with a flat part. */
const strike = spell([{ kind: 'weapon', pct: 100, flat: 40 }], { name: 'Test Strike', family: FAM, familyFlags: '1', dmgClass: 'melee', school: 'physical', gcdMs: 1000, spellLevel: 1, threat: 100 });
/** A spell of another family: nothing touches it. */
const other = spell([{ kind: 'damage', school: 'fire', min: 100, max: 100, perLevel: 0 }], { name: 'Test Other', family: FAM + 1, familyFlags: '1', castMs: 2000, cost: 50, cooldownMs: 8000, gcdMs: 1500, spellLevel: 1 });
/** What a proc casts: an instant blow. */
const procBolt = spell([{ kind: 'damage', school: 'fire', min: 7, max: 7, perLevel: 0 }], { name: 'Test Proc', castMs: 0, gcdMs: 0, spellLevel: 1 });
/** A self modifier with one charge: the next cast of the family costs nothing. */
const free = spell([{ kind: 'aura', aura: 'spellMod', target: 'self', min: -100, max: -100, perLevel: 0, charges: 1, mod: { op: 'cost', pct: true, fam: FAM, mask: '1' } }], { name: 'Test Clearcasting', castMs: 0, gcdMs: 0, durationMs: 15000, spellLevel: 1 });
/** A self modifier with one charge: the next cast of the family is instant. */
const swift = spell([{ kind: 'aura', aura: 'spellMod', target: 'self', min: -100, max: -100, perLevel: 0, charges: 1, mod: { op: 'castTime', pct: true, fam: FAM, mask: '1' } }], { name: 'Test Swiftness', castMs: 0, gcdMs: 0, durationMs: 15000, spellLevel: 1 });

const BASE_FX = withTalents();
const SPELLS = [bolt, quick, rot, strike, other, procBolt, free, swift];

/** A copy of the talent fixture's content with the made-up spells. */
function world(): Content {
  const c = structuredClone(BASE_FX);
  for (const s of SPELLS) c.spells[s.id] = structuredClone(s);
  return c;
}

let nextTalent = 9300;

/** A one-rank-per-value talent of the mage's first tree with these effects, put in `c`; its id. */
function talent(c: Content, fx: TalentFx[], ranks = 1): number {
  const id = nextTalent++;
  const def: TalentDef = { id, tab: 9004, tier: 0, col: 3, name: `Test talent ${id}`, icon: 'ability_rogue_ambush', ranks: Array.from({ length: ranks }, (_, i) => 90_000 + id * 10 + i), fx };
  c.talents[id] = def;
  return id;
}

type ModOp = Extract<TalentFx, { k: 'mod' }>['op'];

const mod = (op: ModOp, pct: boolean, v: number[], mask = '1', fam = FAM): TalentFx => ({ k: 'mod', op, ...(pct ? { pct: true as const } : {}), fam, mask, v });

/** A mage of level 20 on `c` with these talents (talent id to rank), its rotation just `spells`, spell power and spell crit as given. */
function mage(c: Content, ranks: Record<number, number>, o: { spells?: SpellDef[]; sp?: number; crit?: number; id?: string; mana?: number } = {}): Unit {
  const u = hero('Mage', 20, 'dps', [], o.id ?? 'hero', { content: c, talentSet: compileTalents(c, 'Mage', ranks) });
  u.base.sp = o.sp ?? 0;
  u.base.spellCrit = o.crit ?? 0;
  if (o.mana !== undefined) u.base.manaMax = o.mana;
  u.rotation = (o.spells ?? []).map((s) => ({ line: s.name, spell: s, cond: 'always' }));
  u.dirty = true;
  recompute(u);
  u.hp = u.stats.hpMax;
  if (o.mana !== undefined) u.mana = o.mana;
  return u;
}

const plainFoe = (): Unit => dummy(20, { hp: 1e9 });
const fight = (c: Content, party: Unit[], foes: Unit[], seed = 1): Fight => newFight({ content: c, rng: new Rng(seed), party, foes, log: true, logMax: 1_000_000 });
/** The proc spell's casts that reached a roll (a hit, a crit or a resist): what the procs fired. */
const procsOf = (f: Fight): number => f.log.filter((r) => r.by === 'hero' && r.spell === procBolt.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'resist')).length;
const landed = (f: Fight, by: string, spellId: number) => f.log.filter((r) => r.by === by && r.spell === spellId && (r.kind === 'hit' || r.kind === 'crit'));

describe('compileTalents', () => {
  it('turns the ranks held into data, by rank, in the talent id order', () => {
    const c = world();
    const set = compileTalents(c, 'Guerrier', { [FIXTURE_IDS.heroicStrike]: 2, [FIXTURE_IDS.deflection]: 1, [FIXTURE_IDS.impale]: 0 });
    expect(set.mods.map((m) => [m.field, m.v])).toEqual([['costFlat', -2]]);
    expect(set.passives.map((p) => [p.aura, p.n])).toEqual([['parry', 1]]);
  });

  it('throws on what it cannot play: an unknown talent, another class, too high a rank, an op with no such form, an unknown script', () => {
    const c = world();
    expect(() => compileTalents(c, 'Guerrier', { 1: 1 })).toThrow(/Unknown talent/);
    expect(() => compileTalents(c, 'Mage', { [FIXTURE_IDS.heroicStrike]: 1 })).toThrow(/not a Mage talent/);
    expect(() => compileTalents(c, 'Guerrier', { [FIXTURE_IDS.heroicStrike]: 4 })).toThrow(/3 ranks/);
    const a = talent(c, [mod('threat', false, [5])]);
    expect(() => compileTalents(c, 'Mage', { [a]: 1 })).toThrow(/no flat form/);
    const b = talent(c, [{ k: 'script', id: 'nobody.knows', v: [1] }]);
    expect(() => compileTalents(c, 'Mage', { [b]: 1 })).toThrow(/unknown talent script "nobody.knows"/);
  });

  it('is cached by content, class and ranks', () => {
    const c = world();
    const a = talentSetOf(c, 'Guerrier', { [FIXTURE_IDS.heroicStrike]: 1 });
    expect(talentSetOf(c, 'Guerrier', { [FIXTURE_IDS.heroicStrike]: 1, [FIXTURE_IDS.deflection]: 0 })).toBe(a);
    expect(talentSetOf(c, 'Guerrier', { [FIXTURE_IDS.heroicStrike]: 2 })).not.toBe(a);
  });

  it('keeps a weapon-scoped effect only with the weapon worn', () => {
    const c = world();
    const id = talent(c, [{ k: 'stat', aura: 'ap', v: [50], weapon: ['axe'] }]);
    const set = compileTalents(c, 'Mage', { [id]: 1 });
    const a = hero('Mage', 20, 'dps', [], 'hero', { content: c });
    attachTalents(a, set, ['sword']);
    expect(a.passives).toBeUndefined();
    const b = hero('Mage', 20, 'dps', [], 'hero', { content: c });
    attachTalents(b, set, ['sword', 'axe']);
    expect(b.passives).toHaveLength(1);
  });
});

describe('each spell modifier op changes its own quantity', () => {
  // [op, percent, the field it fills, the sign it is stored with]
  const OPS: Array<[ModOp, boolean, keyof SpellMods, 1 | -1]> = [
    ['damage', true, 'dmgPct', 1], ['damage', false, 'ptsFlat', 1], ['duration', false, 'durMs', 1], ['duration', true, 'durPct', 1], ['threat', true, 'threatPct', 1],
    ['auraValue', true, 'auraValPct', 1], ['auraValue', false, 'auraValFlat', 1], ['allEffects', true, 'ptsPct', 1], ['allEffects', false, 'ptsFlat', 1],
    ['critChance', false, 'crit', 1], ['castTime', false, 'castMs', 1], ['castTime', true, 'castPct', 1], ['cooldown', false, 'cdMs', 1], ['cooldown', true, 'cdPct', 1],
    ['cost', false, 'costFlat', 1], ['cost', true, 'costPct', 1], ['critDamage', true, 'critDmgPct', 1], ['hit', false, 'hit', 1], ['procChance', false, 'procChance', 1],
    ['dot', true, 'dotPct', 1], ['coef', true, 'coef', 1], ['coef', false, 'coef', 1],
    ['pushbackResist', false, 'pushbackResist', 1], ['pushbackResist', true, 'pushbackResist', 1],
  ];

  for (const [op, pct, field, sign] of OPS) {
    it(`${op} ${pct ? 'percent' : 'flat'}: ${field}, by rank, on the family alone`, () => {
      const c = world();
      const id = talent(c, [mod(op, pct, [10, 25])], 2);
      for (const rank of [1, 2]) {
        const u = mage(c, { [id]: rank });
        const m = modsOf(u, bolt);
        expect(m[field]).toBe(sign * [10, 25][rank - 1]);
        for (const k of Object.keys(m) as Array<keyof SpellMods>) if (k !== field) expect(m[k], k).toBe(0);
        expect(modsOf(u, other)).toBe(NO_MODS);
      }
    });
  }

  it('a modifier is added to another of the same op, and the flat and percent of an op are two fields', () => {
    const c = world();
    const a = talent(c, [mod('cost', true, [-10])]);
    const b = talent(c, [mod('cost', true, [-5]), mod('cost', false, [-3])]);
    const m = modsOf(mage(c, { [a]: 1, [b]: 1 }), bolt);
    expect([m.costPct, m.costFlat]).toEqual([-15, -3]);
  });

  it('cost: percent then flat, never below 0', () => {
    const c = world();
    const id = talent(c, [mod('cost', true, [-10, -20]), mod('cost', false, [-5, -7])], 2);
    const [base, r1, r2] = [mage(c, {}), mage(c, { [id]: 1 }), mage(c, { [id]: 2 })];
    expect(cost(base, bolt)).toBe(50);
    expect(cost(r1, bolt)).toBe(50 - 5 - 5);
    expect(cost(r2, bolt)).toBe(50 - 10 - 7);
    expect(cost(r2, other)).toBe(50);
    const all = talent(c, [mod('cost', true, [-100])]);
    expect(cost(mage(c, { [all]: 1 }), bolt)).toBe(0);
  });

  it('cast time: flat ms, percent, Presence of Mind makes it instant, a cast of 10 s or more is left a percent of −100 alone; haste comes after', () => {
    const c = world();
    const flat = talent(c, [mod('castTime', false, [-100, -300])], 2);
    const inst = talent(c, [mod('castTime', true, [-100])]);
    const half = talent(c, [mod('castTime', true, [-50])]);
    expect(castTime(mage(c, {}), bolt)).toBe(2000);
    expect(castTime(mage(c, { [flat]: 2 }), bolt)).toBe(1700);
    expect(castTime(mage(c, { [half]: 1 }), bolt)).toBe(1000);
    const pom = mage(c, { [inst]: 1 });
    expect(castTime(pom, bolt)).toBe(0);
    expect(isInstantFor(pom, bolt)).toBe(true);
    expect(isInstantFor(pom, other)).toBe(isInstant(other));
    expect(isInstantFor(null, bolt)).toBe(false);
    const long = { ...bolt, id: bolt.id + 5000, castMs: 12000 };
    c.spells[long.id] = long;
    expect(castTime(pom, long)).toBe(12000);
    const quickened = mage(c, { [flat]: 2 });
    quickened.base.castSpeed = 0.25;
    recompute(quickened);
    expect(castTime(quickened, bolt)).toBe(1700 / 1.25);
  });

  it('cooldown: the own and the category one, percent and flat', () => {
    const c = world();
    const id = talent(c, [mod('cooldown', false, [-1000, -3000]), mod('cooldown', true, [-10, -20])], 2);
    const cat = { ...bolt, id: bolt.id + 6000, category: 77, categoryMs: 20000 };
    c.spells[cat.id] = cat;
    expect(cooldownMs(mage(c, {}), bolt)).toBe(8000);
    expect(ownCooldownMs(mage(c, { [id]: 1 }), bolt)).toBe(8000 - 800 - 1000);
    expect(ownCooldownMs(mage(c, { [id]: 2 }), bolt)).toBe(8000 - 1600 - 3000);
    expect(categoryCooldownMs(mage(c, { [id]: 2 }), cat)).toBe(20000 - 4000 - 3000);
    expect(cooldownMs(mage(c, { [id]: 2 }), cat)).toBe(13000);
    expect(cooldownMs(mage(c, { [id]: 2 }), other)).toBe(8000);
    expect(categoryCooldownMs(mage(c, { [id]: 2 }), other)).toBe(0);
  });

  it('duration: flat then percent on the aura, and more ticks at the same value', () => {
    const c = world();
    const id = talent(c, [mod('duration', false, [3000]), mod('duration', true, [25])]);
    const u = mage(c, { [id]: 1 });
    expect(durationMs(u, rot)).toBe(12000 + 3000 + 3000);
    expect(durationMs(u, other)).toBe(0);
    const f = fight(c, [u], [plainFoe()], 4);
    // (A spell may be resisted: cast again until it lands.)
    for (let k = 0; k < 30 && !f.foes[0].auras.some((x) => x.kind === 'dot'); k++) f.castNow(u, rot, f.foes[0]);
    const a = f.foes[0].auras.find((x) => x.kind === 'dot');
    expect(a?.until).toBe(18000);
    f.advance(18000);
    expect(f.log.filter((r) => r.kind === 'periodic' && r.spell === rot.id)).toHaveLength(6);
    expect(f.log.find((r) => r.kind === 'periodic')?.amount).toBe(20);
  });

  it('points: the flat and the percent of every effect', () => {
    const c = world();
    const id = talent(c, [mod('allEffects', true, [10]), mod('allEffects', false, [5])]);
    const u = mage(c, { [id]: 1 });
    const e = bolt.effects[0] as Extract<SpellEffectDef, { kind: 'damage' }>;
    expect(pointsRange(e, bolt, 20, 0, modsOf(u, bolt))).toEqual([115, 115]);
    expect(spellPoints(e, bolt, 20, new Rng(1), 0, modsOf(u, bolt))).toBe(115);
    expect(spellPoints(e, bolt, 20, new Rng(1), 0)).toBe(100);
    expect(pointsRange(e, other, 20, 0, modsOf(u, other))).toEqual([100, 100]);
  });

  it('damage: percent on a direct blow and a tick, dot percent on the tick alone, coef adds to the spell power share, a weapon blow takes the percent and the flat part', () => {
    const c = world();
    const dmg = talent(c, [mod('damage', true, [10])]);
    const dot = talent(c, [mod('dot', true, [50])]);
    const co = talent(c, [mod('coef', true, [20])]);
    const all = talent(c, [mod('allEffects', false, [10])]);
    const base = mage(c, {}, { sp: 100 });
    const d = bolt.effects[0] as SpellEffectDef;
    const t = rot.effects[0] as SpellEffectDef;
    const foe = plainFoe();
    const b0 = spellDamage(base, foe, bolt, d, 100, 'fire', false);
    expect(spellDamage(mage(c, { [dmg]: 1 }, { sp: 100 }), foe, bolt, d, 100, 'fire', false)).toBeCloseTo(b0 * 1.1, 9);
    expect(spellDamage(mage(c, { [dmg]: 1 }, { sp: 100 }), foe, other, other.effects[0], 100, 'fire', false)).toBe(spellDamage(base, foe, other, other.effects[0], 100, 'fire', false));
    const t0 = spellDamage(base, foe, rot, t, 20, 'fire', true);
    expect(spellDamage(mage(c, { [dot]: 1 }, { sp: 100 }), foe, rot, t, 20, 'fire', true)).toBeCloseTo(t0 * 1.5, 9);
    expect(spellDamage(mage(c, { [dot]: 1 }, { sp: 100 }), foe, bolt, d, 100, 'fire', false)).toBe(b0);
    expect(spellDamage(mage(c, { [dmg]: 1, [dot]: 1 }, { sp: 100 }), foe, rot, t, 20, 'fire', true)).toBeCloseTo(t0 * 1.1 * 1.5, 9);
    // 100 spell power at a 2 s cast: 2000 / 3500 of it, and +0.2 of it more.
    const withCoef = spellDamage(mage(c, { [co]: 1 }, { sp: 100 }), foe, bolt, d, 100, 'fire', false);
    expect(withCoef - b0).toBeCloseTo(100 * 0.2, 9);
    // The weapon strike: the flat 40 is a point of the effect.
    const u0 = mage(c, {});
    const u1 = mage(c, { [dmg]: 1, [all]: 1 });
    const w = { min: 10, max: 10, speedMs: 2000 };
    const e = strike.effects[0] as Extract<SpellEffectDef, { kind: 'weapon' }>;
    const [x0, x1] = [weaponBlow(u0, strike, e, w, 10), weaponBlow(u1, strike, e, w, 10)];
    const d10 = weaponDamageAt(u0, w, 10);
    expect(x0).toBeCloseTo(d10 + 40, 6);
    expect(x1).toBeCloseTo((d10 + 50) * 1.1, 6);
  });

  it('crit: points of chance, the bonus part of the multiplier, hit points on the spell hit and on the strike table, threat percent', () => {
    const c = world();
    const id = talent(c, [mod('critChance', false, [7]), mod('critDamage', true, [100]), mod('hit', false, [2]), mod('threat', true, [50])]);
    const u = mage(c, { [id]: 1 }, { crit: 10 });
    const base = mage(c, {}, { crit: 10 });
    const foe = plainFoe();
    expect(critChance(u, bolt)).toBe(17);
    expect(critChance(u, other)).toBe(10);
    expect(critMult(base, bolt, 'spell')).toBe(1.5);
    expect(critMult(u, bolt, 'spell')).toBe(2);
    expect(critMult(u, bolt, 'melee')).toBe(3);
    expect(critMult(u, other, 'spell')).toBe(1.5);
    expect(spellHit(u, foe, bolt) - spellHit(base, foe, bolt)).toBeCloseTo(0.02, 9);
    expect(spellHit(u, foe, other)).toBe(spellHit(base, foe, other));
    expect(spellHit(u, foe)).toBe(spellHit(base, foe));
    const t0 = spellTable(base, foe, strike);
    const t1 = spellTable(u, foe, strike);
    expect(t1.p.crit - t0.p.crit).toBeCloseTo(0.07, 9);
    expect(t0.p.miss - t1.p.miss).toBeCloseTo(0.02, 9);
    expect(threatOf(u, strike, 1000)).toBeCloseTo((1000 * u.stats.threatMult + 100) * 1.5, 9);
    expect(threatOf(u, other, 1000)).toBe(1000 + 0);
  });

  it('the aura value: a spell of the family that puts an attack power buff on the caster gains the percent and the flat points', () => {
    const c = world();
    const buff = spell([{ kind: 'aura', aura: 'ap', target: 'self', min: 100, max: 100, perLevel: 0 }], { name: 'Test Might', family: FAM, familyFlags: '1', castMs: 0, gcdMs: 0, durationMs: 60000, spellLevel: 1 });
    c.spells[buff.id] = buff;
    const id = talent(c, [mod('auraValue', true, [20]), mod('auraValue', false, [5])]);
    const u = mage(c, { [id]: 1 });
    const f = fight(c, [u], [plainFoe()]);
    f.castNow(u, buff, u);
    expect(u.auras.find((a) => a.kind === 'ap')?.amount).toBe(100 * 1.2 + 5);
  });
});

describe('the fight, the estimate and the preview read the same numbers', () => {
  it('cost, cast time and cooldown of a cast are the ones the tooltip shows', () => {
    const c = world();
    const id = talent(c, [mod('cost', true, [-20]), mod('castTime', false, [-500]), mod('cooldown', true, [-25])]);
    const u = mage(c, { [id]: 1 }, { mana: 1000 });
    const f = fight(c, [u], [plainFoe()]);
    const pv = spellPreview(u, bolt);
    expect(pv.cost).toBe(40);
    expect(pv.castMs).toBe(1500);
    expect(pv.cooldownMs).toBe(6000);
    f.castNow(u, bolt, f.foes[0]);
    expect(u.mana).toBe(1000 - 40);
    expect(u.casting?.until).toBe(f.now + 1500);
    expect(u.cds.get(bolt.id)).toBe(f.now + 6000);
  });

  it('damage: every blow of the fight lies in the tooltip’s range, and the estimate scales by the same factor', () => {
    const c = world();
    const id = talent(c, [mod('damage', true, [10]), mod('allEffects', false, [10])]);
    const mk = (ranks: Record<number, number>) => mage(c, ranks, { spells: [quick], sp: 0, crit: 0 });
    const [base, talented] = [mk({}), mk({ [id]: 1 })];
    const pv = spellPreview(talented, quick);
    expect(pv.effects[0].min).toBe(121);
    expect(pv.effects[0].max).toBe(121);
    const f = fight(c, [talented], [plainFoe()], 5);
    f.run(60_000);
    const hits = landed(f, 'hero', quick.id);
    expect(hits.length).toBeGreaterThan(30);
    for (const h of hits) expect(h.amount).toBe(121);
    const foe = plainFoe();
    const ratio = unitDps(talented, foe) / unitDps(base, foe);
    expect(ratio).toBeCloseTo(121 / 100, 6);
  });

  it('the crit chance of the tooltip is the fight’s: the share of crits matches it', () => {
    const c = world();
    const id = talent(c, [mod('critChance', false, [15])]);
    const u = mage(c, { [id]: 1 }, { spells: [quick], crit: 20 });
    expect(spellPreview(u, quick).crit).toBe(35);
    let hits = 0;
    let crits = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const v = mage(c, { [id]: 1 }, { spells: [quick], crit: 20 });
      const f = fight(c, [v], [plainFoe()], seed);
      f.run(300_000);
      const h = landed(f, 'hero', quick.id);
      hits += h.length;
      crits += h.filter((r) => r.kind === 'crit').length;
    }
    expect(hits).toBeGreaterThan(900);
    expect(crits / hits).toBeGreaterThan(0.3);
    expect(crits / hits).toBeLessThan(0.4);
  });

  it('the weapon strike: the preview’s range and the fight’s blows agree, flat part and percent included', () => {
    const c = world();
    const id = talent(c, [mod('damage', true, [20]), mod('allEffects', false, [10])]);
    const u = mage(c, { [id]: 1 }, { spells: [strike] });
    const w = u.stats.mainHand!;
    const pv = spellPreview(u, strike);
    const e = strike.effects[0] as Extract<SpellEffectDef, { kind: 'weapon' }>;
    expect(pv.effects[0].min).toBe(Math.round(weaponBlow(u, strike, e, w, w.min)));
    expect(pv.effects[0].max).toBe(Math.round(weaponBlow(u, strike, e, w, w.max)));
    expect(pv.effects[0].min).toBeGreaterThan(Math.round(weaponBlow(mage(c, {}), strike, e, w, w.min)));
  });
});

describe('the passive stats', () => {
  it('a flat one adds to the stat, a percent one multiplies the buffs under it, a form-bound one follows the form', () => {
    const c = world();
    const flat = talent(c, [{ k: 'stat', aura: 'parry', v: [2] }]);
    const pct = talent(c, [{ k: 'stat', aura: 'armorPct', v: [10] }]);
    const stance = talent(c, [{ k: 'stat', aura: 'dodge', v: [3], forms: FORM_BITS.defensive }]);
    const hp = talent(c, [{ k: 'stat', aura: 'hpPct', v: [10] }]);
    const base = mage(c, {});
    const u = mage(c, { [flat]: 1, [pct]: 1, [stance]: 1, [hp]: 1 });
    expect(u.stats.parry).toBe(base.stats.parry + 2);
    expect(u.stats.armor).toBeCloseTo(base.stats.armor * 1.1, 9);
    expect(u.stats.dodge).toBe(base.stats.dodge);
    // The life is the passive's too, and the unit starts full.
    expect(u.stats.hpMax).toBeCloseTo(base.stats.hpMax * 1.1, 9);
    expect(u.hp).toBe(u.stats.hpMax);
    // A flat buff of the fight (and the posture's own armor spell) is under the percent: the same buffs, a tenth more.
    const f = fight(c, [u], [plainFoe()]);
    const f0 = fight(c, [base], [plainFoe()]);
    const armorBuff = spell([{ kind: 'aura', aura: 'armor', target: 'self', min: 100, max: 100, perLevel: 0 }], { name: 'Test Armor', castMs: 0, gcdMs: 0, durationMs: 60000, spellLevel: 1 });
    c.spells[armorBuff.id] = armorBuff;
    f.castNow(u, armorBuff, u);
    f0.castNow(base, armorBuff, base);
    expect(base.stats.armor).toBeGreaterThan(100);
    expect(u.stats.armor).toBeCloseTo(base.stats.armor * 1.1, 9);
    // The form-bound one is on in the stance and off outside it.
    applyForm(u, 'defensive');
    expect(u.stats.dodge).toBeGreaterThan(base.stats.dodge + 2.9);
    applyForm(u, 'berserker');
    expect(u.stats.dodge).toBeLessThan(base.stats.dodge + 0.1);
  });

  it('pushback resist: the passives and a fight’s aura sum on the unit’s stats, 0 without one', () => {
    const c = world();
    const a = talent(c, [{ k: 'stat', aura: 'pushbackResist', v: [35] }]);
    const b = talent(c, [{ k: 'stat', aura: 'pushbackResist', v: [20] }]);
    expect(mage(c, {}).stats.pushbackResist).toBe(0);
    const u = mage(c, { [a]: 1, [b]: 1 });
    expect(u.stats.pushbackResist).toBe(55);
    const focus = spell([{ kind: 'aura', aura: 'pushbackResist', target: 'self', min: 30, max: 30, perLevel: 0 }], { name: 'Test Focus', castMs: 0, gcdMs: 0, durationMs: 60000, spellLevel: 1 });
    c.spells[focus.id] = focus;
    fight(c, [u], [plainFoe()]).castNow(u, focus, u);
    expect(u.stats.pushbackResist).toBe(85);
  });

  it('a pet-only effect is not the owner’s', () => {
    const c = world();
    const id = talent(c, [{ k: 'stat', aura: 'ap', v: [30], to: 'pet' }]);
    const owner = mage(c, { [id]: 1 });
    expect(owner.stats.ap).toBe(mage(c, {}).stats.ap);
  });
});

describe('the charged modifier auras', () => {
  it('Clearcasting: the next cast of the family is free, and the charge goes with it', () => {
    const c = world();
    const u = mage(c, {}, { mana: 1000 });
    const f = fight(c, [u], [plainFoe()]);
    f.castNow(u, free, u);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(true);
    expect(cost(u, bolt)).toBe(0);
    expect(cost(u, other)).toBe(50);
    f.castNow(u, bolt, f.foes[0]);
    expect(u.mana).toBe(1000);
    // The charge is spent when the cast resolves.
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(true);
    f.advance(f.now + 2100);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    expect(cost(u, bolt)).toBe(50);
  });

  it('Presence of Mind: the next cast is instant, and only that one', () => {
    const c = world();
    const u = mage(c, {}, { mana: 1000 });
    const f = fight(c, [u], [plainFoe()]);
    f.castNow(u, swift, u);
    expect(isInstantFor(u, bolt)).toBe(true);
    f.castNow(u, bolt, f.foes[0]);
    expect(u.casting).toBeNull();
    expect(f.log.some((r) => r.kind === 'cast' && r.spell === bolt.id)).toBe(true);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    expect(isInstantFor(u, bolt)).toBe(false);
    expect(castTime(u, bolt)).toBe(2000);
  });

  it('a unit with no talents reads the aura it is given (it has no mods until then)', () => {
    const c = world();
    const u = hero('Mage', 20, 'dps', [], 'hero', { content: c });
    expect(u.mods).toBeUndefined();
    expect(modsOf(u, bolt)).toBe(NO_MODS);
    const f = fight(c, [u], [plainFoe()]);
    f.castNow(u, free, u);
    expect(u.mods?.live).toBe(true);
    expect(cost(u, bolt)).toBe(0);
  });

  it('applying the aura again refreshes its charge', () => {
    const c = world();
    const u = mage(c, {});
    const f = fight(c, [u], [plainFoe()]);
    f.castNow(u, free, u);
    f.castNow(u, free, u);
    expect(u.auras.filter((a) => a.kind === 'spellMod')).toHaveLength(1);
    expect(u.auras.find((a) => a.kind === 'spellMod')?.charges).toBe(1);
    expect(applyAura).toBeTypeOf('function');
  });
});

describe('the procs', () => {
  const procOn = (on: Extract<TalentFx, { k: 'proc' }>['on'], extra: Partial<Extract<TalentFx, { k: 'proc' }>> = {}): TalentFx => ({ k: 'proc', on, chance: [25], spell: [procBolt.id], ...extra });

  it('fires at about its chance over many seeded fights, on a roll that is its own', () => {
    const c = world();
    const id = talent(c, [procOn('spellHit')]);
    let spells = 0;
    let procs = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const u = mage(c, { [id]: 1 }, { spells: [quick] });
      const f = fight(c, [u], [plainFoe()], seed);
      f.run(300_000);
      spells += landed(f, 'hero', quick.id).length;
      procs += procsOf(f);
    }
    expect(spells).toBeGreaterThan(1000);
    expect(procs / spells).toBeGreaterThan(0.21);
    expect(procs / spells).toBeLessThan(0.29);
  });

  it('listens to its family mask: a spell that does not match it never procs', () => {
    const c = world();
    const mine = talent(c, [procOn('spellHit', { chance: [100], fam: FAM, mask: '1' })]);
    const miss = talent(c, [procOn('spellHit', { chance: [100], fam: FAM, mask: '2' })]);
    const wrong = talent(c, [procOn('spellHit', { chance: [100], fam: FAM + 1, mask: '1' })]);
    const none = talent(c, [procOn('spellHit', { chance: [100] })]);
    const count = (id: number): number => {
      const u = mage(c, { [id]: 1 }, { spells: [quick] });
      const f = fight(c, [u], [plainFoe()], 3);
      f.run(30_000);
      return procsOf(f);
    };
    expect(count(mine)).toBeGreaterThan(15);
    expect(count(miss)).toBe(0);
    expect(count(wrong)).toBe(0);
    expect(count(none)).toBeGreaterThan(15);
  });

  it('respects its internal cooldown', () => {
    const c = world();
    const id = talent(c, [procOn('spellHit', { chance: [100], cdMs: 10_000 })]);
    const u = mage(c, { [id]: 1 }, { spells: [quick] });
    const f = fight(c, [u], [plainFoe()], 2);
    f.run(60_000);
    const n = procsOf(f);
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(7);
  });

  it('a crit is a hit too: the crit form listens to crits alone, the hit form to both', () => {
    const c = world();
    const hit = talent(c, [procOn('spellHit', { chance: [100] })]);
    const crit = talent(c, [procOn('spellCrit', { chance: [100] })]);
    const play = (id: number) => {
      const u = mage(c, { [id]: 1 }, { spells: [quick], crit: 50 });
      const f = fight(c, [u], [plainFoe()], 4);
      f.run(60_000);
      return { hits: landed(f, 'hero', quick.id), procs: procsOf(f) };
    };
    const a = play(hit);
    const b = play(crit);
    expect(a.procs).toBe(a.hits.length);
    expect(b.procs).toBe(b.hits.filter((r) => r.kind === 'crit').length);
    expect(b.procs).toBeGreaterThan(5);
    expect(b.procs).toBeLessThan(a.procs);
  });

  it('a proc given in procs per minute is a share of the weapon speed', () => {
    expect(ppmChance(6, 2000)).toBe(20);
    expect(ppmChance(1, 3600)).toBeCloseTo(6, 9);
    const c = world();
    const id = talent(c, [{ k: 'proc', on: 'meleeHit', ppm: [12], spell: [procBolt.id] }]);
    let swings = 0;
    let procs = 0;
    let speed = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const u = mage(c, { [id]: 1 });
      u.autoMelee = true;
      speed = u.stats.mainHand!.speedMs;
      const f = fight(c, [u], [plainFoe()], seed);
      f.run(300_000);
      swings += f.log.filter((r) => r.by === 'hero' && r.spell === 0 && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'glance')).length;
      procs += procsOf(f);
    }
    expect(swings).toBeGreaterThan(300);
    expect(procs / swings).toBeGreaterThan((12 * speed) / 60_000 - 0.05);
    expect(procs / swings).toBeLessThan((12 * speed) / 60_000 + 0.05);
  });

  it('the defender’s procs: a dodge, a parry and a blow taken fire for the one who avoided or took it', () => {
    const c = world();
    const id = talent(c, [procOn('hitTaken', { chance: [100] })]);
    const u = mage(c, { [id]: 1 }, { spells: [] });
    const foe = creatureUnit(CONTENT, plainCreature(20), 20, { id: 'foe' });
    const f = fight(c, [u], [foe], 7);
    f.run(20_000);
    const taken = f.log.filter((r) => r.to === 'hero' && r.spell === 0 && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'glance' || r.kind === 'crush'));
    expect(taken.length).toBeGreaterThan(3);
    expect(procsOf(f)).toBeGreaterThanOrEqual(taken.length - 1);
  });

  it('a kill fires its listeners, and what a proc casts does not proc again', () => {
    const c = world();
    const kill = talent(c, [procOn('kill', { chance: [100] }), procOn('spellHit', { chance: [100] })]);
    const u = mage(c, { [kill]: 1 }, { spells: [quick] });
    const foe = creatureUnit(CONTENT, plainCreature(20), 20, { id: 'foe' });
    foe.hp = foe.base.hpMax = foe.stats.hpMax = 400;
    const f = fight(c, [u], [foe], 3);
    f.run(60_000);
    expect(f.over).toBe('win');
    const spells = landed(f, 'hero', quick.id).length;
    // One proc a spell (the procs' own damage is not a spell hit), and the kill's own.
    expect(procsOf(f)).toBeLessThanOrEqual(spells + 1);
    expect(procsOf(f)).toBeGreaterThanOrEqual(spells - 1);
  });

  it('a fight where nobody has a proc draws what it drew before: its stream and its log are those of the same fight with no talents', () => {
    const c = world();
    // A proc on an event that never comes (nothing dies, nothing is dodged by a mage's dummy): attached, never rolled.
    const id = talent(c, [procOn('kill', { chance: [50] })]);
    const [a, b] = [mage(c, {}, { spells: [quick, bolt], sp: 30 }), mage(c, { [id]: 1 }, { spells: [quick, bolt], sp: 30 })];
    const f1 = fight(c, [a], [plainFoe()], 11);
    const f2 = fight(c, [b], [plainFoe()], 11);
    f1.run(60_000);
    f2.run(60_000);
    expect(JSON.stringify(f2.log)).toBe(JSON.stringify(f1.log));
    expect(f2.rng.state).toBe(f1.rng.state);
    expect(f2.procRng.state).toBe(new Rng(11).branch(0x7072_6f63).state);
    expect(f1.procRng.state).toBe(new Rng(11).branch(0x7072_6f63).state);
  });
});

describe('the scripts', () => {
  it('the registry holds the example, and an unknown id is an error at compile time', () => {
    expect(Object.keys(SCRIPTS)).toContain('fixture');
    const c = world();
    const id = talent(c, [{ k: 'script', id: 'warrior.nope', v: [1] }]);
    expect(() => compileTalents(c, 'Mage', { [id]: 1 })).toThrow(/unknown talent script/);
  });

  it('the example runs every hook once: stats, mods, onDamage, onEvent, onCast', () => {
    const c = withTalents();
    const set = compileTalents(c, 'Guerrier', { [FIXTURE_IDS.unbridledWrath]: 2 });
    expect(set.scripts).toHaveLength(1);
    const plain = hero('Guerrier', 20, 'dps', [], 'hero', { content: c });
    const u = hero('Guerrier', 20, 'dps', [], 'hero', { content: c, talentSet: set });
    // stats: +16 attack power (rank 2).
    expect(u.stats.ap).toBeCloseTo(plain.stats.ap + 16, 9);
    // mods: while hurt, +2 crit points on every spell.
    const some = Object.values(c.spells)[0];
    expect(modsOf(u, some).crit).toBe(0);
    u.hp = u.stats.hpMax - 1;
    expect(modsOf(u, some).crit).toBe(2);
    expect(critChance(u, some)).toBe(critChance(plain, some) + 2);
    u.hp = u.stats.hpMax;
    // onDamage: +16 % on a foe under half its life; onCast: noted; onEvent: a crit gives 2 rage.
    const foe = creatureUnit(CONTENT, plainCreature(20), 20, { id: 'foe' });
    const f = newFight({ content: c, rng: new Rng(1), party: [u], foes: [foe], log: true, logMax: 100_000 });
    const d = SCRIPTS.fixture.onDamage!(u, foe, undefined, 16, 2);
    expect(d).toBe(1);
    foe.hp = foe.stats.hpMax / 3;
    expect(SCRIPTS.fixture.onDamage!(u, foe, undefined, 16, 2)).toBeCloseTo(1.16, 9);
    u.pow = 0;
    f.fire(u, foe, 'meleeHit', undefined, true);
    expect(u.pow).toBe(2);
    f.fire(u, foe, 'meleeHit', undefined, false);
    expect(u.pow).toBe(2);
    f.castNow(u, c.spells[133], foe);
    f.advance(5000);
    expect(u.lastFinisher).toBe('fixture:133');
  });

  it('a script is added to the registry by a class file: its damage multiplier reaches the white blows and the spells of the fight', () => {
    SCRIPTS['test.double'] = { onDamage: () => 2 };
    try {
      const c = world();
      const id = talent(c, [{ k: 'script', id: 'test.double', v: [1] }]);
      const white = (ranks: Record<number, number>) => {
        const u = mage(c, ranks, { spells: [quick] });
        u.autoMelee = true;
        const f = fight(c, [u], [dummy(20, { hp: 1e9 })], 9);
        f.run(20_000);
        return f.log.filter((r) => r.by === 'hero' && r.kind === 'hit' && r.amount !== undefined);
      };
      const [plain, doubled] = [white({}), white({ [id]: 1 })];
      expect(plain.length).toBeGreaterThan(8);
      expect(doubled.length).toBe(plain.length);
      plain.forEach((r, i) => expect(Math.abs((doubled[i].amount as number) - 2 * (r.amount as number))).toBeLessThanOrEqual(2));
      expect(plain.some((r) => r.spell === 0)).toBe(true);
      expect(plain.some((r) => r.spell === quick.id)).toBe(true);
    } finally {
      delete SCRIPTS['test.double'];
    }
  });
});

describe('the onLand hook and fight.layAura', () => {
  /** A spell of two damage effects (one hit roll for both) and one with an aura on the enemy beside its damage. */
  const twice = spell([{ kind: 'damage', school: 'fire', min: 5, max: 5, perLevel: 0 }, { kind: 'damage', school: 'fire', min: 5, max: 5, perLevel: 0 }], { name: 'Test Twice', castMs: 0, gcdMs: 0, spellLevel: 1 });
  /** What the script lays: a stamina cut with no value of its own. */
  const cut = spell([{ kind: 'aura', aura: 'stat', target: 'enemy', min: 0, max: 0, perLevel: 0, misc: 2 }], { name: 'Test Cut', durationMs: 20000, school: 'nature' });

  function run(seed: number): { calls: Array<[number, string]>; f: Fight; u: Unit; foe: Unit } {
    const calls: Array<[number, string]> = [];
    SCRIPTS['test.land'] = {
      onLand(fight, u, sp, to) {
        calls.push([sp.id, to.id]);
        fight.layAura(u, cut, to, -7);
      },
    };
    const c = world();
    const id = talent(c, [{ k: 'script', id: 'test.land', v: [1] }]);
    const u = mage(c, { [id]: 1 }, { spells: [], mana: 100_000 });
    const foe = plainFoe();
    const f = fight(c, [u], [foe], seed);
    return { calls, f, u, foe };
  }

  it('is called once for each foe a spell landed on, never for a resist, and a script lays its aura with its own points', () => {
    try {
      const { calls, f, u, foe } = run(4);
      let resisted = 0;
      for (let i = 0; i < 40; i++) {
        const before = f.log.length;
        u.cds.clear();
        f.castNow(u, i % 2 ? quick : twice, foe);
        resisted += f.log.slice(before).filter((r) => r.by === 'hero' && r.kind === 'resist').length;
      }
      expect(resisted, 'the seed resists some spells and lands others').toBeGreaterThan(0);
      expect(calls.length + resisted).toBe(40);
      // (Two damage effects, one landing: one call.)
      expect(calls.filter(([id]) => id === twice.id).length + calls.filter(([id]) => id === quick.id).length).toBe(calls.length);
      const aura = foe.auras.find((a) => a.id === cut.id);
      expect(aura?.amount).toBe(-7);
    } finally {
      delete SCRIPTS['test.land'];
    }
  });

  it('draws nothing from any stream, and is not called for a proc’s spell or by layAura itself', () => {
    try {
      const { calls, f, u, foe } = run(4);
      const before = [f.rng.state, f.procRng.state];
      f.layAura(u, cut, foe, -9);
      expect([f.rng.state, f.procRng.state]).toEqual(before);
      expect(foe.auras.find((a) => a.id === cut.id)?.amount).toBe(-9);
      expect(calls).toHaveLength(0);
      f.trigger(u, quick, foe);
      expect(calls).toHaveLength(0);
    } finally {
      delete SCRIPTS['test.land'];
    }
  });
});

describe('a pet and a totem', () => {
  it('a pet takes the effects the owner’s talents aim at it, and only them', () => {
    const c = world();
    const id = talent(c, [
      { k: 'stat', aura: 'ap', v: [30], to: 'pet' },
      { k: 'mod', op: 'damage', pct: true, fam: 55, mask: '1', v: [10], to: 'pet' },
      { k: 'stat', aura: 'ap', v: [1000] },
    ]);
    const owner = mage(c, { [id]: 1 });
    expect(owner.petTalents?.passives).toHaveLength(1);
    const beast = plainCreature(20).id;
    const pet = petUnit(c, owner, beast, 20);
    const bare = petUnit(c, mage(c, {}), beast, 20);
    expect(pet.stats.ap).toBe(bare.stats.ap + 30);
    expect(owner.stats.ap).toBe(mage(c, {}).stats.ap + 1000);
    expect(pet.mods).toBeDefined();
    expect(bare.mods).toBeUndefined();
    // The set may also be given directly.
    const direct = petUnit(c, mage(c, {}), beast, 20, 'p2', [], owner.petTalents);
    expect(direct.stats.ap).toBe(pet.stats.ap);
    expect(pet.hp).toBe(pet.stats.hpMax);
  });

  it('a totem shares its owner’s modifiers', () => {
    const c = world();
    const id = talent(c, [mod('damage', true, [10])]);
    const owner = hero('Chaman', 30, 'dps', [], 'hero', { content: c, talentSet: compileTalents(c, 'Mage', {}) });
    expect(owner.mods).toBeDefined();
    const drops = totemDrops(CONTENT, 'Chaman', 'dps', null, 30, false);
    expect(drops.length).toBeGreaterThan(0);
    const t = totemUnit(CONTENT, owner, drops[0]);
    expect(t.mods).toBe(owner.mods);
    const bare = hero('Chaman', 30, 'dps', [], 'hero');
    expect(totemUnit(CONTENT, bare, drops[0]).mods).toBeUndefined();
    expect(id).toBeGreaterThan(0);
  });
});

describe('a fight with no talent replays record for record', () => {
  it('the units built without a set hold none of the layer’s data', () => {
    const u = hero('Guerrier', 30);
    expect([u.mods, u.passives, u.procs, u.scripts, u.petTalents]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(modsOf(u, CONTENT.spells[78])).toBe(NO_MODS);
  });

  // Pinned from the branch's base (before the layer): the log's hash, its length and the stream's last state, per fight. (Baron Geddon's own SchoolImmuneMask, fire, refuses the party's fire spells since #134, and since #139 the party no longer casts into it: the Molten Core fight moved, and Bloodlord Mandokir's, with the masks taken off it is the old pin, and tests/unit/immunity-replay.test.ts pins that. The two raid fights moved when Shield Block
  // came to spend its one charge on a blocked blow, an untalented tank's spell too: the zone and dungeon fights and the nine classes' did not.)
  // (Moved on 2026-11-15, the raid walls, issues #14 and #156: a creature's melee counts its attack power once, so the Pillager fights deal other blows on the same streams; the druid's cat plays its form's passive; the dungeon and raid fights also follow the forms' passives, the areas' reach and the cones' angles.)
  // (Moved again with the talent data, issues #125 and #122, caught up with the raid walls: Baron Geddon's Inferno pacifies him (aura 25, read as a silence until
  // then: his white blows and melee abilities wait for its end, Spell.cpp:6086, Unit.cpp AttackerStateUpdate), and the paladin healer's Blessing of Protection,
  // a trainer spell now, protects a hurt friend: the two raid fights moved, the zone and dungeon fights did not.)
  // (Moved on 2026-11-16, the loot conditions, issue #168: four level-59 pieces dropped only behind a quest the world doesn't keep, so the rows are left out and mate-gear.ts `reachable` no longer offers them to a raid party, and the Timbermaw Hold quests now in Winterspring add their reward gear to it: the two raid fights moved, the zone and dungeon ones did not.)
  // (Moved on 2026-11-30, Frost Armor's chill, issue #28: a mage in a party, and a Defias Pillager, wear Frost Armor, so a melee blow on them lays Chilled on the attacker; the fights that meet an armor wearer moved, the others did not. The same cause moved the Pillager pins of immunity-replay.test.ts, checked there with the chill off.)
  // (Moved on 2026-12-02, the re-import of the world: 39 more items (43 new, 4 gone) change the gear the mates are offered, and the patrols' loot tables what a raid party can reach, so the Deadmines, Molten Core and Zul'Gurub fights moved; the two raid groups also hold a Démoniste, who has Fear as a class line since issue #139 (5782, 6213, 6215). The zone fight and the nine class fights did not.)
  // (Moved by spell pushback, issue #579: a hit on a player-like caster now delays their cast; every pin that moved returns to its old value with the hook in `Fight.strike` off.)
  // (Moved by issue #604, the pushback's CMaNGOS numbers: 1000 ms then less, not 500; every pin that moved returns to its old value with the sim of the commit before.)
  // (PIN_TALENT_MODS=1 prints them.)
  // (Moved on 2026-11-23, the authored instance routes, issue #231: the Molten Core and Zul'Gurub fights moved with the world's creatures and the gear raid parties are offered.)
  const PINNED: Record<string, [number, number, number]> = {
    'zone: a Guerrier and a Mage against two Defias Pillagers': [89, 3102435260, 1128212657],
    "Deadmines: five against Rhahk'Zor and Cookie": [446, 1992354182, 394554291],
    'Molten Core: twelve against Baron Geddon': [1595, 3858021134, 1920652014], // (Moved with Alterac Valley's goods, #236: 44 more items in the peers a person's gear is weighed against.)
    "Zul'Gurub: ten against Bloodlord Mandokir": [1182, 4087775604, 142120302],
    'Guerrier/1': [48, 3530788821, 248188489], 'Guerrier/2': [39, 4205644995, 943965357], 'Guerrier/3': [36, 1445613033, 1575801028],
    // (Mage/2 and Mage/3 re-pinned on 2026-12-28, a monster walks to a victim at range at its own run in place of the flat 2 s: [28, 362034554, 440012081] and [28, 1217305776, 440012082] before it, which return with the 2 s back in `walkInMs`.)
    'Mage/1': [25, 1742062630, 440012080], 'Mage/2': [28, 2416515604, 440012081], 'Mage/3': [28, 1836389748, 440012082],
    'Prêtre/1': [20, 3646809474, 1071847750], 'Prêtre/2': [21, 3616832518, 440012081], 'Prêtre/3': [21, 1311672546, 440012082],
    'Voleur/1': [29, 1282885293, 1575801026], 'Voleur/2': [23, 2677787275, -1455494929], 'Voleur/3': [26, 1114778311, 1575801028],
    'Chasseur/1': [27, 1114117133, 1007906553], 'Chasseur/2': [27, 1680997632, 1007906554], 'Chasseur/3': [30, 3323610937, 1575801028],
    'Démoniste/1': [26, 677528616, 1071847750], 'Démoniste/2': [36, 4033431365, -1455494929], 'Démoniste/3': [27, 1167121323, 440012082],
    'Paladin/1': [32, 633883434, -1455494930], 'Paladin/2': [27, 2033876852, -823659259], 'Paladin/3': [32, 1639211721, -255764785],
    // (Chaman re-pinned: the damage shaman now swings in melee and plays the Enhancement bar, #12; again on 2026-12-18, #492: he pulls with Lightning Bolt.)
    'Chaman/1': [16, 2772246868, -1391553733], 'Chaman/2': [16, 1253533866, 1071847751], 'Chaman/3': [17, 698266943, -2023389401],
    'Druide/1': [36, 3830194246, -1519436127], 'Druide/2': [35, 923785058, -255764786], 'Druide/3': [36, 1379799544, -887600455],
  };

  it('the real fights of the world', () => {
    for (const b of playBaseline()) {
      if (process.env.PIN_TALENT_MODS) console.log(`PIN ${JSON.stringify(b.name)}: ${JSON.stringify([b.records, b.hash, b.rngState])},`);
      expect([b.records, b.hash, b.rngState], b.name).toEqual(PINNED[b.name]);
    }
  });

  it('every class against a Defias Pillager, three seeds', () => {
    for (const cls of ['Guerrier', 'Mage', 'Prêtre', 'Voleur', 'Chasseur', 'Démoniste', 'Paladin', 'Chaman', 'Druide']) {
      for (const seed of [1, 2, 3]) {
        const party = [hero(cls, 30, 'dps'), mate('Prêtre', 30, 'heal', 'Hel')];
        const f = newFight({ content: CONTENT, rng: new Rng(seed), party, foes: [creatureUnit(CONTENT, creatureNamed('Defias Pillager'), 30, { id: 'f0' })], log: true, logMax: 1_000_000 });
        f.run(90_000);
        const got = [f.log.length, fnv1a(JSON.stringify(f.log)), f.rng.state];
        if (process.env.PIN_TALENT_MODS) console.log(`PIN ${JSON.stringify(`${cls}/${seed}`)}: ${JSON.stringify(got)},`);
        expect(got, `${cls}/${seed}`).toEqual(PINNED[`${cls}/${seed}`]);
      }
    }
  });
});

describe('the content', () => {
  it('a spellMod aura carries its mod, and only it does', async () => {
    const { validateContent } = await import('../../src/content/validate.ts');
    const mods = (c: Content): string[] => validateContent(c).filter((e) => /mod/.test(e));
    expect(mods(world())).toEqual([]);
    const c = world();
    const bad = spell([{ kind: 'aura', aura: 'spellMod', target: 'self', min: 1, max: 1, perLevel: 0 }], { name: 'Broken Mod' });
    c.spells[bad.id] = bad;
    expect(mods(c).join('\n')).toMatch(/spellMod aura carries its mod/);
    const c2 = world();
    const odd = spell([{ kind: 'aura', aura: 'ap', target: 'self', min: 1, max: 1, perLevel: 0, mod: { op: 'cost', fam: 1, mask: '1' } }], { name: 'Odd Mod' });
    c2.spells[odd.id] = odd;
    expect(mods(c2).join('\n')).toMatch(/only a spellMod aura does/);
  });
});
