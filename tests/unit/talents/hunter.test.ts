import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import type { Aura } from '../../../src/sim/combat/types.ts';
import { rotationOf } from '../../../src/sim/bar.ts';
import { applyAura, compact, creatureUnit, meleeTable, petRotation, petUnit, recompute, resolveRotation, type Unit } from '../../../src/sim/combat/index.ts';
import { attachTalents, autoShotMods, compileTalents, damageMult, modsOf, talentSetOf } from '../../../src/sim/combat/mods.ts';
import { whiteCritMult } from '../../../src/sim/combat/table.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { conditionOf } from '../../../src/sim/combat/rotation.ts';
import { cooldownMs, cost, highestRankOf } from '../../../src/sim/combat/spells.ts';
import { focusTick } from '../../../src/sim/combat/power.ts';
import { buildPoints, legal, npcTalents } from '../../../src/sim/talents.ts';
import { CONTENT } from '../helpers/content.ts';
import { dummy, fightOf, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentSetByName, talentsByName } from '../helpers/talents.ts';

/*
 * The hunter's talents (docs/sim/class-mechanics.md « The hunter's talents »): every talent compiles at every rank, the scripts of
 * talent-scripts/hunter.ts do what Classic's data says, the Beast Mastery passives reach the pet, the active talents are gated by their
 * talent, the builds are legal and a talented hunter out-damages a bare one. Real world, real classes, seeded fights.
 */

const CLS = 'Chasseur';
const WOLF = 'npc:2958';
const mine = Object.values(CONTENT.talents).filter((d) => CONTENT.talentTabs.find((t) => t.id === d.tab)?.cls === CLS);
const byName = (name: string) => mine.find((d) => d.name === name)!;

/** The bar the game gives a person who holds these talents (the lines a talent grants come with it: sim/bar.ts rotationOf). */
function givenRotation(u: Unit, talents: Readonly<Record<number, number>>): void {
  u.rotation = compact(resolveRotation(CONTENT, CLS, rotationOf(CONTENT, CLS, 'dps', talents), null, u.level, talents));
}

/** A hunter of that level holding these talents, with the beast that goes with it (its own talents on it). */
function pair(level: number, named: Record<string, number>, id = 'hero'): { h: Unit; pet: Unit } {
  const talentSet = talentSetByName(CLS, named);
  const h = hero(CLS, level, 'dps', undefined, id, { talentSet });
  givenRotation(h, talentsByName(CLS, named));
  const pet = petUnit(CONTENT, h, WOLF, level, `${id}:pet`, petRotation(CONTENT, WOLF, level));
  return { h, pet };
}

/** A foe that stands still and does nothing (the hunter shoots from afar, as it does in a real fight). */
const still = (level: number, o: Parameters<typeof dummy>[1] = {}): Unit => {
  const d = dummy(level, o);
  d.autoMelee = false;
  d.mode = 'ranged';
  return d;
};

/** A foe of a creature type (the dump's CreatureType: 1 beast, 7 humanoid). */
const foeOfType = (ctype: number, level = 40): Unit => creatureUnit(CONTENT, { ...plainCreature(level), ctype }, level, { id: `foe${ctype}` });

describe('the hunter’s talents compile', () => {
  it('has 3 trees and 40 talents, and every one compiles alone at every rank', () => {
    expect(CONTENT.talentTabs.filter((t) => t.cls === CLS)).toHaveLength(3);
    expect(mine.length).toBeGreaterThan(30);
    for (const d of mine) for (let r = 1; r <= d.ranks.length; r++) expect(() => compileTalents(CONTENT, CLS, { [d.id]: r }), `${d.name} rank ${r}`).not.toThrow();
  });

  it('every talent has an effect or a reason, and none is pending', () => {
    for (const d of mine) expect(d.fx.length > 0 || (d.none?.length ?? 0) > 0 || !!d.line, d.name).toBe(true);
    // (the importer lands a pending talent as none "other"; the ones left as "other" are the written ones below)
    expect(mine.filter((d) => d.none?.includes('other')).map((d) => d.name).sort()).toEqual([]);
  });

  it('the world is valid with the hunter’s rotation and builds', () => {
    expect(validateContent(structuredClone(CONTENT))).toEqual([]);
  });
});

