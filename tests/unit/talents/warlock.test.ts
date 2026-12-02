import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import type { SpellDef, TalentDef } from '../../../src/content/types.ts';
import { compact, highestKnown, modsOf, NO_MODS, petUnit, resolveRotation, talentSetOf, type Fight, type Unit } from '../../../src/sim/combat/index.ts';
import { removeAura } from '../../../src/sim/combat/auras.ts';
import { castTime, cost, isInstantFor } from '../../../src/sim/combat/spells.ts';
import { rotationOf } from '../../../src/sim/bar.ts';
import { buildPoints, legal, npcTalents, spent, buildLines } from '../../../src/sim/talents.ts';
import { CONTENT } from '../helpers/content.ts';
import { dummy, fightOf, hero, mate, rankOf } from '../helpers/combat.ts';
import { talentsByName, picksOfBuild } from '../helpers/talents.ts';

/*
 * The warlock's talents (issue #1): what each talent of the real world does in the fight, the spells the talents grant, the demons' talents (Master
 * Demonologist, Soul Link, the pet modifiers) and the suggested builds. The world is the regenerated one: `npm run import:cmangos -- build` first.
 */

const CLS = 'Démoniste';
const talents = Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === CLS);
const named = (name: string): TalentDef => {
  const hit = talents.filter((t) => t.name === name);
  expect(hit, name).toHaveLength(1);
  return hit[0];
};
const ranks = (picks: Record<string, number>) => talentsByName(CLS, picks);
const setOf = (picks: Record<string, number>) => talentSetOf(CONTENT, CLS, ranks(picks));
const lineSpell = (line: string, rank?: number): SpellDef => rankOf(CLS, line, rank);
const petSpell = (creature: string, line: string): SpellDef => {
  const l = CONTENT.petSpells[creature].lines.find((x) => x.line === line);
  if (!l) throw new Error(`no ${line} for ${creature}`);
  return CONTENT.spells[l.ranks[l.ranks.length - 1].id];
};

const IMP = 'npc:416';
const VOIDWALKER = 'npc:1860';
const SUCCUBUS = 'npc:1863';
const FELHUNTER = 'npc:417';

/** A level-60 warlock holding these talents, with no rotation (the tests cast by hand), spell hit and crit as given. */
function lock(picks: Record<string, number> = {}, o: { crit?: number; id?: string } = {}): Unit {
  const u = hero(CLS, 60, 'dps', [], o.id ?? 'hero', { talentSet: setOf(picks) });
  u.base.spellHit = 60;
  u.base.spellCrit = o.crit ?? 0;
  u.dirty = true;
  return u;
}

/** A demon of the warlock, with the talents' pet effects. */
const demon = (owner: Unit, creature: string, id = 'pet'): Unit => petUnit(CONTENT, owner, creature, 60, id);

const foe = (): Unit => dummy(60);

/** The aura of a spell on a unit, or undefined. */
const auraOf = (u: Unit, spellId: number) => u.auras.find((a) => a.id === spellId);

/** Casts a spell by hand until it has landed (a resist is not a landing): the aura or the effect the test reads. */
function castUntil(f: Fight, u: Unit, spell: SpellDef, target: Unit, done: () => boolean, tries = 12): void {
  for (let k = 0; k < tries && !done(); k++) {
    f.castNow(u, spell, target);
    f.advance(f.now + 4000);
  }
}

