import { describe, expect, it } from 'vitest';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { reach } from '../../src/sim/combat/area.ts';
import { damageSchoolOf, focusFoe, foeOf } from '../../src/sim/combat/rotation.ts';
import { fightIn, inert } from './helpers/area.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The Twin Emperors (issue #158, src/sim/combat/boss-scripts/twins.ts, boss_twinemperors.cpp): their shared life by percent, Twin Teleport every
 * 35 s (threat wiped, 2 s held, the tanks swap their emperor), and the rule that sends each unit to a foe its damage can hurt (rotation.ts foeOf).
 */

const VEKLOR = 'npc:15276';
const VEKNILASH = 'npc:15275';

const twin = (id: string, as: string): Unit => creatureUnit(CONTENT, CONTENT.creatures[id], 63, { id: as });

/** A unit nothing in the fight can kill: a thousand million life. */
function sturdy<T extends Unit>(u: T): T {
  u.stats.hpMax = 1e9;
  u.base.hpMax = 1e9;
  u.hp = 1e9;
  return u;
}

interface Pair {
  f: Fight;
  veklor: Unit;
  veknilash: Unit;
}

/** The twins against a party, the encounter's script on (the run's options: CONFIG.raid.encounters). */
function twins(party: Unit[], opts: { tanks?: Unit[]; order?: 'klv' | 'vkl' } = {}): Pair {
  const veklor = twin(VEKLOR, 'veklor');
  const veknilash = twin(VEKNILASH, 'veknilash');
  const foes = opts.order === 'vkl' ? [veknilash, veklor] : [veklor, veknilash];
  // (The tanks share the pull before the script's onPull, as a run's fight is built.)
  const f = fightIn(CONTENT, party, foes, 1, { encounter: { script: 'twins', bosses: [veklor.id, veknilash.id] }, ...(opts.tanks ? { tanks: { units: opts.tanks, hold: true } } : {}) });
  return { f, veklor, veknilash };
}

const pct = (u: Unit): number => u.hp / u.stats.hpMax;

describe('the Twin Emperors: a shared life', () => {
  const party = () => [sturdy(mate('Guerrier', 60, 'tank', 'Tank'))];

  it('the emperors are the dump\'s: Vek\'lor takes no physical, Vek\'nilash only the physical and the holy', () => {
    const { veklor, veknilash } = twins(party());
    expect(veklor.creature?.schoolImmune).toBe(1);
    expect(veknilash.creature?.schoolImmune).toBe(124);
    expect(veklor.stats.hpMax).not.toBe(veknilash.stats.hpMax);
  });

  it('a blow on one takes the same percent of the other\'s life, both ways, and never echoes back', () => {
    const { f, veklor, veknilash } = twins(party());
    f.scriptBlow(f.party[0], veklor, 100_000, 'fire', 1);
    const taken = veklor.stats.hpMax - veklor.hp;
    expect(taken).toBeCloseTo(100_000, 3);
    // (The copy is one share of the other's maximum: no ping-pong, which would take more each time.)
    expect(veknilash.stats.hpMax - veknilash.hp).toBeCloseTo((taken / veklor.stats.hpMax) * veknilash.stats.hpMax, 3);
    expect(pct(veknilash)).toBeCloseTo(pct(veklor), 9);
    f.scriptBlow(f.party[0], veknilash, 300_000, 'physical', 1);
    expect(pct(veklor)).toBeCloseTo(pct(veknilash), 9);
    expect(pct(veklor)).toBeLessThan(0.85);
  });

  it('the copy makes no blow: it adds no record, no threat and no damage on the meter', () => {
    const { f, veklor, veknilash } = twins(party());
    const before = f.log.length;
    f.scriptBlow(f.party[0], veklor, 100_000, 'fire', 1);
    const kinds = f.log.slice(before).filter((r) => r.to === veknilash.id);
    expect(kinds).toEqual([]);
    expect(f.party[0].meter.dealt).toBeCloseTo(100_000, 3);
  });

  it('one dying kills the other, and the fight is won', () => {
    const { f, veklor, veknilash } = twins(party());
    f.scriptBlow(f.party[0], veklor, veklor.stats.hpMax, 'fire', 1);
    expect(veklor.alive).toBe(false);
    expect(veknilash.alive).toBe(false);
    expect(f.over).toBe('win');
  });

  it('a twin whose life is under the copy dies of it (Twin Suicide), and the other, which took only its blow, stands', () => {
    const { f, veklor, veknilash } = twins(party());
    f.setLife(veklor, 1_000, null);
    f.scriptBlow(f.party[0], veknilash, 50_000, 'physical', 1);
    expect(veklor.alive).toBe(false);
    expect(veknilash.alive).toBe(true);
    expect(veknilash.hp).toBeCloseTo(veknilash.stats.hpMax - 50_000, 3);
    expect(f.over).toBeNull();
  });
});