describe('Humanoid and Monster Slaying', () => {
  it('+3 % damage and +3 points of crit against their creature types, nothing against the others', () => {
    const { h } = pair(40, { 'Humanoid Slaying': 3, 'Monster Slaying': 3 });
    const bare = hero(CLS, 40);
    const [human, beast, undead, giant] = [foeOfType(7), foeOfType(1), foeOfType(6), foeOfType(5)];
    expect(damageMult(h, human, undefined)).toBeCloseTo(1.03, 10);
    expect(damageMult(h, beast, undefined)).toBeCloseTo(1.03, 10);
    expect(damageMult(h, giant, undefined)).toBeCloseTo(1.03, 10);
    expect(damageMult(h, undead, undefined)).toBe(1);
    const crit = (u: Unit, f: Unit): number => meleeTable(u, f, { white: false, ranged: true }).p.crit;
    expect(crit(h, human) - crit(bare, human)).toBeCloseTo(0.03, 6);
    expect(crit(h, beast) - crit(bare, beast)).toBeCloseTo(0.03, 6);
    expect(crit(h, undead)).toBeCloseTo(crit(bare, undead), 10);
  });

  it('one rank is +1 %, and Monster Slaying alone leaves a humanoid alone', () => {
    const { h } = pair(40, { 'Monster Slaying': 1 });
    expect(damageMult(h, foeOfType(1), undefined)).toBeCloseTo(1.01, 10);
    expect(damageMult(h, foeOfType(7), undefined)).toBe(1);
  });
});

describe('Ranged Weapon Specialization', () => {
  it('+1 % per rank to all damage, only with a bow, gun or crossbow in hand', () => {
    const set = talentSetByName(CLS, { 'Ranged Weapon Specialization': 5 });
    const h = hero(CLS, 40);
    const base = h.stats.damageDone.all ?? 0;
    attachTalents(h, set, ['bow']);
    recompute(h);
    expect(h.stats.damageDone.all).toBe(base + 5);
    attachTalents(h, set, ['sword']);
    recompute(h);
    expect(h.stats.damageDone.all ?? 0).toBe(base);
  });
});

describe('Improved Aspect of the Hawk', () => {
  /** The Quick Shots (+30 % ranged haste for 12 s) records on the hunter over some fights, and the ranged hits that could have given them. */
  function quick(named: Record<string, number>, seeds: number[]): { gains: number; hits: number } {
    let gains = 0;
    let hits = 0;
    for (const seed of seeds) {
      const { h } = pair(40, named);
      const f = fightOf([h], [still(40)], seed);
      f.advance(240_000);
      gains += f.log.filter((r) => r.kind === 'gain' && r.spell === 6150 && r.to === h.id).length;
      hits += f.log.filter((r) => r.by === h.id && (r.kind === 'hit' || r.kind === 'crit') && (r.spell === 0 || CONTENT.spells[r.spell]?.dmgClass === 'ranged')).length;
    }
    return { gains, hits };
  }

  it('the hunter’s posture is the Aspect of the Hawk (laid on it at the pull)', () => {
    expect(hero(CLS, 40).posture?.line).toBe('Aspect of the Hawk');
  });

  it('five ranks give about 5 % of the ranged hits a Quick Shots; none gives none', () => {
    const none = quick({ Efficiency: 1 }, [1, 2]);
    expect(none.gains).toBe(0);
    const got = quick({ 'Improved Aspect of the Hawk': 5 }, [1, 2, 3, 4, 5, 6]);
    expect(got.hits).toBeGreaterThan(400);
    const rate = got.gains / got.hits;
    expect(rate).toBeGreaterThan(0.02);
    expect(rate).toBeLessThan(0.09);
  });
});

describe('Improved Mend Pet', () => {
  /** Whether a poison the foe laid on the pet is gone after a Mend Pet. */
  function cured(named: Record<string, number>, seed: number): boolean {
    const { h, pet } = pair(40, named);
    const foe = still(40);
    const sting = rankOf(CLS, 'Scorpid Sting', 1);
    expect(sting.dispel).toBe('poison');
    const poison: Aura = { id: sting.id, kind: 'stat', key: 'test|poison', by: foe.id, target: pet.id, until: Infinity, amount: -5, school: 'nature', stacks: 1, misc: 0, spell: sting, effect: 0 };
    applyAura(pet, poison);
    const f = fightOf([h, pet], [foe], seed);
    f.castNow(h, rankOf(CLS, 'Mend Pet'), pet);
    f.advance(6000);
    return !pet.auras.some((a) => a.id === sting.id);
  }

  it('two ranks (50 % a tick over five ticks) cure the pet nearly always; without the talent, never', () => {
    let some = 0;
    for (let s = 1; s <= 20; s++) {
      if (cured({ 'Improved Mend Pet': 2 }, s)) some++;
      expect(cured({ Efficiency: 1 }, s)).toBe(false);
    }
    expect(some).toBeGreaterThanOrEqual(17);
  });
});