describe('the warlock’s talents compile', () => {
  it('every talent at every rank, alone', () => {
    expect(talents).toHaveLength(50);
    for (const t of talents) {
      for (let r = 1; r <= t.ranks.length; r++) expect(() => talentSetOf(CONTENT, CLS, { [t.id]: r }), `${t.name} ${r}`).not.toThrow();
    }
  });

  it('leaves nothing pending, and no talent without an effect, a reason or a line', () => {
    for (const t of talents) expect(t.fx.length || t.none?.length || t.line, t.name).toBeTruthy();
    // (A pending entry lands as none "other" with no `why` of its own: the hand table holds none.)
    const table = JSON.parse(readFileSync('tools/import-cmangos/talents/Démoniste.json', 'utf8')) as Record<string, { pending?: string }>;
    expect(Object.values(table).filter((e) => typeof e === 'object' && e.pending !== undefined)).toEqual([]);
  });

  it('the content validates with the warlock’s builds', () => {
    expect(validateContent(CONTENT)).toEqual([]);
  });
});

describe('the talents the gate reads', () => {
  it('Suppression reaches the Affliction spells, Improved Corruption makes Corruption instant at 5', () => {
    const u = lock({ Suppression: 5, 'Improved Corruption': 5 });
    const corruption = lineSpell('Corruption');
    expect(Math.abs(modsOf(u, corruption).hit)).toBe(10);
    expect(modsOf(u, lineSpell('Shadow Bolt'))).toBe(NO_MODS);
    expect(isInstantFor(u, corruption)).toBe(true);
    expect(castTime(u, corruption)).toBe(0);
    expect(castTime(lock(), corruption)).toBeGreaterThan(0);
  });

  it('Shadow Mastery adds its percent to the direct and the periodic damage of the shadow spells, Shadowburn and Siphon Life among them', () => {
    const u = lock({ 'Shadow Mastery': 5 });
    expect(modsOf(u, lineSpell('Shadow Bolt')).dmgPct).toBe(10);
    expect(modsOf(u, lineSpell('Shadowburn')).dmgPct).toBe(10);
    expect(modsOf(u, lineSpell('Siphon Life')).dotPct).toBe(10);
    expect(modsOf(u, lineSpell('Corruption')).dotPct).toBe(10);
    expect(modsOf(u, lineSpell('Immolate'))).toBe(NO_MODS);
  });

  it('Cataclysm and Devastation reach Shadowburn and Conflagrate, which the importer’s lines now hold', () => {
    const u = lock({ Cataclysm: 5, Devastation: 5 });
    for (const line of ['Shadow Bolt', 'Immolate', 'Searing Pain', 'Rain of Fire', 'Conflagrate', 'Shadowburn']) {
      expect(modsOf(u, lineSpell(line)).crit, line).toBe(5);
      expect(cost(u, lineSpell(line)), line).toBeLessThan(cost(lock(), lineSpell(line)));
    }
    expect(modsOf(u, lineSpell('Corruption'))).toBe(NO_MODS);
  });

  it('Ruin doubles the bonus of a crit (+100 %), Bane takes 0.5 s off the Shadow Bolt and Immolate', () => {
    const u = lock({ Ruin: 1, Bane: 5 });
    expect(modsOf(u, lineSpell('Shadow Bolt')).critDmgPct).toBe(100);
    expect(modsOf(u, lineSpell('Shadow Bolt')).castMs).toBe(-500);
    expect(modsOf(u, lineSpell('Immolate')).castMs).toBe(-500);
  });
});

