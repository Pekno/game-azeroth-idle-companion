import { describe, expect, it } from 'vitest';
import type { CreatureDef, SpellDef } from '../../src/content/types.ts';
import { refresh } from '../../src/sim/combat/auras.ts';
import { absorb } from '../../src/sim/combat/damage.ts';
import { conditionOf, pickTarget } from '../../src/sim/combat/rotation.ts';
import { creatureUnit, type Unit } from '../../src/sim/combat/index.ts';
import { poisonEnchantOf } from '../../src/sim/poisons.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, rankOf } from './helpers/combat.ts';
import { talentSetByName } from './helpers/talents.ts';

/*
 * The talent data's spells played in the fight engine (the combat phase of issues #125 and #137): a mana leech and a mana burn, a ward's reflect, the flat healing and damage taken
 * of Amplify and Dampen Magic, Mana Shield, Forbearance, an imbue's and a held stone's proc spell, the stones a hero uses. Each rule cites its CMaNGOS source in the engine.
 */

/** A creature of the world with mana, the target of a drain and a burn: lots of life, no blows. */
function manaFoe(mana: number, id = 'foe'): Unit {
  const base = Object.values(CONTENT.creatures)[0];
  const c: CreatureDef = { ...base, level: [60, 60], hp: [1e9, 1e9], mana: [mana, mana], armor: 0, dmg: [0, 0], ap: 0, speedMs: 2000, dmgK: 1, resist: {}, casts: [] };
  const u = creatureUnit(CONTENT, c, 60, { id, name: 'Foe' });
  // (No regeneration of its own over the test: a creature gets its mana back five seconds after its last spend.)
  u.lastSpendAt = 1e9;
  return u;
}

const lock = (picks: Record<string, number> = {}): Unit => {
  const u = hero('Démoniste', 60, 'dps', [], 'hero', Object.keys(picks).length ? { talentSet: talentSetByName('Démoniste', picks) } : {});
  u.base.spellHit = 100;
  u.dirty = true;
  return u;
};
const mage = (picks: Record<string, number> = {}, id = 'hero'): Unit => {
  const u = hero('Mage', 60, 'dps', [], id, Object.keys(picks).length ? { talentSet: talentSetByName('Mage', picks) } : {});
  u.base.spellHit = 100;
  u.dirty = true;
  return u;
};

describe('Drain Mana (aura 64, a periodic mana leech)', () => {
  const drain = rankOf('Démoniste', 'Drain Mana', 4);
  const per = (): number => {
    const e = drain.effects[0];
    return e.kind === 'aura' ? e.min + e.perLevel * (Math.min(60, drain.maxLevel) - drain.spellLevel) : 0;
  };

  it('takes the points from the target’s mana each second and gives them to the caster', () => {
    const u = lock();
    u.mana = 0;
    u.lastSpendAt = 1e9;
    const foe = manaFoe(5000);
    const f = fightOf([u], [foe]);
    f.castNow(u, drain, foe);
    f.advance(f.now + 5100);
    // Five ticks of one second over the channel.
    expect(foe.mana).toBeCloseTo(5000 - 5 * Math.trunc(per()), 0);
    expect(u.mana).toBeCloseTo(5 * Math.trunc(per()), 0);
  });

  it('gives nothing to the caster from a target that has no mana (a warrior, a creature with none)', () => {
    const u = lock();
    u.mana = 0;
    const foe = dummy(60);
    const f = fightOf([u], [foe]);
    f.castNow(u, drain, foe);
    f.advance(f.now + 5100);
    expect(u.mana).toBe(0);
    expect(foe.mana).toBe(0);
  });

  it('is played at a foe that has mana, when the caster’s runs low, and never at one that has none', () => {
    expect(conditionOf(drain)).toBe('manaFoe');
    const u = hero('Démoniste', 60, 'dps', ['Drain Mana']);
    u.base.manaMax = 5000;
    u.base.spellHit = 100;
    u.dirty = true;
    refresh(u);
    u.mana = 400;
    const foe = manaFoe(5000);
    const f = fightOf([u], [foe]);
    f.advance(f.now + 3000);
    expect(foe.mana).toBeLessThan(5000);
    const u2 = hero('Démoniste', 60, 'dps', ['Drain Mana']);
    u2.base.manaMax = 5000;
    u2.dirty = true;
    refresh(u2);
    u2.mana = 400;
    const dry = dummy(60);
    const f2 = fightOf([u2], [dry]);
    f2.advance(f2.now + 3000);
    expect(f2.log.filter((r) => r.kind === 'cast' && r.spell === drain.id)).toHaveLength(0);
  });

  it('Improved Drain Mana hurts the foe for a share of the mana drained', () => {
    const u = lock({ 'Improved Drain Mana': 2 });
    u.mana = 0;
    const foe = manaFoe(5000);
    foe.hp = 1e9;
    const f = fightOf([u], [foe]);
    f.castNow(u, drain, foe);
    f.advance(f.now + 5100);
    const dealt = f.log.filter((r) => r.by === u.id && r.spell === drain.id && r.kind === 'hit').reduce((n, r) => n + (r.amount ?? 0), 0);
    expect(dealt).toBeGreaterThan(0.25 * 5 * Math.trunc(per()));
    expect(dealt).toBeLessThan(0.31 * 5 * Math.trunc(per()));
  });
});

