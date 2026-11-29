import { describe, expect, it } from 'vitest';
import type { CreatureDef } from '../../src/content/types.ts';
import type { Fight, Unit } from '../../src/sim/combat/index.ts';
import type { SpellDef } from '../../src/content/types.ts';
import { mate, rankOf } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { boss, cast, castTimes, contentWith, fightIn, inert, spell, strike } from './helpers/area.ts';

/*
 * A root holds a unit where it stands (range.ts rooted / meleeReach): it does not walk, its blows land only on a unit already at it, and its
 * spells go on. On synthetic creatures over the real world.
 */

const BLOWS = new Set(['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance', 'crush']);
const ROOT_END = 8000;

const rootOn = (u: Unit, until = ROOT_END): void => {
  const s = spell([], { school: 'physical' });
  u.auras.push({ id: 9998, kind: 'root', key: 'root', by: 'x', target: u.id, until, amount: 0, school: 'physical', stacks: 1, spell: s, effect: 0 });
};

const whites = (f: Fight, by: string, from = 0, to = Infinity): number[] =>
  f.log.filter((r) => r.by === by && r.spell === 0 && BLOWS.has(r.kind) && r.t >= from && r.t < to).map((r) => r.t);

const walker = (over: Partial<CreatureDef> = {}): Unit => boss(null, { dmg: [5, 5], ...over });

describe('a rooted unit holds where it stands', () => {
  it('a melee monster rooted does not hit a caster at range, and hits it once the root ends', () => {
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const b = walker();
    const f = fightIn(contentWith(), [inert(mage)], [b], 3);
    rootOn(b);
    f.advance(ROOT_END + 6000);
    expect(whites(f, 'boss', 0, ROOT_END)).toEqual([]);
    expect(whites(f, 'boss', ROOT_END).length).toBeGreaterThan(0);
  });

  it('a rooted melee monster still hits the tank that holds it', () => {
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const b = walker();
    const f = fightIn(contentWith(), [tank], [b], 3);
    rootOn(b);
    f.advance(ROOT_END - 1000);
    expect(whites(f, 'boss', 0, ROOT_END).length).toBeGreaterThan(0);
  });

  it('a rooted ranged creature stays at range and keeps casting at its victim', () => {
    const s = spell([strike(undefined, [1, 1])]);
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const b = boss([cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], { mana: [1e6, 1e6], dmg: [5, 5], ranged: { main: [s.id], chase: 25 } });
    const f = fightIn(contentWith(s), [tank], [b], 3);
    rootOn(b, 20_000);
    f.advance(12_000);
    expect(b.mode).toBe('ranged');
    expect(whites(f, 'boss')).toEqual([]);
    expect(castTimes(f, 'boss', s.id).filter((t) => t > 6000).length).toBeGreaterThan(3);
    f.advance(30_000);
    expect(b.mode).toBe('melee');
  });

  it('a rooted party melee unit still hits the foe the tank holds (it stood at it), during the root', () => {
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const rogue = mate('Voleur', 60, 'dps', 'Rogue');
    const b = walker({ dmg: [0, 0] });
    const f = fightIn(contentWith(), [tank, rogue], [b], 3);
    rootOn(rogue);
    f.advance(ROOT_END - 1000);
    expect(b.target).toBe(tank.id);
    expect(whites(f, 'Rogue', 0, ROOT_END).length).toBeGreaterThan(0);
  });

  it('a rooted party melee unit does not hit a foe in ranged mode', () => {
    const s = spell([strike(undefined, [1, 1])]);
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const rogue = mate('Voleur', 60, 'dps', 'Rogue');
    const b = boss([cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], { mana: [1e6, 1e6], dmg: [5, 5], ranged: { main: [s.id], chase: 25 } });
    const f = fightIn(contentWith(s), [inert(mage), rogue], [b], 3);
    rootOn(rogue, 20_000);
    f.advance(12_000);
    expect(b.mode).toBe('ranged');
    expect(whites(f, 'Rogue')).toEqual([]);
  });

  it('a rooted party melee unit does not hit a foe that has not closed on its caster yet, and does once it has', () => {
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const rogue = mate('Voleur', 60, 'dps', 'Rogue');
    const b = walker({ dmg: [0, 0] });
    const f = fightIn(contentWith(), [inert(mage), rogue], [b], 3);
    rootOn(rogue, 20_000);
    b.threat.set(mage.id, 1e6);
    b.target = mage.id;
    f.advance(CONFIG.combat.closeMs - 500);
    expect(b.target).toBe(mage.id);
    expect(whites(f, 'Rogue')).toEqual([]);
    f.advance(CONFIG.combat.closeMs + 3000);
    expect(whites(f, 'Rogue').length).toBeGreaterThan(0);
  });

  it('a monster immune to roots (aura 26) is not held: no root lands, it still walks and hits', () => {
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const b = walker({ auraImmune: [26] });
    const f = fightIn(contentWith(), [mage], [b], 3);
    mage.mana = mage.manaMax;
    f.castNow(mage, rankOf('Mage', 'Frost Nova'), b);
    f.advance(f.now + 1500);
    expect(b.auras.some((a) => a.kind === 'root')).toBe(false);
    f.advance(f.now + 6000);
    expect(whites(f, 'boss').length).toBeGreaterThan(0);
  });
});

