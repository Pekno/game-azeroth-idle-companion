import { describe, expect, it } from 'vitest';
import { applyForm, canCast, passivesFor, recompute, type Aura, type Unit } from '../../src/sim/combat/index.ts';
import { atRange, closed } from '../../src/sim/combat/range.ts';
import { formAllowsSpell, FORM_BITS, formSpellIds } from '../../src/sim/combat/spells.ts';
import { CONTENT, game } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, rankOf } from './helpers/combat.ts';
import { enemyUnits } from '../../src/sim/combat-party.ts';
import type { PvpEnemy } from '../../src/sim/pvp.ts';
import { talentSetByName } from './helpers/talents.ts';
import { beastOfRole } from '../../src/sim/posture.ts';
import { npcTalents } from '../../src/sim/talents.ts';

/*
 * Moonkin Form and the shapeshift casting rules (CMaNGOS SpellMgr.cpp GetErrorAtShapeshiftedCast): a spell's StancesNot refuses a form, a spell with
 * stances needs one but for those cast out of any form (`unshifted`), the form's passive (the shapeshift effect's `passives`: the unit's `formAuras`) and
 * its aura (the spell it triggers) are laid on the shift, the +360 % is a percent of the items' armor only, and a Moonkin stands at range.
 */

const C = 'Druide';
const line = (name: string) => rankOf(C, name);
type Inner = { shift(u: Unit, form: string): void; fall(u: Unit, by: null): void };

/** A level-60 druid of the damage role with no talent (so no Leader of the Pack) and no bar (it casts only what a test tells it to), in the form given (`none`: out of it). */
const druid = (form: 'none' | 'moonkin' | 'cat' | 'bear'): Unit => {
  const u = hero(C, 60, 'dps', undefined, 'hero', { talentSet: talentSetByName(C, {}) });
  applyForm(u, 'none');
  u.posture = undefined;
  u.power = 'mana';
  u.rotation = [];
  if (form !== 'none') applyForm(u, form, passivesFor(CONTENT, form, 60));
  return u;
};