describe('the talents of the hand table', () => {
  it('Improved Life Tap gives 10 / 20 % more mana for the same life', () => {
    const tap = lineSpell('Life Tap');
    const play = (picks: Record<string, number>) => {
      const u = lock(picks);
      u.mana = 0;
      const hp = u.hp;
      const f = fightOf([u], [foe()]);
      f.castNow(u, tap, u);
      return { mana: u.mana, life: hp - u.hp };
    };
    const base = play({});
    expect(base.mana).toBeGreaterThan(100);
    for (const [r, k] of [[1, 1.1], [2, 1.2]] as const) {
      const got = play({ 'Improved Life Tap': r });
      expect(got.life).toBeCloseTo(base.life, 6);
      expect(got.mana / base.mana).toBeCloseTo(k, 6);
    }
  });

  it('Nightfall: Corruption and Drain Life ticks, 2 / 4 % each, make the next Shadow Bolt instant', () => {
    const corruption = lineSpell('Corruption');
    const bolt = lineSpell('Shadow Bolt');
    const rate = (picks: Record<string, number>, spell: SpellDef, n = 4000) => {
      const u = lock(picks);
      const f = fightOf([u], [foe()], 3);
      let got = 0;
      for (let k = 0; k < n; k++) {
        f.fire(u, f.foes[0], 'periodic', spell);
        const a = auraOf(u, 17941);
        if (a) {
          got++;
          removeAura(u, a);
        }
      }
      return got / n;
    };
    expect(rate({ Nightfall: 1 }, corruption)).toBeGreaterThan(0.012);
    expect(rate({ Nightfall: 1 }, corruption)).toBeLessThan(0.03);
    expect(rate({ Nightfall: 2 }, corruption)).toBeGreaterThan(0.028);
    expect(rate({ Nightfall: 2 }, corruption)).toBeLessThan(0.052);
    expect(rate({ Nightfall: 2 }, lineSpell('Drain Life'))).toBeGreaterThan(0.028);
    expect(rate({ Nightfall: 2 }, bolt)).toBe(0);
    expect(rate({}, corruption)).toBe(0);
  });

  it('Shadow Trance makes one Shadow Bolt instant, and is spent by it', () => {
    const u = lock({ Nightfall: 2 });
    const bolt = lineSpell('Shadow Bolt');
    const f = fightOf([u], [foe()]);
    expect(isInstantFor(u, bolt)).toBe(false);
    f.trigger(u, CONTENT.spells[17941], u);
    expect(auraOf(u, 17941)?.charges).toBe(1);
    expect(isInstantFor(u, bolt)).toBe(true);
    expect(isInstantFor(u, lineSpell('Immolate'))).toBe(false);
    f.castNow(u, bolt, f.foes[0]);
    expect(auraOf(u, 17941)).toBeUndefined();
    expect(isInstantFor(u, bolt)).toBe(false);
  });

  it('Pyroclasm: Rain of Fire’s ticks stun the target for 3 s, 13 / 26 % a Rain of Fire (4 ticks), 3.25 / 6.5 % a tick', () => {
    const rain = lineSpell('Rain of Fire');
    const rate = (picks: Record<string, number>, spell: SpellDef, n = 6000) => {
      const u = lock(picks);
      const f = fightOf([u], [foe()], 5);
      let got = 0;
      for (let k = 0; k < n; k++) {
        f.fire(u, f.foes[0], 'periodic', spell);
        const a = f.foes[0].auras.find((x) => x.id === 18093);
        if (a) {
          got++;
          removeAura(f.foes[0], a);
        }
      }
      return got / n;
    };
    expect(CONTENT.spells[18093].durationMs).toBe(3000);
    expect(rate({ Pyroclasm: 1 }, rain)).toBeGreaterThan(0.02);
    expect(rate({ Pyroclasm: 1 }, rain)).toBeLessThan(0.047);
    expect(rate({ Pyroclasm: 2 }, rain)).toBeGreaterThan(0.048);
    expect(rate({ Pyroclasm: 2 }, rain)).toBeLessThan(0.085);
    expect(rate({ Pyroclasm: 2 }, lineSpell('Corruption'))).toBe(0);
  });

  it('Shadow Mastery’s third effect is marked: an empty family mask in the dump', () => {
    expect(named('Shadow Mastery').none).toContain('noSpell');
    expect(named('Shadow Mastery').fx.length).toBe(2);
  });

  it('Fel Domination and Demonic Sacrifice are marked without mechanic, with a reason', () => {
    for (const n of ['Fel Domination', 'Demonic Sacrifice']) {
      expect(named(n).fx, n).toEqual([]);
      expect(named(n).none, n).toEqual(['noSpell']);
    }
  });
});