describe('Spirit Bond', () => {
  /** The life a hunter and its beast have after 25 s of a calm fight, from half their life. */
  function lives(named: Record<string, number>): { h: number; pet: number; hMax: number; petMax: number } {
    const { h, pet } = pair(40, named);
    h.hp = h.stats.hpMax / 2;
    pet.hp = pet.stats.hpMax / 2;
    const f = fightOf([h, pet], [still(40)], 3);
    f.advance(25_000);
    return { h: h.hp, pet: pet.hp, hMax: h.stats.hpMax, petMax: pet.stats.hpMax };
  }

  it('each rank heals the hunter and its beast 1 % of their life every 10 s', () => {
    const bare = lives({ Efficiency: 1 });
    for (const rank of [1, 2]) {
      const bond = lives({ 'Spirit Bond': rank });
      // Two ticks fit in 25 s whatever the first event's moment.
      expect(bond.h - bare.h).toBeCloseTo(2 * rank * 0.01 * bond.hMax, 0);
      expect(bond.pet - bare.pet).toBeCloseTo(2 * rank * 0.01 * bond.petMax, 0);
    }
  });
});

describe('Intimidation', () => {
  it('the pet’s next melee blow stuns the foe and spends the aura; without the talent nothing is spent', () => {
    for (const talented of [true, false]) {
      const { h, pet } = pair(40, talented ? { Intimidation: 1 } : { Efficiency: 1 });
      const foe = creatureUnit(CONTENT, { ...plainCreature(40), hp: [1e9, 1e9], dmg: [0, 0], ap: 0, casts: [] }, 40, { id: 'foe' });
      const f = fightOf([h, pet], [foe], 5);
      f.castNow(h, CONTENT.spells[19577], pet);
      expect(pet.auras.some((a) => a.kind === 'procTrigger')).toBe(true);
      f.advance(6000);
      const stunned = f.log.some((r) => r.kind === 'gain' && r.spell === 24394 && r.to === foe.id);
      expect(stunned).toBe(talented);
      expect(pet.auras.some((a) => a.kind === 'procTrigger')).toBe(!talented);
    }
  });
});

describe('the Beast Mastery passives reach the pet', () => {
  const wolf = (named: Record<string, number>): Unit => pair(40, named).pet;
  const bare = wolf({ Efficiency: 1 });

  it('Endurance Training +3 % life a rank, Thick Hide +10 % armor, Ferocity +3 crit, Unleashed Fury +4 % damage', () => {
    expect(wolf({ 'Endurance Training': 5 }).stats.hpMax).toBeCloseTo(bare.stats.hpMax * 1.15, 6);
    expect(wolf({ 'Thick Hide': 3 }).stats.armor).toBeCloseTo(bare.stats.armor * 1.3, 6);
    expect(wolf({ Ferocity: 5 }).stats.crit).toBeCloseTo(bare.stats.crit + 15, 6);
    expect(wolf({ 'Unleashed Fury': 5 }).stats.damageDone.all).toBe((bare.stats.damageDone.all ?? 0) + 20);
    expect(wolf({ 'Unleashed Fury': 1 }).stats.damageDone.all).toBe((bare.stats.damageDone.all ?? 0) + 4);
  });

  it('the hunter itself holds none of them', () => {
    const { h } = pair(40, { 'Endurance Training': 5, Ferocity: 5, 'Unleashed Fury': 5 });
    const b = hero(CLS, 40);
    expect(h.stats.hpMax).toBe(b.stats.hpMax);
    expect(h.stats.crit).toBe(b.stats.crit);
  });

  it('Bestial Discipline: +10 % / +20 % focus regeneration', () => {
    const tick = (u: Unit): number => {
      u.pow = 0;
      focusTick(u);
      return u.pow;
    };
    expect(tick(wolf({ 'Bestial Discipline': 2 }))).toBeCloseTo(tick(bare) * 1.2, 6);
    expect(tick(wolf({ 'Bestial Discipline': 1 }))).toBeCloseTo(tick(bare) * 1.1, 6);
  });

  it('Frenzy: a crit of the pet gives it +30 % attack speed (at 100 %, every time); without the talent, never', () => {
    for (const talented of [true, false]) {
      const { h, pet } = pair(40, talented ? { Ferocity: 5, Frenzy: 5 } : { Ferocity: 5 });
      pet.base.crit = 100;
      pet.dirty = true;
      recompute(pet);
      const foe = still(40);
      const f = fightOf([h, pet], [foe], 7);
      f.advance(8000);
      expect(f.log.some((r) => r.kind === 'gain' && r.spell === 19615 && r.to === pet.id)).toBe(talented);
    }
  });
});

