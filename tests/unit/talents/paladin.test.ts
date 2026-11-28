import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import type { SpellDef } from '../../../src/content/types.ts';
import { compact, creatureUnit, newFight, recompute, resolveRotation, type Fight, type Unit } from '../../../src/sim/combat/index.ts';
import { critChance } from '../../../src/sim/combat/table.ts';
import { highestKnown } from '../../../src/sim/combat/spells.ts';
import { compileTalents, modsOf, talentSetOf } from '../../../src/sim/combat/mods.ts';
import { SCRIPTS } from '../../../src/sim/combat/talent-scripts/index.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { buildPoints, legal, npcTalents, pointsAt } from '../../../src/sim/talents.ts';
import type { Role } from '../../../src/sim/types.ts';
import { CONTENT } from '../helpers/content.ts';
import { dummy, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentsByName } from '../helpers/talents.ts';

/*
 * The paladin's talents (issue #1, the paladin lane), on the real world: every talent compiles at every rank, each hand-written effect does what
 * Classic says (src/sim/combat/talent-scripts/paladin.ts, tools/import-cmangos/talents/Paladin.json), the three active talents are castable with the
 * talent and absent without, the suggested builds are legal, and a talented paladin of each role beats the same paladin with no talents.
 */

const CLS = 'Paladin';
const TALENTS = Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === CLS);
const named = (name: string) => {
  const t = TALENTS.find((x) => x.name === name);
  if (!t) throw new Error(`no paladin talent ${name}`);
  return t;
};
const ranksOf = (o: Record<string, number>) => talentsByName(CLS, o);

/** A paladin of a level with talents (by name) and a bar of lines (the talents' lines count: the rotation is resolved with the ranks). */
function paladin(level: number, role: Role, o: Record<string, number>, lines?: string[], id = 'hero'): Unit {
  const ranks = ranksOf(o);
  const u = hero(CLS, level, role, [], id, { talentSet: talentSetOf(CONTENT, CLS, ranks) });
  u.rotation = compact(resolveRotation(CONTENT, CLS, lines ?? CONTENT.classes[CLS].hero!.rotations![role]!, null, level, ranks));
  return u;
}

const fightOf = (party: Unit[], foes: Unit[], seed = 1): Fight => newFight({ content: CONTENT, rng: new Rng(seed), party, foes, log: true, logMax: 1_000_000 });
const strikes = (f: Fight, by: string, spellId: number) => f.log.filter((r) => r.by === by && r.spell === spellId && r.kind !== 'cast');

describe('the paladin’s talents: the world', () => {
  it('every talent compiles at every rank, alone', () => {
    expect(TALENTS).toHaveLength(44);
    for (const t of TALENTS) {
      for (let r = 1; r <= t.ranks.length; r++) expect(() => compileTalents(CONTENT, CLS, { [t.id]: r }), `${t.name} rank ${r}`).not.toThrow();
    }
  });

  it('leave nothing pending: every effect is a stat, a modifier, a proc, a script or a reason', () => {
    for (const t of TALENTS) {
      expect(t.fx.length || t.none?.length || t.line, t.name).toBeTruthy();
    }
    const pending = TALENTS.filter((t) => t.none?.includes('other') && !t.fx.length);
    expect(pending.map((t) => t.name)).toEqual([]);
  });

  it('validate clean, with builds of 51 points that replay legally', () => {
    expect(validateContent(CONTENT)).toEqual([]);
    for (const role of CONTENT.classes[CLS].hero!.roles as Role[]) {
      const variants = CONTENT.classes[CLS].hero!.builds![role]!;
      expect(variants.length).toBeGreaterThanOrEqual(1);
      variants.forEach((_v, i) => {
        const points = buildPoints(CONTENT, CLS, role, i);
        expect(points).toHaveLength(51);
        const ranks: Record<number, number> = {};
        for (const id of points) ranks[id] = (ranks[id] ?? 0) + 1;
        expect(legal(CONTENT, CLS, 60, ranks), `${role} ${i}`).toBe(true);
      });
    }
  });

  it('a level 60 partner of each role fights with variant 0 and its rotation', () => {
    for (const role of ['tank', 'heal', 'dps'] as Role[]) {
      const ranks = npcTalents(CONTENT, CLS, role, 'Test', 60);
      expect(Object.keys(ranks).length).toBeGreaterThan(8);
      const u = mate(CLS, 60, role, 'Test', null, undefined, { talentSet: talentSetOf(CONTENT, CLS, ranks) });
      u.rotation = compact(resolveRotation(CONTENT, CLS, CONTENT.classes[CLS].hero!.rotations![role]!, null, 60, ranks));
      expect(u.rotation.length).toBeGreaterThan(5);
      const f = fightOf([u], [creatureUnit(CONTENT, plainCreature(58), 58, { id: 'foe' })], 3);
      expect(() => f.run(60_000)).not.toThrow();
    }
  });
});

