import { describe, expect, it } from 'vitest';
import type { SpellDef, TalentDef } from '../../../src/content/types.ts';
import { validateContent } from '../../../src/content/validate.ts';
import { rotationOf } from '../../../src/sim/bar.ts';
import { compact, highestKnown, recompute, resolveRotation, talentSetOf, type Fight, type Unit } from '../../../src/sim/combat/index.ts';
import { damageMult, modsOf } from '../../../src/sim/combat/mods.ts';
import { manaTick } from '../../../src/sim/combat/power.ts';
import { castBlock, cost } from '../../../src/sim/combat/spells.ts';
import { BASE, CONTENT } from '../helpers/content.ts';
import { dummy, fightOf, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentsByName, picksOfBuild } from '../helpers/talents.ts';
import { creatureUnit } from '../../../src/sim/combat/index.ts';

/*
 * The priest's talents (issue #1, the priest lane): every talent compiles at every rank, each script and hand-table effect does what Classic says,
 * the active talents are lines only the talent grants, the builds are legal, and a talented priest beats a bare one.
 */

const CLS = 'Prêtre';
const talents = Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === CLS);
const byName = (name: string): TalentDef => {
  const t = talents.find((x) => x.name === name);
  if (!t) throw new Error(`no priest talent ${name}`);
  return t;
};
const spellNamed = (name: string, rank?: number): SpellDef => rankOf(CLS, name, rank);
const ranksOf = (named: Record<string, number>) => talentsByName(CLS, named);
const set = (named: Record<string, number>) => talentSetOf(CONTENT, CLS, ranksOf(named));
const priest = (level: number, named: Record<string, number> = {}, role: 'heal' | 'dps' = 'dps'): Unit => hero(CLS, level, role, [], 'hero', { talentSet: set(named) });
const foe = (hp = 1e9, dmg: [number, number] = [0, 0]): Unit => dummy(60, { hp, dmg });

describe('the priest’s talents compile', () => {
  it('each talent alone at each rank, and the lot together', () => {
    for (const t of talents) {
      for (let r = 1; r <= t.ranks.length; r++) expect(() => talentSetOf(CONTENT, CLS, { [t.id]: r }), `${t.name} ${r}`).not.toThrow();
    }
    const all = Object.fromEntries(talents.map((t) => [t.id, t.ranks.length]));
    expect(() => talentSetOf(CONTENT, CLS, all)).not.toThrow();
  });

  it('hold no pending talent: every effect is a stat, a modifier, a proc, a script or a reason', () => {
    for (const t of talents) expect(t.fx.length || t.none?.length || t.line, t.name).toBeTruthy();
    // What has no mechanic here, with its reason.
    const none = (n: string) => byName(n).none;
    // Martyrdom procs Focused Casting on a crit taken since the world's re-import after #579.
    expect(none('Martyrdom')).toBeUndefined();
    expect(none('Lightwell')).toEqual(['other']);
    // Unbreakable Will (aura 117) is played now, as a mechanic resistance on the stats: it has no reason left.
    expect(none('Unbreakable Will')).toBeUndefined();
    expect(byName('Unbreakable Will').fx.map((f) => (f as { aura?: string }).aura)).toEqual(['mechResist', 'mechResist', 'mechResist']);
  });

  it('keep the world valid: the builds are legal and total 51', () => {
    expect(validateContent(CONTENT)).toEqual([]);
  });
});

describe('the active talents are lines only the talent grants', () => {
  const lines = ['Power Infusion', 'Inner Focus', 'Vampiric Embrace', 'Shadowform', 'Divine Spirit', 'Holy Nova', 'Mind Flay', 'Silence'];
  for (const line of lines) {
    it(`${line}: castable with its talent, absent without`, () => {
      const l = CONTENT.classSpells[CLS].lines.find((x) => x.line === line)!;
      expect(l.talent, line).toBeDefined();
      const talent = CONTENT.talents[l.talent!];
      expect(highestKnown(CONTENT, CLS, line, null, 60, {})).toBeNull();
      expect(highestKnown(CONTENT, CLS, line, null, 60, { [talent.id]: 1 })).not.toBeNull();
    });
  }
});