describe('the shapeshift casting rules', () => {
  it('Moonkin Form has its bit, and the spells it refuses carry it in StancesNot', () => {
    expect(FORM_BITS.moonkin).toBe(1 << 30);
    for (const name of ['Healing Touch', 'Rejuvenation', 'Regrowth', 'Insect Swarm', 'Innervate', 'Mark of the Wild', 'Tranquility', 'Swiftmend']) {
      expect(line(name).stancesNot! & (1 << 30), name).not.toBe(0);
    }
  });

  it('Wrath, Starfire, Moonfire, Faerie Fire, Thorns, Nature\'s Grasp and Omen of Clarity are cast out of any form and in Moonkin Form', () => {
    for (const name of ['Wrath', 'Starfire', 'Moonfire', 'Faerie Fire', 'Thorns', 'Nature\'s Grasp', 'Omen of Clarity']) {
      const s = line(name);
      expect(formAllowsSpell('none', s), `${name} out of form`).toBe(true);
      expect(formAllowsSpell('moonkin', s), `${name} in Moonkin`).toBe(true);
    }
    const wrath = line('Wrath');
    expect(wrath.stances & (1 << 30)).not.toBe(0);
    // A beast form still refuses them.
    expect(formAllowsSpell('cat', wrath)).toBe(false);
    expect(formAllowsSpell('bear', wrath)).toBe(false);
  });

  it('a heal, Insect Swarm or Innervate is refused in Moonkin Form and cast out of it; a Wrath is cast in both', () => {
    const f = fightOf([druid('moonkin')], [dummy(60)]);
    const moon = f.party[0];
    for (const name of ['Healing Touch', 'Insect Swarm', 'Innervate']) {
      expect(formAllowsSpell('moonkin', line(name)), name).toBe(false);
      expect(canCast(moon, line(name), f), name).toBe(false);
      expect(formAllowsSpell('none', line(name)), name).toBe(true);
    }
    expect(canCast(moon, line('Wrath'), f)).toBe(true);
    const out = fightOf([druid('none')], [dummy(60)]);
    expect(canCast(out.party[0], line('Wrath'), out)).toBe(true);
    expect(canCast(out.party[0], line('Healing Touch'), out)).toBe(true);
    // The beast forms keep refusing the stance-less spells and take their own.
    expect(formAllowsSpell('cat', line('Healing Touch'))).toBe(false);
    expect(formAllowsSpell('cat', line('Claw'))).toBe(true);
    expect(formAllowsSpell('moonkin', line('Claw'))).toBe(false);
  });

  it('a Moonkin keeps its mana and stands at range', () => {
    const d = druid('moonkin');
    expect(d.power).toBe('mana');
    expect(d.manaMax).toBeGreaterThan(0);
    const f = fightOf([d], [dummy(60)]);
    expect(atRange(f, d)).toBe(true);
    expect(d.autoMelee).toBe(false);
    applyForm(d, 'cat');
    expect(atRange(f, d)).toBe(false);
    expect(d.autoMelee).toBe(true);
    expect(closed(f, d)).toBe(false);
  });

  it('a Balance druid of the NPCs (a partner, an enemy player) takes Moonkin Form, and its aura is laid at the pull', () => {
    const g = game(1, { cls: 'Guerrier', race: 'humain', level: 60 });
    const names = ['Aelwyn', 'Brynn', 'Caelith', 'Dorn', 'Elowen', 'Fenra', 'Garrick', 'Hale', 'Isolde', 'Jorun', 'Kiri', 'Lysa'];
    const enemies = names.map((name) => ({ name, cls: C, race: 'tauren', role: 'dps', level: 60 }) as PvpEnemy);
    const druids = enemyUnits(g, enemies).filter((u) => u.cls === C);
    const forms = new Set(druids.map((u) => u.form));
    expect(forms.has('moonkin')).toBe(true);
    const balance = druids.find((u) => u.form === 'moonkin')!;
    expect(balance.autoMelee).toBe(false);
    expect(balance.power).toBe('mana');
    const f = fightOf([hero('Guerrier', 60, 'tank')], [balance, dummy(60)]);
    expect(balance.formAuras?.some((a: Aura) => a.id === 24905)).toBe(true);
    expect(f.foes.every((x) => x.auras.some((a: Aura) => a.id === 24907 && a.by === balance.id))).toBe(true);
    // The renderer and the power bar read the same form: such a druid is drawn as a Moonkin and keeps mana.
    const shapes = names.map((name) => beastOfRole(CONTENT, C, 'dps', 60, npcTalents(CONTENT, C, 'dps', name, 60)));
    expect(shapes).toContain('moonkin');
    expect(shapes.filter((s) => s === 'moonkin').length).toBe(druids.filter((u) => u.form === 'moonkin').length);
  });
});