describe('a blow breaks a root only by the dump’s flag', () => {
  const blow = (f: Fight, by: Unit, to: Unit): void => {
    (f as unknown as { strike: (...a: unknown[]) => number }).strike(by, to, 5, 'physical', 0, 'hit', true, false, false);
  };
  const rootWith = (u: Unit, by: Unit, id: number, until: number): void => {
    const sp = CONTENT.spells[id] as SpellDef;
    u.auras.push({ id, kind: 'root', key: `root${id}`, by: by.id, target: u.id, until, amount: 0, school: sp.school, stacks: 1, spell: sp, effect: 0 });
  };

  it('Miring Mud comes off at the first blow, with a fade record', () => {
    const mud = (Object.values(CONTENT.spells) as SpellDef[]).find((x) => x.name === 'Miring Mud')!;
    expect(mud.breaksOnDamage).toBe(true);
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const b = walker();
    const f = fightIn(contentWith(), [tank], [b], 3);
    rootWith(b, tank, mud.id, 20_000);
    const at = f.log.length;
    blow(f, tank, b);
    expect(b.auras.some((a) => a.kind === 'root')).toBe(false);
    expect(f.log.slice(at).some((r) => r.kind === 'fade' && r.to === b.id && r.spell === mud.id)).toBe(true);
  });

  it('Frost Nova (122) holds through a blow', () => {
    const frost = rankOf('Mage', 'Frost Nova');
    expect(frost.breaksOnDamage).toBeFalsy();
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const b = walker();
    const f = fightIn(contentWith(), [tank], [b], 3);
    rootWith(b, tank, frost.id, 20_000);
    blow(f, tank, b);
    expect(b.auras.some((a) => a.kind === 'root' && a.id === frost.id)).toBe(true);
  });
});

describe('a rooted monster turns on a unit at it', () => {
  const toOf = (f: Fight, to: Unit, from = 0, to2 = Infinity): number =>
    f.log.filter((r) => r.by === 'boss' && r.spell === 0 && BLOWS.has(r.kind) && r.to === to.id && r.t >= from && r.t < to2).length;

  it('strikes the unit at it while its victim is out of reach, keeps its victim, and goes back to it', () => {
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const rogue = mate('Voleur', 60, 'dps', 'Rogue');
    const b = walker();
    const f = fightIn(contentWith(), [inert(mage), rogue], [b], 3);
    b.threat.set(mage.id, 1e6);
    b.target = mage.id;
    rootOn(b);
    f.advance(ROOT_END - 500);
    expect(b.target).toBe(mage.id);
    expect(toOf(f, rogue, 0, ROOT_END)).toBeGreaterThan(0);
    expect(toOf(f, mage, 0, ROOT_END)).toBe(0);
    f.advance(ROOT_END + 6000);
    expect(toOf(f, mage, ROOT_END)).toBeGreaterThan(0);
  });

  it('strikes the unit at it with the most threat', () => {
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const rogue = mate('Voleur', 60, 'dps', 'Rogue');
    const war = mate('Guerrier', 60, 'dps', 'Warrior');
    const b = walker();
    const f = fightIn(contentWith(), [inert(mage), rogue, war], [b], 3);
    b.threat.set(mage.id, 1e6);
    b.target = mage.id;
    b.threat.set(rogue.id, 10);
    b.threat.set(war.id, 500);
    rootOn(b);
    f.advance(ROOT_END - 500);
    expect(toOf(f, war, 0, ROOT_END)).toBeGreaterThan(0);
    expect(toOf(f, rogue, 0, ROOT_END)).toBe(0);
  });

  it('a lone caster at range still sees no blow during the root', () => {
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const b = walker();
    const f = fightIn(contentWith(), [inert(mage)], [b], 3);
    rootOn(b);
    f.advance(ROOT_END - 500);
    expect(whites(f, 'boss', 0, ROOT_END)).toEqual([]);
  });
});

describe('a rooted monster’s melee spells follow the same target', () => {
  const melee = (): SpellDef => spell([strike(undefined, [1, 1])], { dmgClass: 'melee', school: 'physical' });
  const setup = (withRogue: boolean) => {
    const s = melee();
    const mage = mate('Mage', 60, 'dps', 'Mage');
    const rogue = mate('Voleur', 60, 'dps', 'Rogue');
    const b = boss([cast(s, { initial: [1000, 1000], repeat: [1000, 1000] })], { dmg: [5, 5] });
    const f = fightIn(contentWith(s), withRogue ? [inert(mage), rogue] : [inert(mage)], [b], 3);
    b.threat.set(mage.id, 1e6);
    b.target = mage.id;
    rootOn(b);
    return { s, f, rogue };
  };

  it('lands on the unit at it during the root', () => {
    const { s, f, rogue } = setup(true);
    f.advance(ROOT_END - 500);
    const hits = f.log.filter((r) => r.spell === s.id && r.t < ROOT_END);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((r) => r.to === rogue.id)).toBe(true);
  });

  it('is not cast at all with only the caster at range', () => {
    const { s, f } = setup(false);
    f.advance(ROOT_END - 500);
    expect(castTimes(f, 'boss', s.id).filter((t) => t < ROOT_END)).toEqual([]);
  });
});