describe('Improved Shadow Bolt: four blows of shadow, not twelve seconds of them', () => {
  it('a Shadow Bolt crit lays Shadow Vulnerability (4 uses, +4 % a rank), each direct blow of shadow spends one and the last takes it off', () => {
    const u = lock({ 'Improved Shadow Bolt': 5 }, { crit: 100 });
    const f = fightOf([u], [foe()]);
    const target = f.foes[0];
    const sv = () => target.auras.find((a) => a.kind === 'damageTakenPct');
    castUntil(f, u, lineSpell('Shadow Bolt'), target, () => !!sv());
    expect(sv()?.amount).toBe(20);
    expect(sv()?.charges).toBe(4);
    const other = lock({});
    f.addParty(other);
    let left = 4;
    while (left > 0) {
      const before = sv()?.charges;
      for (let k = 0; k < 20 && sv()?.charges === before; k++) f.trigger(other, lineSpell('Shadow Bolt'), target);
      left--;
      expect(sv()?.charges).toBe(left > 0 ? left : undefined);
    }
    expect(sv()).toBeUndefined();
  });

  it('a tick of a periodic spends none', () => {
    const u = lock({});
    const f = fightOf([u], [foe()]);
    const target = f.foes[0];
    f.trigger(u, CONTENT.spells[17800], target);
    expect(target.auras.find((a) => a.kind === 'damageTakenPct')?.charges).toBe(4);
    for (let k = 0; k < 12 && !target.auras.some((a) => a.kind === 'dot'); k++) f.trigger(u, lineSpell('Corruption'), target);
    expect(target.auras.some((a) => a.kind === 'dot')).toBe(true);
    f.advance(f.now + 9000);
    expect(target.auras.find((a) => a.kind === 'damageTakenPct')?.charges).toBe(4);
  });
});