describe('the automatic classifications', () => {
  it('Improved Seal of Righteousness and Improved Seal of the Crusader reach the judgements of their seals', () => {
    const mods = (name: string) => named(name).fx.filter((f) => f.k === 'mod');
    const judge = (name: string) => Object.values(CONTENT.spells).find((s) => s.name === name && s.family === 10)!;
    const isr = mods('Improved Seal of Righteousness')[0];
    const jor = Object.values(CONTENT.spells).find((s) => s.name === 'Judgement of Righteousness')!;
    expect(isr.k === 'mod' && (BigInt(jor.familyFlags) & BigInt(isr.mask)) !== 0n).toBe(true);
    const jotc = judge('Judgement of the Crusader');
    const isc = mods('Improved Seal of the Crusader')[1];
    expect(isc.k === 'mod' && (BigInt(jotc.familyFlags) & BigInt(isc.mask)) !== 0n).toBe(true);
    // The judgement spell of Righteousness takes the talent's percent.
    const u = paladin(60, 'dps', { 'Improved Seal of Righteousness': 5 });
    expect(modsOf(u, jor).ptsPct).toBe(15);
  });
});

describe('the scripts', () => {
  it('Anticipation: 2 points of defense a rank', () => {
    const base = hero(CLS, 60, 'tank');
    for (const rank of [1, 3, 5]) expect(paladin(60, 'tank', { Anticipation: rank }).stats.defense - base.stats.defense).toBe(2 * rank);
  });

  it('Shield Specialization: 10 percent more block value a rank', () => {
    const u = paladin(60, 'tank', { Redoubt: 5, 'Shield Specialization': 3 });
    const was = u.stats.blockValue;
    u.base.blockValue = 100;
    u.dirty = true;
    recompute(u);
    expect(u.stats.blockValue).toBeCloseTo(130, 6);
    expect(was).toBeGreaterThanOrEqual(0);
    const plain = paladin(60, 'tank', {});
    plain.base.blockValue = 100;
    plain.dirty = true;
    recompute(plain);
    expect(plain.stats.blockValue).toBe(100);
  });

  it('Eye for an Eye: a share of a critical spell’s damage goes back at its caster, never more than half the paladin’s life', () => {
    const u = paladin(60, 'tank', { 'Eye for an Eye': 2 });
    const foe = dummy(60, { hp: 1e6, id: 'foe' });
    const f = fightOf([u], [foe]);
    const bolt: SpellDef = { ...rankOf(CLS, 'Judgement'), dmgClass: 'magic' };
    const hurt = (blow: number, spell: SpellDef, crit: boolean) => {
      foe.hp = 1e6;
      f.lastBlow = blow;
      f.fire(u, foe, 'hitTaken', spell, crit);
      return 1e6 - foe.hp;
    };
    expect(hurt(1000, bolt, true)).toBeCloseTo(300, 6);
    expect(hurt(1000, bolt, false)).toBe(0);
    expect(hurt(1000, { ...bolt, dmgClass: 'melee' }, true)).toBe(0);
    expect(hurt(1e9, bolt, true)).toBeCloseTo(u.stats.hpMax / 2, 6);
    const one = paladin(60, 'tank', { 'Eye for an Eye': 1 });
    const f1 = fightOf([one], [foe]);
    foe.hp = 1e6;
    f1.lastBlow = 1000;
    f1.fire(one, foe, 'hitTaken', bolt, true);
    expect(1e6 - foe.hp).toBeCloseTo(150, 6);
  });

  it('Illumination: a critical heal gives back the spell’s base cost at the talent’s chance', () => {
    const holyLight = rankOf(CLS, 'Holy Light', 6);
    const shock = rankOf(CLS, 'Holy Shock', 1);
    const shockHeal = CONTENT.spells[(shock.effects[1] as { spell: number }).spell];
    const chance = (rank: number, spell: SpellDef, crit = true) => {
      const u = paladin(60, 'heal', { Illumination: rank });
      const f = fightOf([u], [dummy(60)], 5);
      let got = 0;
      const trials = 3000;
      for (let i = 0; i < trials; i++) {
        u.mana = 0;
        f.fire(u, u, crit ? 'healCrit' : 'hitTaken', spell, true);
        if (u.mana > 0) {
          got++;
          expect(u.mana).toBe(Math.min(u.manaMax, holyLight === spell ? holyLight.cost : shock.cost));
        }
      }
      return got / trials;
    };
    expect(chance(1, holyLight)).toBeGreaterThan(0.16);
    expect(chance(1, holyLight)).toBeLessThan(0.24);
    expect(chance(5, holyLight)).toBe(1);
    // Holy Shock's heal is a spell of its own with no cost: the dummy's is the one given back.
    expect(chance(5, shockHeal)).toBe(1);
    // Not for a spell outside the talent's mask (Lay on Hands), nor a heal that did not crit.
    expect(chance(5, rankOf(CLS, 'Lay on Hands'))).toBe(0);
    expect(chance(5, holyLight, false)).toBe(0);
  });

  it('Vengeance: a critical blow of any kind lays the buff of its rank, a critical heal does not', () => {
    const buff = (ev: 'meleeHit' | 'rangedHit' | 'spellHit' | 'healCrit', crit: boolean, rank = 1) => {
      const u = paladin(60, 'dps', { Vengeance: rank });
      const foe = dummy(60, { id: 'foe' });
      const f = fightOf([u], [foe]);
      recompute(u);
      const was = u.stats.damageDone.physical ?? 0;
      f.fire(u, foe, ev, undefined, crit);
      recompute(u);
      return { d: (u.stats.damageDone.physical ?? 0) - was, holy: u.stats.damageDone.holy ?? 0 };
    };
    for (const ev of ['meleeHit', 'rangedHit', 'spellHit'] as const) {
      expect(buff(ev, true).d, ev).toBe(3);
      expect(buff(ev, false).d, `${ev} without a crit`).toBe(0);
    }
    expect(buff('meleeHit', true, 5).d).toBe(15);
    expect(buff('meleeHit', true, 5).holy).toBe(15);
    expect(buff('healCrit', true).d).toBe(0);
  });

  it('Seal of Command: about 7 procs a minute of 70 percent of the weapon, 3 s apart at least; Judgement of Command halves unless stunned', () => {
    const lines = ['Seal of Command'];
    const u = paladin(60, 'dps', { 'Seal of Command': 1 }, lines);
    u.autoMelee = true;
    const f = fightOf([u], [dummy(60, { hp: 1e9, id: 'foe' })], 8);
    f.run(300_000);
    const procSpell = CONTENT.spells[20424];
    expect(procSpell.effects).toEqual([{ kind: 'weapon', pct: 70 }]);
    const procs = strikes(f, 'hero', 20424).filter((r) => r.kind !== 'fade');
    expect(procs.length).toBeGreaterThan(20);
    expect(procs.length).toBeLessThan(50);
    for (let i = 1; i < procs.length; i++) expect(procs[i].t - procs[i - 1].t).toBeGreaterThanOrEqual(3000);
    // The Judgement.
    const joc = CONTENT.spells[20467];
    const hit = (stunned: boolean) => {
      const v = SCRIPTS['paladin.sealOfCommand'].onDamage!;
      const to = dummy(60);
      if (stunned) to.auras.push({ kind: 'stun' } as never);
      return v(u, to, joc, 7, 0);
    };
    expect(hit(false)).toBe(0.5);
    expect(hit(true)).toBe(1);
    expect(SCRIPTS['paladin.sealOfCommand'].onDamage!(u, dummy(60), CONTENT.spells[20280], 7, 0)).toBe(1);
  });
});