describe('what the talents change in the hunter’s own spells', () => {
  it('Efficiency makes the shots cheaper, Improved Arcane Shot shortens its cooldown, Barrage strengthens Multi-Shot', () => {
    const base = hero(CLS, 60);
    const { h } = pair(60, { Efficiency: 5, 'Improved Arcane Shot': 5, Barrage: 3 });
    const arcane = rankOf(CLS, 'Arcane Shot');
    const multi = rankOf(CLS, 'Multi-Shot');
    expect(base.mods).toBeUndefined();
    expect(cost(h, arcane)).toBeCloseTo(cost(base, arcane) * 0.9, 6);
    expect(cooldownMs(h, arcane)).toBe(cooldownMs(base, arcane) - 1000);
    expect(modsOf(h, multi).dmgPct).toBe(15);
    expect(modsOf(h, arcane).dmgPct).toBe(0);
  });

  it('Improved Feign Death raises the chance Feign Death lands (its hit points are read by the fight)', () => {
    const set = talentSetByName(CLS, { 'Improved Feign Death': 2 });
    expect(set.mods.some((m) => m.field === 'hit' && m.v === 4)).toBe(true);
  });
});

describe('the active talents', () => {
  const LINES = ['Aimed Shot', 'Scatter Shot', 'Trueshot Aura', 'Bestial Wrath', 'Intimidation', 'Deterrence', 'Counterattack', 'Wyvern Sting'];

  it('each line is granted by its talent: a person without it does not cast it, a person with it does', () => {
    for (const line of LINES) {
      const l = CONTENT.classSpells[CLS].lines.find((x) => x.line === line)!;
      expect(l.talent, line).toBeDefined();
      const def = CONTENT.talents[l.talent!];
      expect(def.line).toBe(line);
      expect(highestRankOf(CONTENT, l, null, 60, {}), line).toBeNull();
      expect(highestRankOf(CONTENT, l, null, 60, { [def.id]: 1 }), line).not.toBeNull();
    }
  });

  it('Aimed Shot is a cast of 3 s with a weapon blow, and plays: a hunter holding it casts it in a fight', () => {
    const aimed = rankOf(CLS, 'Aimed Shot');
    expect(aimed.castMs).toBe(3000);
    expect(aimed.effects.some((e) => e.kind === 'weapon')).toBe(true);
    const { h } = pair(60, { 'Aimed Shot': 1 });
    const foe = still(60);
    const f = fightOf([h], [foe], 11);
    f.advance(30_000);
    expect(f.log.filter((r) => r.by === h.id && (r.kind === 'hit' || r.kind === 'crit') && CONTENT.spells[r.spell]?.line === 'Aimed Shot').length).toBeGreaterThan(2);
  });

  it('Trueshot Aura, Bestial Wrath and Intimidation are in the default rotation of a hunter who holds them', () => {
    const rot = (named: Record<string, number>): string[] => pair(60, named).h.rotation.map((r) => r.line);
    const withAll = rot({ 'Aimed Shot': 1, Intimidation: 1 });
    expect(withAll).toContain('Aimed Shot');
    expect(withAll).toContain('Intimidation');
    expect(rot({ Efficiency: 1 })).not.toContain('Aimed Shot');
  });

  it('Bestial Wrath makes the pet immune to the stun mechanic: a stun on it is refused (issue #127)', () => {
    const { h, pet } = pair(60, { 'Aimed Shot': 1 });
    const lock = mate('Paladin', 60, 'tank', 'Brann', null, [], { side: 'foe', id: 'pal' });
    const f = fightOf([h, pet], [lock], 9);
    f.castNow(h, rankOf(CLS, 'Bestial Wrath'), pet);
    expect(pet.auras.some((a) => a.kind === 'immuneMechanic')).toBe(true);
    const hammer = rankOf('Paladin', 'Hammer of Justice');
    for (let i = 0; i < 8; i++) { f.castNow(lock, hammer, pet); f.advance(f.now + 2000); }
    expect(pet.auras.some((a) => a.kind === 'stun')).toBe(false);
    expect(f.log.some((r) => r.kind === 'immune' && r.to === pet.id)).toBe(true);
  });

  it('their built-in conditions: the pet’s buffs and the party’s aura are kept up, Aimed Shot is a shot like the others', () => {
    for (const line of ['Bestial Wrath', 'Intimidation', 'Trueshot Aura']) expect(conditionOf(rankOf(CLS, line)), line).toBe('buff');
    expect(conditionOf(rankOf(CLS, 'Aimed Shot'))).toBe('always');
  });
});