describe('the Twin Emperors: Twin Teleport', () => {
  /** Two tanks, who share the pull (one emperor each), and a damage dealer who does nothing. */
  function raid(order: 'klv' | 'vkl' = 'klv') {
    const t1 = sturdy(inert(mate('Guerrier', 60, 'tank', 'Tank1')));
    const t2 = sturdy(inert(mate('Guerrier', 60, 'tank', 'Tank2')));
    const dps = sturdy(inert(mate('Mage', 60, 'dps', 'Dps')));
    return { t1, t2, dps, ...twins([t1, t2, dps], { tanks: [t1, t2], order }) };
  }

  it('nothing happens before 35 s: the tanks hold what they were given', () => {
    const { f, t1, t2, veklor, veknilash } = raid();
    f.advance(34_900);
    expect(t1.holds).toBe(veklor.id);
    expect(t2.holds).toBe(veknilash.id);
    expect(veklor.stunnedUntil).toBe(0);
    expect(veknilash.stunnedUntil).toBe(0);
  });

  it('at 35 s both emperors lose their threat and are held 2 s, and the tanks swap their emperor', () => {
    const { f, t1, t2, dps, veklor, veknilash } = raid();
    veklor.threat.set(dps.id, 5_000);
    veknilash.threat.set(dps.id, 7_000);
    f.advance(35_000);
    expect(veklor.stunnedUntil).toBe(37_000);
    expect(veknilash.stunnedUntil).toBe(37_000);
    expect(t1.holds).toBe(veknilash.id);
    expect(t2.holds).toBe(veklor.id);
    // (Nobody has any threat but the tank that holds the emperor now, with the first point: shareTanks's own.)
    expect([...veklor.threat.entries()].filter(([, v]) => v > 0)).toEqual([[t2.id, 1]]);
    expect([...veknilash.threat.entries()].filter(([, v]) => v > 0)).toEqual([[t1.id, 1]]);
    expect(veklor.target).toBe(t2.id);
    expect(veknilash.target).toBe(t1.id);
  });

  it('the emperors act again after the 2 s, and the teleport comes back every 35 s (the tanks swap back)', () => {
    const { f, t1, t2, veklor, veknilash } = raid();
    f.advance(36_900);
    expect(veklor.stunnedUntil).toBe(37_000);
    f.advance(37_100);
    expect(veklor.stunnedUntil).toBe(37_000);
    expect(veklor.stunnedUntil).toBeLessThan(f.now);
    f.advance(70_000);
    expect(veklor.stunnedUntil).toBe(72_000);
    expect(t1.holds).toBe(veklor.id);
    expect(t2.holds).toBe(veknilash.id);
  });

  it('it swaps the same way whichever order the route gave the emperors', () => {
    const { f, t1, t2, veklor, veknilash } = raid('vkl');
    // (Tank1 got the first foe, Vek'nilash.)
    expect(t1.holds).toBe(veknilash.id);
    f.advance(35_000);
    expect(t1.holds).toBe(veklor.id);
    expect(t2.holds).toBe(veknilash.id);
  });

  it('a fight with no tank sharing the pull teleports with no one to swap: the threat is wiped, the hold is on', () => {
    const lone = sturdy(inert(mate('Guerrier', 60, 'dps', 'Lone')));
    const { f, veklor, veknilash } = twins([lone]);
    veklor.threat.set(lone.id, 100);
    f.advance(35_000);
    expect(veklor.threat.get(lone.id)).toBe(0);
    expect(veklor.stunnedUntil).toBe(37_000);
    expect(veknilash.stunnedUntil).toBe(37_000);
  });

  it('the dead teleport no more: the fight ends with the twins', () => {
    const { f, veklor } = raid();
    f.scriptBlow(f.party[0], veklor, veklor.stats.hpMax, 'fire', 1);
    f.advance(80_000);
    expect(f.over).toBe('win');
    expect(f.now).toBeLessThan(80_000);
  });
});