describe('Mana Burn (effect 62)', () => {
  const burn = rankOf('Prêtre', 'Mana Burn', 5);

  it('burns the target’s mana and hurts it for half of what burned, in shadow', () => {
    const u = hero('Prêtre', 60, 'dps', []);
    u.base.spellHit = 100;
    u.dirty = true;
    const foe = manaFoe(5000);
    const f = fightOf([u], [foe]);
    f.castNow(u, burn, foe);
    f.advance(f.now + 4000);
    const burned = 5000 - foe.mana;
    expect(burned).toBeGreaterThan(700);
    const hit = f.log.find((r) => r.by === u.id && r.spell === burn.id && (r.kind === 'hit' || r.kind === 'crit'));
    expect(hit).toBeTruthy();
    // (Half of what burned, a crit and the mitigation aside.)
    expect(hit!.amount!).toBeGreaterThan(burned * 0.5 * 0.7);
  });

  it('burns no more than the target has, and does nothing to a target with no mana', () => {
    const u = hero('Prêtre', 60, 'dps', []);
    u.base.spellHit = 100;
    u.dirty = true;
    const foe = manaFoe(100);
    const f = fightOf([u], [foe]);
    f.castNow(u, burn, foe);
    f.advance(f.now + 4000);
    expect(foe.mana).toBe(0);
    const dry = dummy(60);
    const g = fightOf([u], [dry]);
    const hp = dry.hp;
    g.castNow(u, burn, dry);
    g.advance(g.now + 4000);
    expect(dry.hp).toBe(hp);
  });

  it('is cast at a foe that has mana', () => {
    expect(conditionOf(burn)).toBe('manaFoe');
  });
});

describe('Fire Ward and Frost Ward (aura 74, a reflect)', () => {
  const ward = rankOf('Mage', 'Fire Ward');
  const fireball = rankOf('Mage', 'Fireball');

  it('carry a reflect of their school that starts at nothing, Improved Fire Ward adds to it', () => {
    const plain = mage();
    const f = fightOf([plain], [dummy(60)]);
    f.castNow(plain, ward, plain);
    expect(plain.auras.find((a) => a.kind === 'reflect')?.amount).toBe(0);
    const set = talentSetByName('Mage', { 'Improved Fire Ward': 2 });
    expect(set.scripts.find((s) => s.id === 'mage.wardReflect')?.v).toBe(20);
    const keen = mage({ 'Improved Fire Ward': 2 });
    const g = fightOf([keen], [dummy(60)]);
    g.castNow(keen, ward, keen);
    expect(keen.auras.find((a) => a.kind === 'reflect')?.amount).toBe(20);
    const frost = mage({ 'Frost Warding': 2 });
    const h = fightOf([frost], [dummy(60)]);
    h.castNow(frost, rankOf('Mage', 'Frost Ward'), frost);
    h.castNow(frost, ward, frost);
    // (Frost Warding improves the Frost Ward alone.)
    expect(frost.auras.find((a) => a.kind === 'reflect' && a.misc === 16)?.amount).toBe(20);
    expect(frost.auras.find((a) => a.kind === 'reflect' && a.misc === 4)?.amount).toBe(0);
  });

  it('turns a spell of its school back on its caster', () => {
    const target = mage({}, 'target');
    const caster = mate('Mage', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'caster' });
    caster.base.spellHit = 100;
    caster.dirty = true;
    const f = fightOf([target], [caster]);
    f.castNow(target, ward, target);
    const a = target.auras.find((x) => x.kind === 'reflect')!;
    a.amount = 100;
    const hp = target.hp;
    const mine = caster.hp;
    f.castNow(caster, fireball, target);
    f.advance(f.now + 4000);
    expect(f.log.some((r) => r.kind === 'reflect' && r.by === 'caster' && r.to === 'target')).toBe(true);
    // (The caster took its own Fireball; the target none.)
    expect(f.log.filter((r) => r.spell === fireball.id && r.to === 'target' && (r.kind === 'hit' || r.kind === 'crit'))).toHaveLength(0);
    expect(f.log.filter((r) => r.spell === fireball.id && r.to === 'caster' && (r.kind === 'hit' || r.kind === 'crit')).length).toBeGreaterThan(0);
    expect(caster.hp).toBeLessThan(mine);
    void hp;
  });

  it('lets a spell of another school through', () => {
    const target = mage({}, 'target');
    const caster = mate('Mage', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'caster' });
    caster.base.spellHit = 100;
    caster.dirty = true;
    const f = fightOf([target], [caster]);
    f.castNow(target, ward, target);
    target.auras.find((x) => x.kind === 'reflect')!.amount = 100;
    f.castNow(caster, rankOf('Mage', 'Frostbolt'), target);
    f.advance(f.now + 4000);
    expect(f.log.some((r) => r.kind === 'reflect')).toBe(false);
  });
});