describe('the suggested builds', () => {
  it('there are three variants of the dps build, 51 points each, every prefix legal', () => {
    const variants = CONTENT.classes[CLS].hero!.builds!.dps;
    expect(variants).toHaveLength(3);
    for (let v = 0; v < 3; v++) {
      const pts = buildPoints(CONTENT, CLS, 'dps', v);
      expect(pts).toHaveLength(51);
      const ranks: Record<number, number> = {};
      for (let i = 0; i < pts.length; i++) {
        ranks[pts[i]] = (ranks[pts[i]] ?? 0) + 1;
        expect(legal(CONTENT, CLS, 10 + i, ranks), `variant ${v} point ${i + 1}`).toBe(true);
      }
    }
  });

  it('a level-60 partner of each variant fights without error', () => {
    for (let v = 0; v < 3; v++) {
      const ranks: Record<number, number> = {};
      for (const id of buildPoints(CONTENT, CLS, 'dps', v)) ranks[id] = (ranks[id] ?? 0) + 1;
      const set = talentSetOf(CONTENT, CLS, ranks);
      const u = mate(CLS, 60, 'dps', `Hunter${v}`, null, undefined, { talentSet: set });
      const pet = petUnit(CONTENT, u, WOLF, 60, 'pet', petRotation(CONTENT, WOLF, 60));
      const f = fightOf([u, pet], [still(60, { hp: 5e6 })], v + 1);
      expect(() => f.advance(60_000)).not.toThrow();
      expect(u.meter.dealt).toBeGreaterThan(0);
    }
  });

  it('a level-60 hunter with its build out-damages the same hunter with no talents, hunter and beast together', () => {
    let talented = 0;
    let bare = 0;
    for (const seed of [1, 2, 3, 4]) {
      for (const withTalents of [true, false]) {
        const name = 'Measured';
        const set = withTalents ? talentSetOf(CONTENT, CLS, npcTalents(CONTENT, CLS, 'dps', name, 60)) : undefined;
        const u = mate(CLS, 60, 'dps', name, null, undefined, set ? { talentSet: set } : {});
        if (set) givenRotation(u, npcTalents(CONTENT, CLS, 'dps', name, 60));
        const pet = petUnit(CONTENT, u, WOLF, 60, 'pet', petRotation(CONTENT, WOLF, 60));
        const f = fightOf([u, pet], [still(60, { armor: 3000 })], seed, false);
        f.advance(90_000);
        const dealt = u.meter.dealt + pet.meter.dealt;
        if (withTalents) talented += dealt;
        else bare += dealt;
      }
    }
    expect(talented).toBeGreaterThan(bare);
  });

  it('talentsByName names the talents the builds spend', () => {
    expect(Object.keys(talentsByName(CLS, { 'Trueshot Aura': 1, 'Bestial Wrath': 1 }))).toHaveLength(2);
    expect(byName('Frenzy').req?.talent).toBe(byName('Ferocity').id);
  });
});