describe('the targeting rule: a unit attacks a foe its damage can hurt', () => {
  const party = () => {
    const warrior = sturdy(mate('Guerrier', 60, 'dps', 'Warrior'));
    const mage = sturdy(mate('Mage', 60, 'dps', 'Mage'));
    const hunter = sturdy(mate('Chasseur', 60, 'dps', 'Hunter'));
    return { warrior, mage, hunter };
  };

  it('the school of a unit: physical for a weapon or a bow, the first damage of its bar for a caster', () => {
    const { warrior, mage, hunter } = party();
    expect(damageSchoolOf(warrior)).toBe('physical');
    expect(damageSchoolOf(hunter)).toBe('physical');
    expect(mage.autoMelee).toBe(false);
    expect(damageSchoolOf(mage)).not.toBe('physical');
    const lock = mate('Démoniste', 60, 'dps', 'Lock');
    expect(damageSchoolOf(lock)).toBe('shadow');
  });

  it('a mage goes for Vek\'lor and a warrior or a hunter for Vek\'nilash, whichever the focus is', () => {
    for (const order of ['klv', 'vkl'] as const) {
      const { warrior, mage, hunter } = party();
      const { f, veklor, veknilash } = twins([warrior, mage, hunter], { order });
      expect(foeOf(warrior, f)).toBe(veknilash);
      expect(foeOf(hunter, f)).toBe(veknilash);
      expect(foeOf(mage, f)).toBe(veklor);
    }
  });

  it('a tank keeps the emperor it holds, whatever its school', () => {
    const tank = sturdy(mate('Guerrier', 60, 'tank', 'Tank'));
    const other = sturdy(mate('Guerrier', 60, 'tank', 'Other'));
    const { f, veklor, veknilash } = twins([tank, other], { tanks: [tank, other] });
    expect(foeOf(tank, f)).toBe(veklor);
    expect(foeOf(other, f)).toBe(veknilash);
  });

  it('with the other emperor dead (a script\'s life), everyone goes for the one left', () => {
    const { warrior, mage } = party();
    const { f, veklor, veknilash } = twins([warrior, mage]);
    f.setLife(veklor, 0, warrior);
    expect(foeOf(warrior, f)).toBe(veknilash);
    expect(foeOf(mage, f)).toBe(veknilash);
  });

  it('their blows land on their own emperor: the warrior\'s swings on Vek\'nilash, the mage\'s spells on Vek\'lor', () => {
    const { warrior, mage } = party();
    const { f, veklor, veknilash } = twins([warrior, mage]);
    f.advance(20_000);
    const mine = (u: Unit) => new Set(f.log.filter((r) => r.by === u.id && ['hit', 'crit', 'glance', 'dodge', 'parry', 'miss', 'periodic'].includes(r.kind) && (r.to === veklor.id || r.to === veknilash.id)).map((r) => r.to));
    expect(mine(warrior)).toEqual(new Set([veknilash.id]));
    expect(mine(mage)).toEqual(new Set([veklor.id]));
  });
});