describe('the active talents', () => {
  it('are lines a paladin knows with the talent and not without', () => {
    for (const [talent, line] of [['Divine Favor', 'Divine Favor'], ['Holy Shock', 'Holy Shock'], ['Seal of Command', 'Seal of Command'], ['Consecration', 'Consecration'], ['Holy Shield', 'Holy Shield']] as const) {
      expect(highestKnown(CONTENT, CLS, line, null, 60, ranksOf({ [talent]: 1 }))?.name, talent).toBe(line);
      expect(highestKnown(CONTENT, CLS, line, null, 60, {}), `${talent} without`).toBeNull();
    }
  });

  it('Divine Favor: the next Holy Light, Flash of Light or Holy Shock crits for sure, and only that one', () => {
    const u = paladin(60, 'heal', { 'Divine Favor': 1 });
    u.rotation = [];
    const ally = hero('Guerrier', 60, 'tank', [], 'ally');
    const f = fightOf([u, ally], [dummy(60)]);
    const light = rankOf(CLS, 'Holy Light', 6);
    const wrath = rankOf(CLS, 'Hammer of Wrath');
    const base = critChance(u, light);
    f.castNow(u, rankOf(CLS, 'Divine Favor'), u);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(true);
    expect(critChance(u, light)).toBeGreaterThanOrEqual(100);
    expect(critChance(u, rankOf(CLS, 'Holy Shock', 1))).toBeGreaterThanOrEqual(100);
    expect(critChance(u, wrath)).toBeLessThan(100);
    ally.hp = 1;
    f.castNow(u, light, ally);
    f.advance(f.now + 4000);
    const heals = f.log.filter((r) => r.by === 'hero' && r.spell === light.id && (r.kind === 'heal'));
    expect(heals.length).toBeGreaterThan(0);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    expect(critChance(u, light)).toBe(base);
  });

  it('Holy Shock: damages a foe, heals a friend, by whom it is aimed at', () => {
    const u = paladin(60, 'dps', {});
    const ally = hero('Guerrier', 60, 'tank', [], 'ally');
    const foe = dummy(60, { hp: 1e6, id: 'foe' });
    const f = fightOf([u, ally], [foe], 2);
    const shock = rankOf(CLS, 'Holy Shock', 3);
    const [hurt, heal] = shock.effects.map((e) => (e as { spell: number }).spell);
    expect(shock.effects.map((e) => (e as { when: string }).when)).toEqual(['enemy', 'ally']);
    for (let i = 0; i < 20 && !strikes(f, 'hero', hurt).length; i++) f.castNow(u, shock, foe);
    expect(strikes(f, 'hero', hurt).length).toBeGreaterThan(0);
    expect(f.log.filter((r) => r.spell === heal)).toHaveLength(0);
    ally.hp = 10;
    f.castNow(u, shock, ally);
    expect(f.log.filter((r) => r.spell === heal && r.kind === 'heal' && r.to === 'ally').length).toBe(1);
    expect(ally.hp).toBeGreaterThan(300);
    // The rotation: a healer aims it at the friend who needs it, anyone else at the foe.
    const healer = paladin(60, 'heal', { 'Holy Shock': 1 }, ['Holy Shock']);
    const ff = fightOf([healer, ally], [dummy(60)]);
    ally.hp = 100;
    ff.advance(1000);
    expect(ff.log.some((r) => r.by === 'hero' && r.spell === heal)).toBe(true);
  });

  it('Seal of Command: a seal with Classic’s five ranks and a judgement of its own', () => {
    const l = CONTENT.classSpells[CLS].lines.find((x) => x.line === 'Seal of Command')!;
    expect(l.ranks.map((r) => r.id)).toEqual([20375, 20915, 20918, 20919, 20920]);
    expect(l.talent).toBe(named('Seal of Command').id);
    expect(CONTENT.spells[20375].judgementSpell).toBe(20467);
    expect(CONTENT.spells[20920].judgementSpell).toBe(20966);
    // Judgement spends it for the damage spell.
    const u = paladin(60, 'dps', { 'Seal of Command': 1 }, ['Seal of Command', 'Judgement']);
    const foe = dummy(60, { hp: 1e9, id: 'foe' });
    const f = fightOf([u], [foe], 4);
    f.run(20_000);
    expect(strikes(f, 'hero', 20966).length).toBeGreaterThan(0);
  });
});