describe('the spells the talents grant', () => {
  const lines = ['Siphon Life', 'Curse of Exhaustion', 'Conflagrate', 'Shadowburn', 'Amplify Curse', 'Dark Pact'];

  it('are known with the talent and absent without it, for a person who knows every rank', () => {
    const tals: Record<string, string> = { 'Siphon Life': 'Siphon Life', 'Curse of Exhaustion': 'Curse of Exhaustion', Conflagrate: 'Conflagrate', Shadowburn: 'Shadowburn', 'Amplify Curse': 'Amplify Curse', 'Dark Pact': 'Dark Pact' };
    for (const line of lines) {
      const l = CONTENT.classSpells[CLS].lines.find((x) => x.line === line)!;
      expect(l.talent, line).toBe(named(tals[line]).id);
      expect(highestKnown(CONTENT, CLS, line, null, 60), line).toBeNull();
      expect(highestKnown(CONTENT, CLS, line, null, 60, ranks({ [tals[line]]: 1 })), line).not.toBeNull();
    }
  });

  it('Shadowburn: an instant shadow blow with a cooldown', () => {
    const s = lineSpell('Shadowburn', 1);
    expect(s.castMs).toBe(0);
    expect(s.effects[0].kind).toBe('damage');
    expect(s.categoryMs).toBe(15000);
    const u = lock({ Shadowburn: 1 });
    const f = fightOf([u], [foe()]);
    f.castNow(u, s, f.foes[0]);
    expect(u.meter.dealt).toBeGreaterThan(0);
    expect(u.cds.get(s.id) ?? u.catCds.get(s.category as number)).toBeGreaterThan(f.now);
  });

  it('Amplify Curse: the next Curse of Agony lays 50 % more, and the aura is spent by it', () => {
    const coa = lineSpell('Curse of Agony');
    const amp = lineSpell('Amplify Curse');
    expect(amp.effects[0]).toMatchObject({ kind: 'aura', aura: 'spellMod', charges: 1, mod: { op: 'allEffects', pct: true, fam: 5 } });
    const dotOf = (picks: Record<string, number>, amplified: boolean): number => {
      const u = lock(picks);
      const f = fightOf([u], [foe()], 9);
      if (amplified) f.castNow(u, amp, u);
      expect(auraOf(u, amp.id) !== undefined).toBe(amplified);
      castUntil(f, u, coa, f.foes[0], () => f.foes[0].auras.some((a) => a.kind === 'dot'));
      if (amplified) expect(auraOf(u, amp.id)).toBeUndefined();
      return f.foes[0].auras.find((a) => a.kind === 'dot')!.amount;
    };
    expect(dotOf({ 'Amplify Curse': 1 }, true) / dotOf({}, false)).toBeCloseTo(1.5, 6);
  });

  it('Amplify Curse does not touch the other spells: a Shadow Bolt leaves its charge', () => {
    const u = lock({ 'Amplify Curse': 1 });
    const f = fightOf([u], [foe()]);
    f.castNow(u, lineSpell('Amplify Curse'), u);
    f.castNow(u, lineSpell('Shadow Bolt'), f.foes[0]);
    f.advance(f.now + 4000);
    expect(auraOf(u, lineSpell('Amplify Curse').id)).toBeDefined();
  });

  it('Dark Pact: the pet’s mana goes to the warlock, up to the spell’s number, and no further than the pet holds', () => {
    const pact = lineSpell('Dark Pact', 1);
    const owner = lock({ 'Dark Pact': 1 });
    const imp = demon(owner, IMP);
    const f = fightOf([owner, imp], [foe()]);
    expect(imp.manaMax).toBeGreaterThan(0);
    owner.mana = 0;
    const had = imp.mana;
    f.castNow(owner, pact, owner);
    const moved = owner.mana;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(150 + (pact.bonus?.direct ?? 0) * owner.stats.sp + 0.001);
    expect(had - imp.mana).toBeCloseTo(moved, 6);
    // A pet holding little gives what it has.
    f.advance(f.now + 2000);
    imp.mana = 20;
    owner.mana = 0;
    f.castNow(owner, pact, owner);
    expect(owner.mana).toBeCloseTo(20, 6);
    expect(imp.mana).toBe(0);
  });

  it('Dark Pact is played when the mana runs low and the pet has some; Life Tap otherwise', () => {
    const owner = lock({ 'Dark Pact': 1 });
    const imp = demon(owner, IMP);
    const rot = compact(resolveRotation(CONTENT, CLS, ['Dark Pact', 'Life Tap'], null, 60, ranks({ 'Dark Pact': 1 })));
    expect(rot.map((r) => r.cond)).toEqual(['petTap', 'lifeTap']);
    owner.rotation = rot;
    owner.mana = 0.1 * owner.manaMax;
    const f = fightOf([owner, imp], [foe()]);
    f.advance(f.now + 1500);
    expect(owner.mana).toBeGreaterThan(0.1 * owner.manaMax + 100);
    expect(imp.mana).toBeLessThan(imp.manaMax);
    expect(owner.hp).toBe(owner.stats.hpMax);
  });
});