describe('the targeting rule changes nothing where no foe refuses a school', () => {
  it('without a mask on the focus, every unit fights the focus as before', () => {
    const a = sturdy(mate('Guerrier', 60, 'dps', 'A'));
    const b = sturdy(mate('Mage', 60, 'dps', 'B'));
    const c = sturdy(mate('Chasseur', 60, 'dps', 'C'));
    // (The same two creatures with no mask: the content's own are never touched.)
    const bare = (id: string, as: string): Unit => creatureUnit(CONTENT, { ...CONTENT.creatures[id], schoolImmune: undefined }, 63, { id: as });
    const foes = [bare(VEKLOR, 'f0'), bare(VEKNILASH, 'f1')];
    const f = fightIn(CONTENT, [a, b, c], foes);
    for (const u of [a, b, c]) expect(foeOf(u, f)).toBe(focusFoe(f));
    f.focus = 'f1';
    for (const u of [a, b, c]) expect(foeOf(u, f)).toBe(foes[1]);
  });

  it('when every living foe refuses the unit\'s school, it keeps the focus (the spell\'s own refusal holds it)', () => {
    const a = sturdy(mate('Guerrier', 60, 'dps', 'A'));
    const foes = [twin(VEKLOR, 'f0'), twin(VEKLOR, 'f1')];
    const f = fightIn(CONTENT, [a], foes);
    expect(foeOf(a, f)).toBe(foes[0]);
  });
});

/*
 * Vek'lor held by a warlock (decided 2026-11-25, « Vek'lor held by a warlock »): he is immune to physical damage, so the raid's warlock holds him at range
 * (the one with the most life), the tanks keep Vek'nilash, a teleport re-picks him with a threat of top + 1, and his Arcane Burst (10 yd) is cast only on a
 * victim in melee of him (boss_twinemperors.cpp 385-391).
 */