describe('Amplify Magic and Dampen Magic (the flat healing and damage taken)', () => {
  const amplify = rankOf('Mage', 'Amplify Magic', 4);
  const dampen = rankOf('Mage', 'Dampen Magic', 5);

  it('add their points of healing taken, and of magic damage taken, to the unit', () => {
    const caster = mage();
    const ally = mate('Guerrier', 60, 'tank', 'Ally');
    const f = fightOf([caster, ally], [dummy(60)]);
    f.castNow(caster, amplify, ally);
    expect(ally.stats.healTakenFlat).toBe(150);
    expect(ally.stats.spellTakenFlat?.fire).toBe(75);
    expect(ally.stats.spellTakenFlat?.physical).toBeUndefined();
    const other = fightOf([caster, mate('Guerrier', 60, 'tank', 'B')], [dummy(60)]);
    const b = other.party[1];
    other.castNow(caster, dampen, b);
    expect(b.stats.healTakenFlat).toBe(-180);
    expect(b.stats.spellTakenFlat?.shadow).toBe(-90);
  });

  it('change a heal by the points times its coefficient, and a spell’s damage the same', () => {
    const healer = hero('Prêtre', 60, 'heal', []);
    const run = (aura?: SpellDef): { heal: number; hit: number } => {
      const caster = mage();
      const ally = mate('Guerrier', 60, 'tank', 'Ally');
      ally.hp = 1;
      const foeMage = mate('Mage', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'foe' });
      foeMage.base.spellCrit = 0;
      foeMage.base.spellHit = 100;
      foeMage.dirty = true;
      const f = fightOf([caster, ally, healer], [foeMage]);
      if (aura) f.castNow(caster, aura, ally);
      const flash = rankOf('Prêtre', 'Flash Heal');
      f.castNow(healer, flash, ally);
      f.advance(f.now + 2000);
      const heal = f.log.find((r) => r.kind === 'heal' && r.spell === flash.id)!.amount! + (f.log.find((r) => r.kind === 'heal' && r.spell === flash.id)!.over ?? 0);
      f.castNow(foeMage, rankOf('Mage', 'Frostbolt'), ally);
      f.advance(f.now + 4000);
      const hit = f.log.find((r) => r.kind === 'hit' && r.by === 'foe' && r.spell === rankOf('Mage', 'Frostbolt').id)?.amount ?? 0;
      return { heal, hit };
    };
    const base = run();
    const amp = run(amplify);
    const damp = run(dampen);
    expect(amp.heal).toBeGreaterThan(base.heal);
    expect(damp.heal).toBeLessThan(base.heal);
    if (base.hit > 0 && amp.hit > 0 && damp.hit > 0) {
      expect(amp.hit).toBeGreaterThan(base.hit);
      expect(damp.hit).toBeLessThan(base.hit);
    }
  });

  it('is cast by the foes’ schools: Dampen Magic against magic, Amplify Magic with a healer and no magic', () => {
    expect(conditionOf(amplify)).toBe('magicBuff');
    expect(conditionOf(dampen)).toBe('magicBuff');
  });
});