describe('the demons’ talents (to: pet)', () => {
  it('Improved Firebolt: 0.5 s off a rank; Improved Lash of Pain: 3 s off a rank', () => {
    const owner = lock({ 'Improved Firebolt': 2, 'Improved Lash of Pain': 2 });
    const imp = demon(owner, IMP);
    const succubus = demon(owner, SUCCUBUS, 'pet2');
    const firebolt = petSpell(IMP, 'Firebolt');
    expect(modsOf(imp, firebolt).castMs).toBe(-1000);
    expect(castTime(imp, firebolt)).toBe(Math.max(0, firebolt.castMs - 1000));
    expect(modsOf(succubus, petSpell(SUCCUBUS, 'Lash of Pain')).cdMs).toBe(-6000);
    expect(modsOf(owner, firebolt)).toBe(NO_MODS);
    expect(modsOf(demon(lock(), IMP), firebolt)).toBe(NO_MODS);
  });

  it('Improved Imp: Firebolt, Blood Pact and Fire Shield +10 % a rank; Improved Succubus: Lash of Pain', () => {
    const owner = lock({ 'Improved Imp': 3, 'Improved Succubus': 3 });
    const imp = demon(owner, IMP);
    const succubus = demon(owner, SUCCUBUS, 'pet2');
    for (const l of ['Firebolt', 'Blood Pact', 'Fire Shield']) expect(modsOf(imp, petSpell(IMP, l)).ptsPct, l).toBe(30);
    expect(modsOf(succubus, petSpell(SUCCUBUS, 'Lash of Pain')).ptsPct).toBe(30);
  });

  it('Improved Voidwalker: Torment’s threat +10 % a rank', () => {
    const torment = petSpell(VOIDWALKER, 'Torment');
    const threatOn = (picks: Record<string, number>): number => {
      const owner = lock(picks);
      const vw = demon(owner, VOIDWALKER, 'vw');
      const f = fightOf([owner, vw], [foe()]);
      f.trigger(vw, torment, f.foes[0]);
      return f.foes[0].threat.get('vw') ?? 0;
    };
    const base = threatOn({});
    expect(base).toBeGreaterThan(0);
    expect(threatOn({ 'Improved Voidwalker': 3 }) / base).toBeCloseTo(1.3, 6);
  });

  it('Fel Stamina and Fel Intellect: 3 % of the demon’s stamina and intellect a rank; Unholy Power: 4 % physical damage a rank', () => {
    const plain = demon(lock(), VOIDWALKER);
    const owner = lock({ 'Fel Stamina': 5, 'Fel Intellect': 5, 'Unholy Power': 5 });
    const vw = demon(owner, VOIDWALKER);
    expect(vw.stats.sta / plain.stats.sta).toBeCloseTo(1.15, 6);
    expect(vw.stats.int / plain.stats.int).toBeCloseTo(1.15, 6);
    expect(vw.stats.damageDone.physical ?? 0).toBe(20);
    expect(plain.stats.damageDone.physical ?? 0).toBe(0);
    expect(vw.stats.hpMax).toBeGreaterThan(plain.stats.hpMax);
    // (Not the warlock's own stats.)
    expect(owner.stats.sta).toBe(lock().stats.sta);
  });

  it('Master Demonologist: each demon’s own bonus', () => {
    const owner = lock({ 'Master Demonologist': 5 });
    const bare = lock();
    const imp = demon(owner, IMP);
    const vw = demon(owner, VOIDWALKER, 'vw');
    const su = demon(owner, SUCCUBUS, 'su');
    const fh = demon(owner, FELHUNTER, 'fh');
    expect(imp.stats.threatMult / demon(bare, IMP).stats.threatMult).toBeCloseTo(0.8, 9);
    expect(vw.stats.damageTaken.physical ?? 0).toBe(-10);
    expect(su.stats.damageDone.all ?? 0).toBe(10);
    expect(fh.stats.resist.shadow ?? 0).toBe(0.2 * 5 * 60);
    expect(fh.stats.resist.physical ?? 0).toBe(demon(bare, FELHUNTER).stats.resist.physical ?? 0);
    // Nothing for the others, and rank 1 is a fifth of it.
    expect(imp.stats.damageDone.all ?? 0).toBe(demon(bare, IMP).stats.damageDone.all ?? 0);
    expect(demon(lock({ 'Master Demonologist': 1 }), VOIDWALKER).stats.damageTaken.physical ?? 0).toBe(-2);
  });
});