describe('talents against none', () => {
  /** A level 60 paladin of a role with variant 0 of its build against the same with nothing, over several seeds. */
  const run = (role: Role, talented: boolean, seed: number) => {
    const ranks = talented ? Object.fromEntries(buildPoints(CONTENT, CLS, role, 0).slice(0, pointsAt(CONTENT, 60)).map((id, _i, all) => [id, all.filter((x) => x === id).length])) : {};
    const lines = CONTENT.classes[CLS].hero!.rotations![role]!;
    const u = hero(CLS, 60, role, [], 'hero', { talentSet: talentSetOf(CONTENT, CLS, ranks) });
    u.rotation = compact(resolveRotation(CONTENT, CLS, lines, null, 60, ranks));
    u.autoMelee = true;
    const foe = role === 'dps' ? dummy(60, { hp: 1e9, armor: 3000, id: 'foe' }) : dummy(60, { hp: 1e9, armor: 3000, dmg: [300, 500], id: 'foe' });
    const ally = hero('Guerrier', 60, 'tank', [], 'ally');
    ally.hp = Math.round(ally.stats.hpMax * 0.5);
    const party = role === 'tank' ? [u] : role === 'heal' ? [u, ally] : [u];
    const f = fightOf(party, [foe], seed);
    if (role === 'heal') ally.base.hpMax = 1e7;
    if (role === 'tank') u.hp = u.stats.hpMax;
    f.run(60_000);
    return { dealt: u.meter.dealt, healed: u.meter.healed, taken: u.meter.taken };
  };
  const total = (role: Role, talented: boolean, k: 'dealt' | 'healed' | 'taken') => [1, 2, 3, 4].reduce((s, seed) => s + run(role, talented, seed)[k], 0);

  it('a dps deals more damage', () => {
    expect(total('dps', true, 'dealt')).toBeGreaterThan(total('dps', false, 'dealt'));
  });

  it('a tank takes less damage', () => {
    expect(total('tank', true, 'taken')).toBeLessThan(total('tank', false, 'taken'));
  });

  it('a healer heals more', () => {
    expect(total('heal', true, 'healed')).toBeGreaterThan(total('heal', false, 'healed'));
  });
});