describe('the Twin Emperors: Vek\'lor held by a warlock', () => {
  const ARCANE_BURST = 568;

  /** Two tanks (who share the pull) and two warlocks, the second with more life; a healer. */
  function raid(edit?: (u: { l1: Unit; l2: Unit }) => void) {
    const t1 = sturdy(inert(mate('Guerrier', 60, 'tank', 'Tank1')));
    const t2 = sturdy(inert(mate('Guerrier', 60, 'tank', 'Tank2')));
    // (Sturdy: nothing in the fight kills a warlock here, but the second has the most life.)
    const l1 = sturdy(inert(mate('Démoniste', 60, 'dps', 'Lock1')));
    const l2 = sturdy(inert(mate('Démoniste', 60, 'dps', 'Lock2')));
    l2.stats.hpMax = l1.stats.hpMax + 500;
    l2.hp = l2.stats.hpMax;
    const heal = sturdy(inert(mate('Prêtre', 60, 'heal', 'Heal')));
    edit?.({ l1, l2 });
    return { t1, t2, l1, l2, heal, ...twins([t1, t2, l1, l2, heal], { tanks: [t1, t2] }) };
  }

  it('the warlock with the most life holds Vek\'lor from the pull, and the tanks, who held him, hold Vek\'nilash', () => {
    const { f, t1, t2, l1, l2, veklor, veknilash } = raid();
    expect(l2.holds).toBe(veklor.id);
    expect(l1.holds).toBeUndefined();
    expect(t1.holds).toBe(veknilash.id);
    expect(t2.holds).toBe(veknilash.id);
    expect(veklor.target).toBe(l2.id);
    expect(f.encounter?.state.holder).toBe(l2.id);
    // (The threat race starts with him on top: a point, nobody else with any.)
    expect([...veklor.threat.entries()].filter(([, v]) => v > 0)).toEqual([[l2.id, 1]]);
  });

  it('the warlock with the most shadow resistance holds him, whatever his life; with equal resistance the most life does', () => {
    const a = raid(({ l1 }) => { l1.stats.resist.shadow = 60; });
    expect(a.l1.holds).toBe(a.veklor.id);
    expect(a.f.encounter?.state.holder).toBe(a.l1.id);
    expect(a.l2.holds).toBeUndefined();
    const b = raid(({ l1, l2 }) => { l1.stats.resist.shadow = 60; l2.stats.resist.shadow = 60; });
    expect(b.l2.holds).toBe(b.veklor.id);
    expect(b.l1.holds).toBeUndefined();
  });

  it('a teleport leaves everyone holding what they held: Vek\'lor is turned on the warlock again, with the top threat, and Vek\'nilash on a tank', () => {
    const { f, t1, t2, l2, veklor, veknilash } = raid();
    veklor.threat.set(t1.id, 9_000);
    f.advance(35_000);
    expect(veklor.stunnedUntil).toBe(37_000);
    expect(l2.holds).toBe(veklor.id);
    expect(t1.holds).toBe(veknilash.id);
    expect(t2.holds).toBe(veknilash.id);
    expect([...veklor.threat.entries()].filter(([, v]) => v > 0)).toEqual([[l2.id, 1]]);
    expect(veklor.target).toBe(l2.id);
    expect(veknilash.target).toBe(t1.id);
    f.advance(70_000);
    expect(l2.holds).toBe(veklor.id);
    expect(veklor.target).toBe(l2.id);
  });

  it('Arcane Burst waits for a victim in melee: none for a warlock at range, one for a tank', () => {
    const { f, t1, l2, veklor } = raid();
    const burst = CONTENT.spells[ARCANE_BURST];
    const gate = f.encounter!.script.canCast!;
    expect(veklor.target).toBe(l2.id);
    expect(gate(f, veklor, burst)).toBe(false);
    // (His other casts, and Vek'nilash's, are never held back.)
    expect(gate(f, veklor, CONTENT.spells[26006])).toBe(true);
    veklor.target = t1.id;
    expect(gate(f, veklor, burst)).toBe(true);
  });

  it('the warlock at range is out of the Arcane Burst\'s area, the melee that fights Vek\'lor is in', () => {
    const { f, t1, l2, veklor } = raid();
    const burst = CONTENT.spells[ARCANE_BURST];
    const area = burst.effects.find((e) => e.kind === 'damage')!;
    if (area.kind !== 'damage' || !area.area) throw new Error('Arcane Burst has no area');
    // (Cast with a tank in melee as the victim: the warlock who holds Vek'lor from range is not in the 10 yd.)
    veklor.target = t1.id;
    const hit = reach(f, veklor, area.area, burst, null).map((u) => u.id);
    expect(hit).toContain(t1.id);
    expect(hit).not.toContain(l2.id);
  });

  it('a run of the fight: Vek\'lor keeps turning on whoever has the top threat (a victim who fell is replaced) and never targets a healer by default', () => {
    const { f, l2, heal, veklor } = raid();
    f.advance(10_000);
    expect(veklor.target).toBe(l2.id);
    // The holder falls: the other warlock takes him (within a second), the healer does not.
    f.setLife(l2, 0, veklor);
    f.advance(f.now + 1_100);
    expect(veklor.target).not.toBe(heal.id);
    expect(veklor.target).not.toBe(l2.id);
  });

  it('no warlock in the raid: the tanks hold the twins, swap them at the teleport, and Arcane Burst is cast on the tank in melee', () => {
    const t1 = sturdy(inert(mate('Guerrier', 60, 'tank', 'Tank1')));
    const t2 = sturdy(inert(mate('Guerrier', 60, 'tank', 'Tank2')));
    const { f, veklor, veknilash } = twins([t1, t2, sturdy(inert(mate('Mage', 60, 'dps', 'Mage')))], { tanks: [t1, t2] });
    expect(f.encounter?.state.holder).toBeNull();
    expect(t1.holds).toBe(veklor.id);
    expect(f.encounter!.script.canCast!(f, veklor, CONTENT.spells[ARCANE_BURST])).toBe(true);
    f.advance(35_000);
    expect(t1.holds).toBe(veknilash.id);
    expect(t2.holds).toBe(veklor.id);
  });
});