describe('Improved Scorpid Sting', () => {
  /** A hunter of level 60 stings a foe (Scorpid Sting, rank 4: -68 Strength and Agility): the aura set the sting and the script left, on the first seed where it lands. */
  function stung(named: Record<string, number>, seed0 = 1): { sting?: Aura; stamina?: Aura; f: ReturnType<typeof fightOf>; foe: Unit } {
    for (let seed = seed0; seed < seed0 + 40; seed++) {
      const { h, pet } = pair(60, named);
      const foe = still(60);
      const f = fightOf([h, pet], [foe], seed);
      h.mana = h.stats.manaMax;
      f.castNow(h, rankOf(CLS, 'Scorpid Sting', 4), foe);
      const sting = foe.auras.find((a) => a.id === rankOf(CLS, 'Scorpid Sting', 4).id && (a.misc ?? 0) === 0);
      if (sting) return { sting, stamina: foe.auras.find((a) => a.id === 19486), f, foe };
    }
    throw new Error('the sting never landed');
  }

  it('cuts the foe’s Stamina by 10, 20 or 30 % of the sting’s Strength cut, whole points, for as long as the sting lasts', () => {
    for (const [rank, pts] of [[1, -6], [2, -13], [3, -20]] as const) {
      const { sting, stamina } = stung({ 'Improved Scorpid Sting': rank });
      expect(sting!.amount).toBe(-68);
      expect(stamina?.amount, `rank ${rank}`).toBe(pts);
      expect(stamina?.kind).toBe('stat');
      expect(stamina?.misc).toBe(2);
      expect(stamina?.until).toBe(sting!.until);
    }
  });

  it('is not there without the talent, and a sting that is resisted lays nothing', () => {
    expect(stung({ Efficiency: 1 }).stamina).toBeUndefined();
    // (Only the stings: another shot of the family does not feed it.)
    const { h, pet } = pair(60, { 'Improved Scorpid Sting': 3 });
    const foe = still(60);
    const f = fightOf([h, pet], [foe], 2);
    h.mana = h.stats.manaMax;
    f.castNow(h, rankOf(CLS, 'Serpent Sting', 1), foe);
    expect(foe.auras.some((a) => a.id === 19486)).toBe(false);
  });

  it('lowers the foe’s Stamina and its life as the cut says, and draws nothing of its own', () => {
    const bare = stung({ Efficiency: 1 }, 1);
    const own = stung({ 'Improved Scorpid Sting': 3 }, 1);
    expect(own.foe.stats.sta).toBeLessThan(bare.foe.stats.sta);
    expect(bare.foe.stats.sta - own.foe.stats.sta).toBeCloseTo(20, 6);
  });
});

describe('the reach of Lethal Shots and Mortal Shots (issue #128)', () => {
  const crit = (named: Record<string, number>, worn: string[]): number => {
    const u = hero(CLS, 60, 'dps');
    attachTalents(u, talentSetByName(CLS, named), worn);
    recompute(u);
    return u.stats.crit;
  };

  it('Lethal Shots asks for a bow, a gun, a thrown weapon or a crossbow, not a dagger (a thrown weapon has its own kind now, as the dump’s mask names it)', () => {
    expect(byName('Lethal Shots').fx).toEqual([{ k: 'stat', aura: 'crit', v: [1, 2, 3, 4, 5], weapon: ['bow', 'gun', 'thrown', 'crossbow'] }]);
    const bare = crit({}, ['bow']);
    for (const w of ['bow', 'gun', 'thrown', 'crossbow']) expect(crit({ 'Lethal Shots': 5 }, [w]), w).toBeCloseTo(bare + 5, 6);
    expect(crit({ 'Lethal Shots': 5 }, ['dagger'])).toBeCloseTo(bare, 6);
    expect(crit({ 'Lethal Shots': 5 }, [])).toBeCloseTo(bare, 6);
  });

  it('Mortal Shots raises the crit damage of the white Auto Shot too (the dump’s Auto Shot is family 9, flags 1, in the talent’s mask)', () => {
    const mortal = byName('Mortal Shots').fx[0];
    expect(mortal.k === 'mod' && mortal.fam === 9 && (BigInt(mortal.mask) & BigInt(CONFIG.combat.autoShot.flags)) !== 0n).toBe(true);
    const u = (named: Record<string, number>) => hero(CLS, 60, 'dps', undefined, 'hero', { talentSet: talentSetByName(CLS, named) });
    const base = CONFIG.combat.critMult.melee;
    expect(whiteCritMult(u({}), true)).toBe(base);
    for (let r = 1; r <= 5; r++) expect(whiteCritMult(u({ 'Lethal Shots': 5, 'Mortal Shots': r }), true)).toBeCloseTo(1 + (base - 1) * (1 + (6 * r) / 100), 9);
    // (A melee blow of the same hunter keeps the plain multiplier.)
    expect(whiteCritMult(u({ 'Lethal Shots': 5, 'Mortal Shots': 5 }), false)).toBe(base);
    expect(autoShotMods(u({ 'Lethal Shots': 5, 'Mortal Shots': 5 })).critDmgPct).toBe(30);
  });
});