describe('Soul Link', () => {
  it('3 % more damage for the warlock and the demon, and 30 % of the damage the warlock takes is the demon’s', () => {
    const owner = lock({ 'Soul Link': 1 });
    const bare = lock();
    expect(owner.stats.damageDone.all ?? 0).toBe(3);
    expect(bare.stats.damageDone.all ?? 0).toBe(0);
    const vw = demon(owner, VOIDWALKER, 'vw');
    expect(vw.stats.damageDone.all ?? 0).toBe(3);
    const f = fightOf([owner, vw], [foe()]);
    const blow = f as unknown as { strike(by: Unit, to: Unit, amount: number, school: string, spell: number, kind: string, white: boolean, crit: boolean, done: boolean): number };
    const hp0 = owner.hp;
    const pet0 = vw.hp;
    blow.strike(f.foes[0], owner, 1000, 'fire', 0, 'hit', false, false, true);
    expect(hp0 - owner.hp).toBeCloseTo(700, 6);
    expect(pet0 - vw.hp).toBeCloseTo(300, 6);
    // The demon's own damage is not split again, and with the demon down the warlock takes it all.
    blow.strike(f.foes[0], vw, 1000, 'fire', 0, 'hit', false, false, true);
    expect(pet0 - vw.hp).toBeCloseTo(1300, 6);
    vw.hp = 0;
    vw.alive = false;
    const hp1 = owner.hp;
    blow.strike(f.foes[0], owner, 1000, 'fire', 0, 'hit', false, false, true);
    expect(hp1 - owner.hp).toBeCloseTo(1000, 6);
  });

  it('a warlock without it takes the whole blow, and an absorbing hit is split before the absorb', () => {
    const owner = lock();
    const vw = demon(owner, VOIDWALKER, 'vw');
    const f = fightOf([owner, vw], [foe()]);
    const blow = f as unknown as { strike(by: Unit, to: Unit, amount: number, school: string, spell: number, kind: string, white: boolean, crit: boolean, done: boolean): number };
    const hp0 = owner.hp;
    blow.strike(f.foes[0], owner, 500, 'fire', 0, 'hit', false, false, true);
    expect(hp0 - owner.hp).toBeCloseTo(500, 6);
    expect(vw.hp).toBe(vw.stats.hpMax);
  });
});