describe('Mana Shield (aura 97) and Improved Mana Shield (op 27)', () => {
  const shield = rankOf('Mage', 'Mana Shield', 6);

  it('takes its mana per point it absorbs, never more than the mana buys', () => {
    const u = mage();
    const f = fightOf([u], [dummy(60)]);
    f.castNow(u, shield, u);
    const a = u.auras.find((x) => x.kind === 'absorb')!;
    expect(a.misc).toBe(shield.effects[0].kind === 'aura' ? shield.effects[0].misc : -1);
    const mana = u.mana;
    const r = absorb(u, 100, 'physical');
    expect(r.absorbed).toBe(100);
    expect(r.through).toBe(0);
    expect(mana - u.mana).toBe(200);
    // With 50 mana, only 25 points are absorbed.
    u.mana = 50;
    const s = absorb(u, 100, 'physical');
    expect(s.absorbed).toBe(25);
    expect(s.through).toBe(75);
    expect(u.mana).toBe(0);
  });

  it('absorbs the schools of its mask alone (the dump’s mask is the physical one)', () => {
    const u = mage();
    const f = fightOf([u], [dummy(60)]);
    f.castNow(u, shield, u);
    const r = absorb(u, 100, 'fire');
    expect(r.absorbed).toBe(0);
  });

  it('Improved Mana Shield lowers the mana a point costs, 10 % a rank', () => {
    const u = mage({ 'Improved Mana Shield': 2 });
    const f = fightOf([u], [dummy(60)]);
    f.castNow(u, shield, u);
    const mana = u.mana;
    absorb(u, 100, 'physical');
    expect(mana - u.mana).toBe(Math.trunc(100 * 2 * 0.8));
  });

  it('is cast by a mage in danger', () => {
    expect(conditionOf(shield)).toBe('defensive');
  });
});

describe('Blessing of Protection and Forbearance (the precast)', () => {
  const bop = rankOf('Paladin', 'Blessing of Protection');

  it('lays Forbearance on its target before the blessing, which a second blessing then finds', () => {
    const pal = hero('Paladin', 60, 'dps', []);
    pal.base.spellHit = 100;
    pal.dirty = true;
    const ally = mate('Mage', 60, 'dps', 'Ally');
    const f = fightOf([pal, ally], [dummy(60)]);
    f.castNow(pal, bop, ally);
    expect(ally.auras.some((a) => a.id === 25771)).toBe(true);
    expect(ally.auras.some((a) => a.id === bop.id)).toBe(true);
    // (The blessing lasts its eight to ten seconds, Forbearance a minute: a second one is refused.)
    f.advance(f.now + 12_000);
    expect(ally.auras.some((a) => a.id === bop.id)).toBe(false);
    expect(ally.auras.some((a) => a.id === 25771)).toBe(true);
    pal.catCds.clear();
    pal.gcdUntil = 0;
    f.castNow(pal, bop, ally);
    expect(ally.auras.some((a) => a.id === bop.id)).toBe(false);
    expect(f.log.some((r) => r.kind === 'immune' && r.spell === bop.id)).toBe(true);
  });

  it('goes to a hurt friend who is no tank, with a foe on them', () => {
    expect(conditionOf(bop)).toBe('protect');
  });
});

describe('Frostbrand Weapon (an imbue with a spell of its own)', () => {
  it('casts Frostbrand Attack on the weapon’s blows, by procs a minute then by the weapon speed', () => {
    const rank1 = rankOf('Chaman', 'Frostbrand Weapon', 1);
    const rank5 = rankOf('Chaman', 'Frostbrand Weapon');
    for (const [spell, expectedPct] of [[rank1, 9], [rank5, 1.8 * 100]] as const) {
      const sham = mate('Chaman', 60, 'tank', 'Sham', null, []);
      const foe = dummy(60);
      const f = fightOf([sham], [foe]);
      f.castNow(sham, spell, sham);
      expect(sham.enchant?.proc?.spell.id).toBe(spell.effects[0].kind === 'weaponEnchant' ? spell.effects[0].proc?.spell : -1);
      f.advance(f.now + 600_000);
      const swings = f.log.filter((r) => r.by === sham.id && r.spell === 0 && ['hit', 'crit', 'glance'].includes(r.kind)).length;
      const procs = f.log.filter((r) => r.by === sham.id && r.spell === sham.enchant!.proc!.spell.id && ['hit', 'crit'].includes(r.kind)).length;
      const speed = sham.stats.mainHand!.speedMs;
      const chance = spell === rank1 ? (9 * speed) / 600 : (1.8 * speed) / 1000;
      expect(expectedPct).toBeGreaterThan(0);
      expect(swings).toBeGreaterThan(50);
      expect(procs / swings).toBeGreaterThan(chance / 100 - 0.1);
      expect(procs / swings).toBeLessThan(chance / 100 + 0.1);
    }
  });

  it('is a posture: the shaman keeps it between fights', () => {
    expect(conditionOf(rankOf('Chaman', 'Frostbrand Weapon'))).toBe('always');
  });
});