describe('Power Infusion', () => {
  it('+20 % damage and healing to the one it lands on, for 15 s, from a 3 min cooldown', () => {
    const pi = spellNamed('Power Infusion');
    expect(pi.cooldownMs).toBe(180_000);
    expect(pi.durationMs).toBe(15_000);
    const p = priest(60, { 'Power Infusion': 1 });
    const t = hero(CLS, 60, 'heal', [], 'mate');
    const f = fightOf([p, t], [foe()]);
    const before = [t.stats.healDone, t.stats.damageDone.shadow ?? 0, t.stats.damageDone.fire ?? 0];
    f.castNow(p, pi, t);
    expect(t.stats.healDone - before[0]).toBe(20);
    expect((t.stats.damageDone.shadow ?? 0) - before[1]).toBe(20);
    expect((t.stats.damageDone.fire ?? 0) - before[2]).toBe(20);
    // (Not physical: the dump's school mask is the magic schools.)
    expect(t.stats.damageDone.physical ?? 0).toBe(0);
  });
});

describe('Inner Focus', () => {
  it('the next spell costs nothing and crits 25 % more, and the charge is spent by it', () => {
    const focus = spellNamed('Inner Focus');
    const gh = spellNamed('Greater Heal');
    const p = priest(60, { 'Inner Focus': 1 }, 'heal');
    const t = hero(CLS, 60, 'heal', [], 'mate');
    const f = fightOf([p, t], [foe()]);
    const full = cost(p, gh);
    expect(full).toBeGreaterThan(0);
    const crit0 = p.stats.spellCrit;
    f.castNow(p, focus, p);
    expect(p.auras.filter((a) => a.kind === 'spellMod')).toHaveLength(2);
    expect(cost(p, gh)).toBe(0);
    expect(modsOf(p, gh).crit).toBe(25);
    expect(p.stats.spellCrit).toBe(crit0);
    t.hp = t.stats.hpMax / 2;
    const mana = p.mana;
    f.castNow(p, gh, t);
    // (A timed cast spends the charge when it ends.)
    expect(p.auras.some((a) => a.kind === 'spellMod')).toBe(true);
    f.advance(f.now + 4000);
    expect(p.mana).toBe(mana);
    expect(p.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    expect(cost(p, gh)).toBe(full);
  });
});

describe('Shadowform', () => {
  it('+15 % shadow damage, −15 % physical damage taken, and no holy spell while it stands', () => {
    const sf = spellNamed('Shadowform');
    expect(sf.blocksSchool).toBe('holy');
    const p = priest(60, { 'Shadowform': 1 });
    const f = fightOf([p], [foe()]);
    const smite = spellNamed('Smite');
    const mb = spellNamed('Mind Blast');
    expect(castBlock(p, smite, f)).toBeNull();
    f.castNow(p, sf, p);
    expect(p.stats.damageDone.shadow).toBe(15);
    expect(p.stats.damageTaken.physical).toBe(-15);
    expect(castBlock(p, smite, f)).toBe('form');
    expect(castBlock(p, spellNamed('Power Word: Shield'), f)).toBe('form');
    expect(castBlock(p, mb, f)).not.toBe('form');
    // (A permanent aura: the hero is in it for the fight, and the long buffs are on at the pull.)
    expect(sf.permanent).toBe(true);
  });
});

describe('Vampiric Embrace', () => {
  const run = (named: Record<string, number>, spell: string): { dealt: number; healed: number } => {
    const p = priest(60, { 'Vampiric Embrace': 1, ...named });
    const tank = hero(CLS, 60, 'heal', [], 'tank');
    tank.hp = 1;
    p.hp = 1;
    const target = foe();
    const f = fightOf([p, tank], [target]);
    f.castNow(p, spellNamed('Vampiric Embrace'), target);
    expect(target.auras.some((a) => a.kind === 'vampiric')).toBe(true);
    const start = f.log.length;
    for (let i = 0; i < 3; i++) {
      p.cds.clear();
      p.gcdUntil = 0;
      p.mana = p.manaMax;
      f.castNow(p, spellNamed(spell), target);
      f.advance(f.now + 4000);
    }
    const rec = f.log.slice(start);
    const dealt = rec.filter((r) => r.by === p.id && r.spell === spellNamed(spell).id && (r.kind === 'hit' || r.kind === 'crit')).reduce((a, r) => a + (r.amount ?? 0), 0);
    const healed = rec.filter((r) => r.kind === 'heal' && r.by === p.id && r.to === tank.id && r.spell === spellNamed('Vampiric Embrace').id).reduce((a, r) => a + (r.amount ?? 0), 0);
    return { dealt, healed };
  };

  it('heals the party for 20 % of the priest’s shadow damage to the foe, 25 % and 30 % with Improved Vampiric Embrace', () => {
    for (const [ranks, pct] of [[{}, 20], [{ 'Improved Vampiric Embrace': 1 }, 25], [{ 'Improved Vampiric Embrace': 2 }, 30]] as const) {
      const r = run({ ...ranks, ...(Object.keys(ranks).length ? { 'Vampiric Embrace': 1 } : {}) }, 'Mind Blast');
      expect(r.dealt).toBeGreaterThan(0);
      expect(r.healed / r.dealt, `${pct} %`).toBeCloseTo(pct / 100, 1);
    }
  });

  it('does nothing for holy damage', () => {
    const r = run({}, 'Smite');
    expect(r.dealt).toBeGreaterThan(0);
    expect(r.healed).toBe(0);
  });
});

describe('the scripts', () => {
  it('Wand Specialization: the wand’s shots only, 5 % a rank', () => {
    const p = priest(60, { 'Wand Specialization': 5 });
    p.stats.ranged = { min: 10, max: 20, speedMs: 1500, wand: true, school: 'shadow' };
    p.autoMelee = false;
    const t = foe();
    expect(damageMult(p, t, undefined)).toBeCloseTo(1.25);
    expect(damageMult(p, t, spellNamed('Smite'))).toBe(1);
    p.stats.ranged = null;
    expect(damageMult(p, t, undefined)).toBe(1);
  });

  it('Spiritual Guidance: spell damage and healing of a share of the final Spirit, the buffs in', () => {
    const bare = priest(60);
    const g = priest(60, { 'Spiritual Guidance': 5 });
    expect(g.stats.sp - bare.stats.sp).toBeCloseTo(g.stats.spi * 0.25);
    expect(g.stats.healing - bare.stats.healing).toBeCloseTo(g.stats.spi * 0.25);
    const spi = g.stats.spi;
    g.auras.push({ id: 14752, kind: 'stat', key: 'ds', by: g.id, target: g.id, until: Infinity, amount: 40, school: 'holy', stacks: 1, misc: 4, spell: spellNamed('Divine Spirit'), effect: 0 });
    g.dirty = true;
    recompute(g);
    // (The buff is raised by the hero's own Spirit percentage, if any: the human's Human Spirit racial, +5 %.)
    const pct = CONTENT.racials.humain.some((r) => r.name === 'The Human Spirit') ? 1.05 : 1;
    expect(g.stats.spi).toBeCloseTo(spi + 40 * pct, 5);
    expect(g.stats.sp - bare.stats.sp).toBeCloseTo(g.stats.spi * 0.25);
  });

  it('Mental Strength: 2 % more mana a rank', () => {
    const bare = priest(60);
    for (const r of [1, 3, 5]) {
      const u = priest(60, { 'Mental Strength': r });
      expect(u.manaMax / bare.manaMax).toBeCloseTo(1 + (2 * r) / 100);
    }
  });

  it('Inspiration: a crit Heal, Greater Heal, Flash Heal or Prayer of Healing puts the armor on the one healed; Renew does not', () => {
    for (const [rank, pct] of [[1, 8], [2, 16], [3, 25]] as const) {
      const p = priest(60, { Inspiration: rank }, 'heal');
      const t = hero(CLS, 60, 'heal', [], 'mate');
      const f = fightOf([p, t], [foe()]);
      f.fire(p, t, 'healCrit', spellNamed('Renew'), true);
      expect(t.auras).toHaveLength(0);
      f.fire(p, t, 'healCrit', spellNamed('Greater Heal'), true);
      const a = t.auras.find((x) => x.kind === 'armorPct');
      expect(a?.amount, `rank ${rank}`).toBe(pct);
      expect(p.auras.some((x) => x.kind === 'armorPct')).toBe(false);
    }
  });

  it('Blessed Recovery: a crit melee blow heals a share of its damage over 6 s; a spell does not', () => {
    for (const [rank, pct] of [[1, 8], [2, 16], [3, 25]] as const) {
      const p = priest(60, { 'Blessed Recovery': rank }, 'heal');
      const f = fightOf([p], [foe()]);
      p.hp = p.stats.hpMax / 2;
      const hp = p.hp;
      (f as Fight & { lastTaken: number }).lastTaken = 300;
      f.fire(p, f.foes[0], 'hitTaken', spellNamed('Smite'), true);
      expect(p.auras.some((a) => a.kind === 'hot')).toBe(false);
      f.fire(p, f.foes[0], 'hitTaken', undefined, false);
      expect(p.auras.some((a) => a.kind === 'hot')).toBe(false);
      f.fire(p, f.foes[0], 'hitTaken', undefined, true);
      const hot = p.auras.find((a) => a.kind === 'hot');
      expect(hot?.amount, `rank ${rank}`).toBeCloseTo((300 * pct) / 100 / 3);
      f.advance(f.now + 7000);
      expect(p.hp - hp, `rank ${rank}`).toBeGreaterThan((300 * pct) / 100 - 1);
      expect(p.hp - hp).toBeLessThan(((300 * pct) / 100) * 1.01 + p.stats.hpMax * 0.02);
    }
  });
});

describe('Meditation and Spirit Tap: a share of the regeneration goes on while casting', () => {
  it('Meditation 15 % keeps 15 % of the regeneration, not all of it', () => {
    const bare = priest(60);
    const m = priest(60, { Meditation: 3 });
    expect(bare.stats.castRegen).toBe(0);
    expect(m.stats.castRegen).toBeCloseTo(0.15);
    for (const u of [bare, m]) {
      u.mana = 0;
      u.lastSpendAt = 10_000;
    }
    const free = priest(60);
    free.mana = 0;
    free.lastSpendAt = 0;
    const full = manaTick(free, 20_000);
    expect(manaTick(bare, 10_100)).toBe(0);
    expect(manaTick(m, 10_100)).toBeCloseTo(full * 0.15, 5);
  });
});

describe('the procs of the priest, as the importer reads them', () => {
  it('Shadow Weaving: a cast of Shadow Word: Pain at 100 % puts a stack of Shadow Vulnerability (3 % shadow damage taken) on the foe, up to 5', () => {
    const p = priest(60, { 'Shadow Weaving': 5 });
    const t = foe();
    const f = fightOf([p], [t]);
    for (let i = 0; i < 6; i++) {
      p.cds.clear();
      p.gcdUntil = 0;
      f.castNow(p, spellNamed('Shadow Word: Pain'), t);
      f.advance(f.now + 100);
    }
    const a = t.auras.find((x) => x.spell.name === 'Shadow Vulnerability');
    expect(a?.stacks).toBe(5);
    expect(t.stats.damageTaken.shadow).toBe(15);
  });

  it('Spirit Tap: a kill gives 100 % more Spirit and half the regeneration while casting, at 100 %', () => {
    const p = priest(60, { 'Spirit Tap': 5 });
    const t = foe(10);
    const f = fightOf([p], [t]);
    const spi = p.stats.spi;
    f.castNow(p, spellNamed('Smite'), t);
    f.advance(f.now + 4000);
    expect(t.alive).toBe(false);
    expect(p.stats.spi).toBeGreaterThan(spi * 1.9);
    expect(p.stats.castRegen).toBeCloseTo(0.5);
  });
});

describe('the builds', () => {
  const builds = CONTENT.classes[CLS].hero!.builds!;
  const ranksOfBuild = (picks: string[]): Record<number, number> => {
    const out: Record<number, number> = {};
    for (const pick of picks) {
      const m = /^(.+):(\d)$/.exec(pick)!;
      out[byName(m[1]).id] = Number(m[2]);
    }
    return out;
  };

  it('hold 1 to 3 variants for each role of the class, each of 51 points', () => {
    for (const role of ['heal', 'dps'] as const) {
      expect(builds[role]!.length).toBeGreaterThanOrEqual(1);
      for (const b of builds[role]!) expect(Object.values(ranksOfBuild(picksOfBuild(b))).reduce((a, n) => a + n, 0)).toBe(51);
    }
  });

  it('are read as the first rotation lines: a person with the build plays the talent lines, one without skips them', () => {
    const dps = ranksOfBuild(picksOfBuild(builds.dps![0]));
    const lines = rotationOf(CONTENT, CLS, 'dps', dps);
    expect(lines).toContain('Shadowform');
    expect(lines).toContain('Vampiric Embrace');
    expect(lines).toContain('Mind Flay');
    expect(rotationOf(CONTENT, CLS, 'dps', {})).not.toContain('Shadowform');
    expect(rotationOf(CONTENT, CLS, 'dps', {})).toHaveLength(10);
    const heal = rotationOf(CONTENT, CLS, 'heal', ranksOfBuild(picksOfBuild(builds.heal![0])));
    expect(heal).toContain('Inner Focus');
    expect(heal).toContain('Divine Spirit');
  });

  /** A level-60 partner of a role holding a build, with the rotation the game gives them. */
  const partner = (role: 'heal' | 'dps', ranks: Record<number, number>, name: string): Unit => {
    const u = mate(CLS, 60, role, name, null, undefined, { talentSet: talentSetOf(CONTENT, CLS, ranks) });
    u.rotation = compact(resolveRotation(CONTENT, CLS, rotationOf(CONTENT, CLS, role, ranks), null, 60, ranks));
    return u;
  };

  /** A fight of the priest and a tank partner against two foes that hit hard enough to keep a healer busy (the heal done is then the healer's own limit), 90 s; the priest's meters.
   *  (A healer's foes hit 900 to 1,300 a blow since healers count the heals on the way and downrank: at 450 to 650 a talented priest was no longer out of mana and
   *  healed only what the tank took. A damage dealer's keep 450 to 650: harder, the tank falls and the damage measured is the fight's length.) */
  const play = (role: 'heal' | 'dps', ranks: Record<number, number>, seed: number): Unit => {
    const p = partner(role, ranks, 'Nia');
    const tank = mate('Guerrier', 60, 'tank', 'Brak');
    const mobs = [0, 1].map((i) => dummy(60, { id: `foe${i}`, hp: 200_000, dmg: role === 'heal' ? [900, 1300] : [450, 650] }));
    const f = fightOf([tank, p], mobs, seed, false);
    f.advance(90_000);
    return p;
  };

  for (const role of ['heal', 'dps'] as const) {
    it(`a level-60 ${role} partner with variant 0 fights without error, and beats the same priest with none`, () => {
      const ranks = ranksOfBuild(picksOfBuild(builds[role]![0]));
      let withB = 0;
      let without = 0;
      for (const seed of [1, 2, 3]) {
        const a = play(role, ranks, seed);
        const b = play(role, {}, seed);
        withB += role === 'heal' ? a.meter.healed : a.meter.dealt;
        without += role === 'heal' ? b.meter.healed : b.meter.dealt;
      }
      expect(withB, `${role}: ${Math.round(withB)} against ${Math.round(without)}`).toBeGreaterThan(without);
    });
  }

  it('every variant plays 30 s without error', () => {
    for (const role of ['heal', 'dps'] as const) {
      for (const b of builds[role]!) {
        const p = partner(role, ranksOfBuild(picksOfBuild(b)), 'Ora');
        const tank = mate('Guerrier', 60, 'tank', 'Brak');
        const f = fightOf([tank, p], [creatureUnit(CONTENT, plainCreature(58), 60, { id: 'foe0', name: 'Brute' })], 4, false);
        expect(() => f.advance(30_000)).not.toThrow();
      }
    }
  });

  it('the base file carries no other build for the priest than the two roles’', () => {
    expect(Object.keys(BASE.classes[CLS].hero!.builds!).sort()).toEqual(['dps', 'heal']);
  });
});