describe('the reach of Improved Seal of the Crusader (issue #128)', () => {
  const crusader = (held: Record<string, number>) => {
    const u = paladin(60, 'dps', held, ['Seal of the Crusader', 'Judgement']);
    const foe = dummy(60, { hp: 1e9, armor: 0, id: 'foe' });
    const f = fightOf([u], [foe], 3);
    f.run(8000);
    return { u, foe, f };
  };

  it('Judgement of the Crusader can be cast: the seal is the aura of the spell that names its judgement, whatever it holds', () => {
    const { u, foe, f } = crusader({});
    const soc = highestKnown(CONTENT, CLS, 'Seal of the Crusader', null, 60)!;
    expect(soc.effects.some((e) => e.kind === 'aura' && e.aura === 'procDamage')).toBe(false);
    expect(soc.judgementSpell).toBeTruthy();
    const jotc = CONTENT.spells[soc.judgementSpell!];
    // The judgement went out (a cast of Judgement, the seal faded with both its auras, the debuff on the foe) and the seal was laid again.
    expect(f.log.some((r) => r.by === 'hero' && r.kind === 'fade' && r.spell === soc.id)).toBe(true);
    expect(foe.auras.some((a) => a.id === jotc.id)).toBe(true);
    expect(u.auras.filter((a) => a.id === soc.id).length).toBeGreaterThan(0);
  });

  it('its second modifier raises the holy damage the foe takes, by the percent of the rank', () => {
    const amount = (held: Record<string, number>) => crusader(held).foe.auras.find((a) => CONTENT.spells[a.id]?.name === 'Judgement of the Crusader')!.amount;
    const bare = amount({});
    expect(bare).toBeGreaterThan(0);
    for (const r of [1, 2, 3]) expect(amount({ 'Improved Seal of the Crusader': r })).toBeCloseTo(bare * (1 + 0.05 * r), 6);
  });

  it('the modifier’s mask also meets the shaman’s Healing Way (a family number the dump gives it: the paladin’s), which no paladin ever casts', () => {
    const isc = named('Improved Seal of the Crusader').fx[1];
    expect(isc.k === 'mod' && isc.fam === 10).toBe(true);
    const hits = Object.values(CONTENT.spells).filter((s) => isc.k === 'mod' && s.family === isc.fam && (BigInt(s.familyFlags) & BigInt(isc.mask)) !== 0n);
    expect(new Set(hits.map((s) => s.name))).toEqual(new Set(['Judgement of the Crusader', 'Healing Way']));
    // (None of the paladin's lines is Healing Way, and the shaman holds no modifier of family 10.)
    expect(CONTENT.classSpells.Paladin.lines.some((l) => l.ranks.some((r) => CONTENT.spells[r.id].name === 'Healing Way'))).toBe(false);
    for (const t of Object.values(CONTENT.talents).filter((x) => CONTENT.talentTabs.find((b) => b.id === x.tab)?.cls === 'Chaman')) {
      expect(t.fx.filter((f) => f.k === 'mod' && f.fam === 10), t.name).toEqual([]);
    }
  });
});