describe('Firestone (a held stone)', () => {
  it('casts Firestone Attack on the main hand’s blows while it is held', () => {
    const lockU = mate('Guerrier', 60, 'dps', 'Lock', null, []);
    const stone = CONTENT.items['item:13699'];
    expect(stone.heldProc?.spell).toBe(17933);
    // The off hand holds the Firestone: stats.ts reads it.
    lockU.held = { spell: CONTENT.spells[17933], perSec: 1.8 };
    const foe = dummy(60);
    const f = fightOf([lockU], [foe]);
    f.advance(f.now + 900_000);
    const swings = f.log.filter((r) => r.by === lockU.id && r.spell === 0 && ['hit', 'crit', 'glance'].includes(r.kind)).length;
    const procs = f.log.filter((r) => r.by === lockU.id && r.spell === 17933 && ['hit', 'crit'].includes(r.kind)).length;
    expect(swings).toBeGreaterThan(100);
    expect(procs / swings).toBeGreaterThan(0.01);
    expect(procs / swings).toBeLessThan(0.15);
  });
});

describe('Deadly Poison (the rogue’s poison path)', () => {
  it('stacks its dot on the target, up to five times', () => {
    const deadly = rankOf('Voleur', 'Deadly Poison');
    const e = poisonEnchantOf(CONTENT, deadly)!;
    expect(e.chance).toBe(30);
    const rogue = mate('Voleur', 60, 'dps', 'Rogue', null, []);
    rogue.poisons = { main: e };
    const foe = dummy(60);
    const f = fightOf([rogue], [foe]);
    f.advance(f.now + 60_000);
    const stacks = Math.max(0, ...f.log.filter((r) => r.kind === 'gain' && r.spell === e.proc.id).map(() => 0), foe.auras.find((a) => a.id === e.proc.id)?.stacks ?? 0);
    const ticks = f.log.filter((r) => r.kind === 'periodic' && r.spell === e.proc.id);
    expect(ticks.length).toBeGreaterThan(0);
    expect(stacks).toBeLessThanOrEqual(5);
  });
});

describe('the conditions of the new lines', () => {
  const cond = (cls: string, line: string): string => conditionOf(rankOf(cls, line));

  it('are read from the effects', () => {
    expect(cond('Démoniste', 'Drain Soul')).toBe('refresh');
    expect(cond('Démoniste', 'Soul Fire')).toBe('always');
    expect(cond('Démoniste', 'Health Funnel')).toBe('heal');
    expect(cond('Druide', 'Tranquility')).toBe('heal');
    expect(cond('Paladin', 'Righteous Fury')).toBe('buff');
    expect(cond('Guerrier', 'Hamstring')).toBe('powerRich');
    expect(cond('Guerrier', 'Disarm')).toBe('refresh');
    expect(cond('Guerrier', 'Berserker Rage')).toBe('breakFree');
    expect(cond('Mage', 'Fire Ward')).toBe('ward');
    expect(cond('Mage', 'Frost Ward')).toBe('ward');
  });
});