describe('the form\'s passives and aura', () => {
  it('the form names its passive (the shapeshift effect\'s) and lists the spell it triggers', () => {
    expect(passivesFor(CONTENT, 'moonkin', 60)?.map((p) => p.id)).toEqual([24905]);
    expect(formSpellIds(CONTENT, 'moonkin')).toEqual([24907]);
    expect(formSpellIds(CONTENT, 'cat')).toEqual([]);
  });

  it('a Moonkin at the pull has its passive on itself and its aura on the party; both go when it leaves the form', () => {
    const d = druid('moonkin');
    const w = mate('Guerrier', 60, 'dps', 'Ally');
    const before = w.stats.spellCrit;
    const f = fightOf([d, w], [dummy(60, { hp: 1e9 })]);
    expect(d.formAuras?.some((a: Aura) => a.id === 24905 && a.by === d.id)).toBe(true);
    expect(w.auras.filter((a: Aura) => a.id === 24907 && a.by === d.id)).toHaveLength(1);
    expect(d.auras.filter((a: Aura) => a.id === 24907)).toHaveLength(1);
    recompute(w);
    expect(w.stats.spellCrit - before).toBeCloseTo(3, 9);
    f.castNow(d, line('Cat Form'), d);
    expect(d.form).toBe('cat');
    expect(w.auras.some((a: Aura) => a.id === 24907)).toBe(false);
    expect(d.auras.some((a: Aura) => a.id === 24907)).toBe(false);
    expect(d.formAuras?.some((a: Aura) => a.id === 24905) ?? false).toBe(false);
    recompute(w);
    expect(w.stats.spellCrit).toBeCloseTo(before, 9);
  });

  it('casting Moonkin Form lays them once, leaving the form (a Rebirth\'s cast) takes them off and the form back lays them again', () => {
    const d = druid('none');
    const w = mate('Guerrier', 60, 'dps', 'Ally');
    const f = fightOf([d, w], [dummy(60, { hp: 1e9 })]);
    expect(w.auras.some((a: Aura) => a.id === 24907)).toBe(false);
    f.castNow(d, line('Moonkin Form'), d);
    expect(d.form).toBe('moonkin');
    expect(w.auras.filter((a: Aura) => a.id === 24907)).toHaveLength(1);
    expect(d.formAuras?.filter((a: Aura) => a.id === 24905)).toHaveLength(1);
    (f as unknown as Inner).shift(d, 'none');
    expect(w.auras.some((a: Aura) => a.id === 24907)).toBe(false);
    expect(d.formAuras?.some((a: Aura) => a.id === 24905) ?? false).toBe(false);
    (f as unknown as Inner).shift(d, 'moonkin');
    expect(w.auras.filter((a: Aura) => a.id === 24907)).toHaveLength(1);
    // (The form back has its passive again: the unit remembers the form's, stats.ts applyForm.)
    expect(d.formAuras?.filter((a: Aura) => a.id === 24905)).toHaveLength(1);
  });

  it('the aura of a fallen Moonkin leaves the party', () => {
    const d = druid('moonkin');
    const w = mate('Guerrier', 60, 'dps', 'Ally');
    const f = fightOf([d, w], [dummy(60, { hp: 1e9 })]);
    expect(w.auras.some((a: Aura) => a.id === 24907)).toBe(true);
    (f as unknown as Inner).fall(d, null);
    expect(w.auras.some((a: Aura) => a.id === 24907)).toBe(false);
  });
});

describe('the armor percent of the base', () => {
  it('Moonkin Form\'s +360 % is a percent of the items\' armor, before Agility\'s 2 a point', () => {
    // (A partner wears generated items: the base armor is theirs plus Agility's.)
    const plain = mate(C, 60, 'dps', 'Armored');
    applyForm(plain, 'none');
    const items = plain.base.itemArmor;
    expect(items).toBeGreaterThan(500);
    expect(Math.abs(plain.base.armor - Math.round(plain.base.agi * 2) - items)).toBeLessThan(1);
    const moon = mate(C, 60, 'dps', 'Armored');
    applyForm(moon, 'moonkin', passivesFor(CONTENT, 'moonkin', 60));
    // (Both in a fight: the group's buffs are on, Mark of the Wild's flat armor with them.)
    const flat = fightOf([plain], [dummy(60)]).party[0].stats.armor;
    const f = fightOf([moon], [dummy(60)]);
    expect(f.party[0].stats.armor).toBeCloseTo(flat + items * 3.6, 6);
  });

  it('a percent of the total (armorPct) still multiplies everything', () => {
    const u = druid('none');
    const base = u.stats.armor;
    u.auras.push({ id: 1, spell: line('Wrath'), effect: 0, kind: 'armorPct', amount: 10, stacks: 1, until: Infinity, by: 'x', school: 'physical' } as unknown as Aura);
    u.dirty = true;
    recompute(u);
    expect(u.stats.armor).toBeCloseTo(base * 1.1, 6);
  });
});