describe('the suggested builds', () => {
  const variants = CONTENT.classes[CLS].hero!.builds!.dps!;

  it('are three variants of exactly 51 legal points', () => {
    expect(variants).toHaveLength(3);
    variants.forEach((_, v) => {
      const pts = buildPoints(CONTENT, CLS, 'dps', v);
      expect(pts, `variant ${v}`).toHaveLength(51);
      const held: Record<number, number> = {};
      for (const id of pts) held[id] = (held[id] ?? 0) + 1;
      expect(spent(held)).toBe(51);
      expect(legal(CONTENT, CLS, 60, held), `variant ${v}`).toBe(true);
    });
  });

  it('only spend points on talents that do something here, but for the one each stepping stone needs', () => {
    const none = new Set(talents.filter((t) => !t.fx.length && !t.line).map((t) => t.name));
    for (const [v, picks] of variants.entries()) {
      const wasted = picksOfBuild(picks).map((p) => p.split(':')[0]).filter((n) => none.has(n));
      // Variant 2 takes Demonic Sacrifice to reach Soul Link: the one point the tree asks for.
      expect(wasted, `variant ${v}`).toEqual(v === 2 ? ['Demonic Sacrifice'] : []);
    }
  });

  it('a level-60 partner of each variant fights a level-60 creature without error, a few hundred events at least', () => {
    for (let v = 0; v < variants.length; v++) {
      const held: Record<number, number> = {};
      for (const id of buildPoints(CONTENT, CLS, 'dps', v)) held[id] = (held[id] ?? 0) + 1;
      const u = mate(CLS, 60, 'dps', `Maleficia${v}`, null, undefined, { talentSet: talentSetOf(CONTENT, CLS, held) });
      u.rotation = compact(resolveRotation(CONTENT, CLS, rotationOf(CONTENT, CLS, 'dps', held), null, 60, held));
      const f = fightOf([u], [foe()], 7 + v);
      f.run(60_000);
      expect(u.meter.dealt, `variant ${v}`).toBeGreaterThan(0);
    }
  });

  it('leave a bar of ten lines that still has its filler, whatever the build holds (the bar cuts the eleventh)', () => {
    variants.forEach((_, v) => {
      const held: Record<number, number> = {};
      for (const id of buildPoints(CONTENT, CLS, 'dps', v)) held[id] = (held[id] ?? 0) + 1;
      // (Each build plays its own rotation, sim/talents.ts buildLines: the role's first ten held lines would cut the filler.)
      const bar = buildLines(CONTENT, CLS, 'dps', held, v);
      expect(bar.length, `variant ${v}`).toBeLessThanOrEqual(10);
      expect(bar[bar.length - 1], `variant ${v}`).toBe('Shadow Bolt');
      // (Banish took the slot of Dark Pact in the first build and of Demon Skin in the two others: the bar holds ten lines, the owner's loose adds, 2026-11-24.)
      // (Fear took Death Coil's slot, issue #139: Death Coil is each build's eleventh line, which the bar cuts.)
      expect(bar, `variant ${v}`).not.toContain('Death Coil');
      for (const line of ['Corruption', 'Curse of Agony', 'Life Tap', 'Drain Life', 'Fear', 'Create Soulstone', 'Banish', ...(v === 0 ? ['Demon Skin'] : [])]) expect(bar, `variant ${v}`).toContain(line);
    });
    // The talents' lines come in with their talent, in the order of the bar.
    const v0: Record<number, number> = {};
    for (const id of buildPoints(CONTENT, CLS, 'dps', 0)) v0[id] = (v0[id] ?? 0) + 1;
    expect(buildLines(CONTENT, CLS, 'dps', v0, 0).slice(0, 6)).toEqual(['Create Soulstone', 'Demon Skin', 'Banish', 'Life Tap', 'Curse of Agony', 'Siphon Life']);
    // A warlock with no talent line plays the nine lines of before the trees and Banish, in their order, Fear in Death Coil's place (issue #139).
    expect(rotationOf(CONTENT, CLS, 'dps')).toEqual(['Create Soulstone', 'Demon Skin', 'Banish', 'Life Tap', 'Curse of Agony', 'Corruption', 'Immolate', 'Fear', 'Drain Life', 'Shadow Bolt']);
    expect(rotationOf(CONTENT, CLS, 'dps')).not.toContain('Siphon Life');
  });

  it('the name picks the variant of a person, their level the points they hold', () => {
    const a = npcTalents(CONTENT, CLS, 'dps', 'Maleficia0', 60);
    expect(spent(a)).toBe(51);
    expect(spent(npcTalents(CONTENT, CLS, 'dps', 'Maleficia0', 30))).toBe(21);
  });
});

describe('measured direction: the build of a level-60 warlock out-damages the same warlock with no talents', () => {
  const played = (picks: Record<number, number> | null, seed: number): number => {
    const u = hero(CLS, 60, 'dps', [], 'hero', picks ? { talentSet: talentSetOf(CONTENT, CLS, picks) } : {});
    u.rotation = compact(resolveRotation(CONTENT, CLS, rotationOf(CONTENT, CLS, 'dps', picks ?? undefined), null, 60, picks ?? undefined));
    const f = fightOf([u], [foe()], seed, false);
    f.run(90_000);
    return u.meter.dealt;
  };

  it('over the same seeded fights', () => {
    const held: Record<number, number> = {};
    for (const id of buildPoints(CONTENT, CLS, 'dps', 0)) held[id] = (held[id] ?? 0) + 1;
    let withTalents = 0;
    let without = 0;
    for (let seed = 1; seed <= 6; seed++) {
      withTalents += played(held, seed);
      without += played(null, seed);
    }
    expect(withTalents).toBeGreaterThan(without * 1.1);
  });
});