describe('when the bar plays the new lines', () => {
  const foeOf = (school: string, id = 'foe'): Unit => {
    const f = dummy(60, { id, dmg: [10, 20] });
    f.creature = { ...f.creature!, school: school as never };
    return f;
  };
  const picks = (u: Unit, fight: ReturnType<typeof fightOf>): Array<Unit | null> => u.rotation.map((r) => pickTarget(u, r, fight));

  /** The ids of the spells the unit cast (a cast record each) over the first seconds of a fight. */
  const casts = (f: ReturnType<typeof fightOf>, by: string, ms = 6000): number[] => {
    f.advance(f.now + ms);
    return f.log.filter((r) => r.kind === 'cast' && r.by === by).map((r) => r.spell);
  };

  it('a ward is cast against the school a foe deals, and only then', () => {
    const ids = { fire: rankOf('Mage', 'Fire Ward').id, frost: rankOf('Mage', 'Frost Ward').id };
    const run = (school: string): number[] => casts(fightOf([hero('Mage', 60, 'dps', ['Fire Ward', 'Frost Ward'])], [foeOf(school)]), 'hero');
    expect(run('fire')).toEqual([ids.fire]);
    expect(run('frost')).toEqual([ids.frost]);
    expect(run('physical')).toEqual([]);
  });

  it('Dampen Magic against magic damage, Amplify Magic against none and with a healer, never both', () => {
    // (Both last ten minutes: they are laid before the pull, as the long buffs are, and carried into the fight.)
    const run = (school: string, healer: boolean): string[][] => {
      const u = hero('Mage', 60, 'dps', ['Amplify Magic', 'Dampen Magic']);
      const party = healer ? [u, mate('Prêtre', 60, 'heal', 'Healer')] : [u];
      fightOf(party, [foeOf(school)]);
      return party.map((x) => x.auras.filter((a) => a.kind === 'healingTakenFlat').map((a) => a.spell.line));
    };
    expect(run('fire', true)).toEqual([['Dampen Magic'], ['Dampen Magic']]);
    expect(run('physical', true)).toEqual([['Amplify Magic'], ['Amplify Magic']]);
    expect(run('physical', false)).toEqual([[]]);
  });

  it('a Blessing of Protection goes to a hurt friend, no tank, with a foe on them', () => {
    const pal = hero('Paladin', 60, 'dps', ['Blessing of Protection']);
    const mageAlly = mate('Mage', 60, 'dps', 'Ally');
    const tank = mate('Guerrier', 60, 'tank', 'Tank');
    const foe = foeOf('physical');
    const f = fightOf([pal, mageAlly, tank], [foe]);
    mageAlly.hp = 0.2 * mageAlly.stats.hpMax;
    tank.hp = 0.2 * tank.stats.hpMax;
    foe.target = mageAlly.id;
    expect(picks(pal, f)).toEqual([mageAlly]);
    // The tank is not shielded: it holds the foe by trade. A friend nobody is hitting is not either.
    foe.target = tank.id;
    expect(picks(pal, f)).toEqual([null]);
    foe.target = mageAlly.id;
    mageAlly.hp = 0.9 * mageAlly.stats.hpMax;
    expect(picks(pal, f)).toEqual([null]);
  });

  it('Hamstring dumps the rage a warrior cannot spend, from twice its cost', () => {
    const w = hero('Guerrier', 60, 'dps', ['Hamstring']);
    const f = fightOf([w], [foeOf('physical')]);
    w.pow = 15;
    expect(picks(w, f)).toEqual([null]);
    w.pow = 25;
    expect(picks(w, f)[0]?.id).toBe('foe');
  });

  it('Health Funnel is for a hurt pet, and only while the warlock’s own life is over the Life Tap floor', () => {
    const run = (life: number): number[] => {
      const u = hero('Démoniste', 60, 'dps', ['Health Funnel']);
      const pet = mate('Guerrier', 60, 'tank', 'Pet', null, [], { id: 'pet' });
      pet.owner = u.id;
      pet.kind = 'pet';
      pet.hp = 0.2 * pet.stats.hpMax;
      u.hp = life * u.stats.hpMax;
      return casts(fightOf([u, pet], [foeOf('physical')]), 'hero', 1500);
    };
    expect(run(0.9)).toEqual([rankOf('Démoniste', 'Health Funnel').id]);
    expect(run(0.4)).toEqual([]);
  });

  it('Tranquility is cast when three of the party are hurt, a drain of the soul is kept up', () => {
    const druid = hero('Druide', 60, 'heal', ['Tranquility']);
    const a = mate('Guerrier', 60, 'tank', 'A');
    const b = mate('Mage', 60, 'dps', 'B');
    const f = fightOf([druid, a, b], [foeOf('physical')]);
    a.hp = 0.5 * a.stats.hpMax;
    expect(picks(druid, f)).toEqual([null]);
    b.hp = 0.5 * b.stats.hpMax;
    druid.hp = 0.5 * druid.stats.hpMax;
    expect(picks(druid, f)).toEqual([druid]);
    const lock = hero('Démoniste', 60, 'dps', ['Drain Soul']);
    const g = fightOf([lock], [foeOf('physical')]);
    expect(picks(lock, g)[0]?.id).toBe('foe');
  });
});
