import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import type { SpellDef } from '../../../src/content/types.ts';
import { applyForm, creatureUnit, recompute, talentSetOf, type Fight, type Unit } from '../../../src/sim/combat/index.ts';
import { weaponDamageAt } from '../../../src/sim/combat/damage.ts';
import { attachTalents, compileTalents, modsOf } from '../../../src/sim/combat/mods.ts';
import { castBlock, castTime, cooldownMs, cost, durationMs, highestKnown } from '../../../src/sim/combat/spells.ts';
import { SCRIPTS } from '../../../src/sim/combat/talent-scripts/index.ts';
import { npcTalents, pointsAt } from '../../../src/sim/talents.ts';
import { talentText } from '../../../src/ui/talent-text.ts';
import { TEXT } from '../../../src/ui/talent-text/warrior.ts';
import { CONTENT } from '../helpers/content.ts';
import { dummy, fightOf, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentSetByName, talentsByName, picksOfBuild } from '../helpers/talents.ts';

/*
 * The warrior's talents (issue #1, the Guerrier lane): every talent compiles at every rank, the hand-table effects and the scripts do what Classic says
 * (Anger Management, Anticipation, Dual Wield Specialization, Deep Wounds, Enrage, Flurry, Bloodthirst, Shield Slam, Last Stand, Sweeping Strikes, the two
 * weapon specializations, Death Wish's armor), the active talents' lines are the talent's, the builds are legal and play, and a build beats no talents.
 * It reads the regenerated world (`npm run import:cmangos -- build`).
 */

const warriorTalents = Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((b) => b.id === t.tab)?.cls === 'Guerrier');
const line = (name: string): SpellDef => rankOf('Guerrier', name);
const set = (named: Record<string, number>) => talentSetByName('Guerrier', named);

/** A fight of a warrior against dummies, the warrior free to swing (no rotation: the white blows and what the test casts). */
function arena(u: Unit, foes: Unit[], seed = 1): Fight {
  u.rotation = [];
  return fightOf([u], foes, seed);
}

const auraOf = (u: Unit, id: number) => u.auras.find((a) => a.id === id);

describe('the warrior’s talents compile', () => {
  it('has 52 talents of Classic in three trees, none pending', () => {
    expect(CONTENT.talentTabs.filter((t) => t.cls === 'Guerrier').map((t) => t.name)).toEqual(['Arms', 'Fury', 'Protection']);
    expect(warriorTalents).toHaveLength(52);
    const others = warriorTalents.filter((t) => t.none?.includes('other')).map((t) => t.name).sort();
    // (The one talent with a part the game lacks, with its reason in the hand table.)
    expect(others).toEqual(['Tactical Mastery']);
  });

  it('every talent compiles alone at every rank', () => {
    for (const t of warriorTalents) {
      for (let r = 1; r <= t.ranks.length; r++) expect(() => talentSetOf(CONTENT, 'Guerrier', { [t.id]: r }), `${t.name} ${r}`).not.toThrow();
    }
  });

  it('every script the hand table names is written, and has its French sentence', () => {
    const ids = new Set(warriorTalents.flatMap((t) => t.fx.flatMap((f) => (f.k === 'script' ? [f.id] : []))));
    // (Tactical Mastery's script is written before the import wires it: its sentence waits in TEXT.)
    expect([...ids].sort()).toEqual(Object.keys(TEXT).filter((k) => k !== 'warrior.tacticalMastery').sort());
    for (const id of ids) {
      expect(SCRIPTS[id], id).toBeDefined();
      expect(TEXT[id](5, 0), id).toMatch(/\S/);
    }
  });

  it('the world with its builds validates clean', () => {
    expect(validateContent(CONTENT)).toEqual([]);
  });
});

describe('the passive scripts', () => {
  it('Anticipation adds 2 points of Defense a rank', () => {
    const none = hero('Guerrier', 40, 'tank');
    for (let r = 1; r <= 5; r++) {
      const u = hero('Guerrier', 40, 'tank', undefined, 'hero', { talentSet: set({ Anticipation: r }) });
      expect(u.stats.defense - none.stats.defense, `rank ${r}`).toBe(2 * r);
    }
  });

  it('Dual Wield Specialization adds 5 percent a rank to the off hand’s blows alone', () => {
    const base = hero('Guerrier', 40, 'dps');
    const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set({ 'Dual Wield Specialization': 5 }) });
    expect(u.stats.offHandPct).toBe(25);
    const w = u.stats.mainHand!;
    expect(weaponDamageAt(u, w, 10, { offHand: true }) / weaponDamageAt(base, w, 10, { offHand: true })).toBeCloseTo(1.25, 6);
    expect(weaponDamageAt(u, w, 10)).toBeCloseTo(weaponDamageAt(base, w, 10), 6);
  });

  it('Anger Management gives about one rage every 3 seconds in a fight', () => {
    const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set({ 'Anger Management': 1 }) });
    u.autoMelee = false;
    const f = arena(u, [dummy(40)]);
    u.pow = 0;
    f.advance(30_000);
    // 0.9 rage per 3 s: 9 in 30 s.
    expect(u.pow).toBeGreaterThan(8);
    expect(u.pow).toBeLessThan(10);
    const bare = hero('Guerrier', 40, 'dps');
    bare.autoMelee = false;
    const g = arena(bare, [dummy(40)]);
    bare.pow = 0;
    g.advance(30_000);
    expect(bare.pow).toBe(0);
  });

  it('the two weapon specializations count only their own hold', () => {
    const two = compileTalents(CONTENT, 'Guerrier', talentsByName('Guerrier', { 'Two-Handed Weapon Specialization': 5, 'One-Handed Weapon Specialization': 5 }));
    const dmgOf = (worn: string[]): number => {
      const u = hero('Guerrier', 40, 'dps');
      attachTalents(u, two, worn);
      recompute(u);
      return u.stats.damageDone.physical ?? 0;
    };
    expect(dmgOf(['sword', 'twoHand'])).toBe(5);
    expect(dmgOf(['sword', 'oneHand'])).toBe(10);
    expect(dmgOf([])).toBe(0);
  });
});

describe('the procs and the charged auras', () => {
  const enrage = [12880, 14201, 14202, 14203, 14204];
  const flurry = [12966, 12967, 12968, 12969, 12970];

  it('Enrage: a critical hit taken lays 5 percent more damage a rank on 12 blows', () => {
    for (let r = 1; r <= 5; r++) {
      const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set({ Enrage: r }) });
      const foe = dummy(40);
      const f = arena(u, [foe]);
      const before = u.stats.damageDone.physical ?? 0;
      f.fire(u, foe, 'hitTaken', undefined, false);
      expect(auraOf(u, enrage[r - 1]), `rank ${r}, no crit`).toBeUndefined();
      f.fire(u, foe, 'hitTaken', undefined, true);
      const a = auraOf(u, enrage[r - 1]);
      expect(a?.charges, `rank ${r}`).toBe(12);
      expect(a?.amount).toBe(5 * r);
      expect((u.stats.damageDone.physical ?? 0) - before).toBe(5 * r);
      // The twelve blows spend it.
      for (let i = 0; i < 11; i++) f.fire(u, foe, 'meleeHit', undefined, false);
      expect(auraOf(u, enrage[r - 1])?.charges).toBe(1);
      f.fire(u, foe, 'meleeHit', undefined, false);
      expect(auraOf(u, enrage[r - 1])).toBeUndefined();
      expect(u.stats.damageDone.physical ?? 0).toBe(before);
    }
  });

  it('Flurry: a critical blow gives 5 percent more speed a rank plus 5 on 3 blows, and the crit itself does not spend it', () => {
    for (let r = 1; r <= 5; r++) {
      const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set({ Flurry: r }) });
      const foe = dummy(40);
      const f = arena(u, [foe]);
      const before = u.stats.haste;
      f.fire(u, foe, 'meleeHit', undefined, false);
      expect(auraOf(u, flurry[r - 1]), `rank ${r}, no crit`).toBeUndefined();
      f.fire(u, foe, 'meleeHit', undefined, true);
      expect(auraOf(u, flurry[r - 1])?.charges, `rank ${r}`).toBe(3);
      expect(u.stats.haste - before).toBeCloseTo((5 + 5 * r) / 100, 6);
      f.fire(u, foe, 'meleeHit', undefined, false);
      f.fire(u, foe, 'meleeHit', undefined, false);
      expect(auraOf(u, flurry[r - 1])?.charges).toBe(1);
      f.fire(u, foe, 'meleeHit', undefined, false);
      expect(auraOf(u, flurry[r - 1])).toBeUndefined();
      expect(u.stats.haste).toBeCloseTo(before, 6);
    }
  });

  it('Deep Wounds: a crit lays a bleed worth 20, 40 or 60 percent of the average blow over its 12 seconds', () => {
    const totals: number[] = [];
    for (let r = 1; r <= 3; r++) {
      const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set({ 'Deep Wounds': r }) });
      const foe = dummy(40);
      const f = arena(u, [foe]);
      f.fire(u, foe, 'meleeHit', undefined, false);
      expect(auraOf(foe, 12721), `rank ${r}, no crit`).toBeUndefined();
      // (Classic's bleed cannot miss or be resisted: the first crit lays it, drawing from none of the fight's streams.)
      const state = [f.rng.state, f.procRng.state];
      f.fire(u, foe, 'meleeHit', undefined, true);
      expect([f.rng.state, f.procRng.state], `rank ${r}`).toEqual(state);
      const a = auraOf(foe, 12721);
      expect(a, `rank ${r}`).toBeDefined();
      const w = u.stats.mainHand!;
      const avg = (w.min + w.max) / 2 + (u.stats.ap / 14) * (w.speedMs / 1000);
      totals.push(a!.amount * 4);
      expect(a!.amount * 4).toBeCloseTo((avg * 20 * r) / 100, 6);
    }
    expect(totals[2] / totals[0]).toBeCloseTo(3, 6);
    // Without a weapon of the kinds the dump lists, the talent holds nothing.
    const bare = hero('Guerrier', 40, 'dps');
    attachTalents(bare, set({ 'Deep Wounds': 3 }), []);
    expect(bare.scripts).toBeUndefined();
  });

  it('Sweeping Strikes: the next 5 blows also strike another foe for the same damage', () => {
    const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set({ 'Sweeping Strikes': 1 }) });
    const a = dummy(40, { id: 'a' });
    const b = dummy(40, { id: 'b' });
    const spell = line('Sweeping Strikes');
    const f = arena(u, [a, b]);
    u.pow = 100;
    f.castNow(u, spell, a);
    const aura = auraOf(u, spell.id);
    expect(aura?.charges).toBe(5);
    f.advance(40_000);
    expect(auraOf(u, spell.id)).toBeUndefined();
    expect(b.meter.taken).toBeGreaterThan(0);
    // Five blows, so the second foe took about as much as five of the first's.
    expect(b.meter.taken).toBeGreaterThan(0.1 * a.meter.taken);
    const lone = hero('Guerrier', 40, 'dps');
    const c = dummy(40, { id: 'c' });
    const d = dummy(40, { id: 'd' });
    const g = arena(lone, [c, d]);
    g.advance(40_000);
    expect(d.meter.taken).toBe(0);
  });
});

describe('the active talents', () => {
  const lines = ['Mortal Strike', 'Bloodthirst', 'Shield Slam', 'Concussion Blow', 'Piercing Howl', 'Death Wish', 'Sweeping Strikes', 'Last Stand'];
  const talentOf = (name: string) => warriorTalents.find((t) => t.line === name)!;

  it('are the talent’s lines: a hero with the talent has the spell, one without has none', () => {
    for (const name of lines) {
      const t = talentOf(name);
      expect(t, name).toBeDefined();
      expect(highestKnown(CONTENT, 'Guerrier', name, null, 60, { [t.id]: 1 }), name).not.toBeNull();
      expect(highestKnown(CONTENT, 'Guerrier', name, null, 60, {}), name).toBeNull();
    }
  });

  it('Mortal Strike hits for the weapon and halves the healing its victim gets', () => {
    const u = hero('Guerrier', 60, 'dps', undefined, 'hero', { talentSet: set({ 'Mortal Strike': 1 }) });
    const foe = dummy(60);
    const f = arena(u, [foe]);
    u.pow = 100;
    const ms = line('Mortal Strike');
    expect(ms.effects.some((e) => e.kind === 'aura' && e.aura === 'healingTakenPct' && e.min === -50)).toBe(true);
    f.castNow(u, ms, foe);
    const a = foe.auras.find((x) => x.kind === 'healingTakenPct');
    if (a) expect(a.amount).toBe(-50);
    else expect(foe.meter.taken + f.log.filter((r) => r.kind === 'miss' || r.kind === 'dodge' || r.kind === 'parry').length).toBeGreaterThan(0);
  });

  it('Bloodthirst hits for 45 percent of the attack power and heals the next 5 blows', () => {
    const bt = line('Bloodthirst');
    const e = bt.effects[0];
    expect(e).toMatchObject({ kind: 'damage', min: 0, max: 0, apCoef: 0.45 });
    const u = hero('Guerrier', 60, 'dps', undefined, 'hero', { talentSet: set({ Bloodthirst: 1 }) });
    u.base.ap = 1000;
    u.base.crit = 0;
    recompute(u);
    const foe = dummy(60);
    const f = arena(u, [foe]);
    u.pow = 100;
    u.hp = u.stats.hpMax / 2;
    f.castNow(u, bt, foe);
    const aura = u.auras.find((a) => a.kind === 'procTrigger' && a.spell.name === 'Bloodthirst');
    expect(aura?.charges).toBe(5);
    // Five blows of the next 8 seconds, each heals; the sixth finds the aura spent.
    for (let i = 0; i < 6; i++) f.fire(u, foe, 'meleeHit', undefined, false);
    const heals = f.log.filter((r) => r.kind === 'heal' && r.by === u.id && r.spell > 23879 && r.spell < 23892);
    expect(heals).toHaveLength(5);
    expect(u.auras.some((a) => a.kind === 'procTrigger')).toBe(false);
    // Without the talent's script the line still lays the aura, but nothing spends it.
    const bare = hero('Guerrier', 60, 'dps');
    const f2 = arena(bare, [dummy(60)]);
    bare.pow = 100;
    bare.hp = bare.stats.hpMax / 2;
    f2.castNow(bare, bt, f2.foes[0]);
    f2.advance(20_000);
    expect(f2.log.filter((r) => r.kind === 'heal' && r.by === bare.id)).toHaveLength(0);
  });

  it('Shield Slam adds the shield’s block value and wants a shield', () => {
    const u = hero('Guerrier', 60, 'tank', undefined, 'hero', { talentSet: set({ 'Shield Slam': 1 }) });
    u.base.blockValue = 120;
    recompute(u);
    const slam = line('Shield Slam');
    expect(slam.needsShield).toBe(true);
    expect(modsOf(u, slam).ptsFlat).toBe(u.stats.blockValue);
    expect(modsOf(u, line('Heroic Strike')).ptsFlat).toBe(0);
    const foe = dummy(60);
    const f = arena(u, [foe]);
    u.shield = false;
    expect(castBlock(u, slam, f)).toBe('gear');
    u.shield = true;
    u.pow = 100;
    expect(castBlock(u, slam, f)).toBeNull();
    u.shield = undefined;
    expect(castBlock(u, slam, f)).toBeNull();
    // The spell’s own damage plus the block value, so a bigger shield hits harder.
    const taken = (bv: number): number => {
      const w = hero('Guerrier', 60, 'tank', undefined, 'hero', { talentSet: set({ 'Shield Slam': 1 }) });
      w.base.blockValue = bv;
      w.base.crit = 0;
      recompute(w);
      const t = dummy(60);
      const g = arena(w, [t]);
      w.autoMelee = false;
      w.pow = 100;
      g.castNow(w, slam, t);
      return t.meter.taken;
    };
    const small = taken(0);
    const big = taken(1000);
    if (small > 0 && big > 0) expect(big).toBeGreaterThan(small);
  });

  it('Death Wish adds 20 percent damage and takes 20 percent of the armor', () => {
    const u = hero('Guerrier', 60, 'dps', undefined, 'hero', { talentSet: set({ 'Death Wish': 1 }) });
    u.base.armor = 3000;
    recompute(u);
    const armor = u.stats.armor;
    const dmg = u.stats.damageDone.physical ?? 0;
    const f = arena(u, [dummy(60)]);
    u.pow = 100;
    f.castNow(u, line('Death Wish'), f.foes[0]);
    expect(u.stats.armor).toBeCloseTo(armor * 0.8, 6);
    expect((u.stats.damageDone.physical ?? 0) - dmg).toBe(20);
  });

  it('Death Wish makes the warrior immune to fear: a fear on him is refused and one he has is taken off (issue #127)', () => {
    const u = hero('Guerrier', 60, 'dps', [], 'hero');
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const f = fightOf([u], [lock], 4);
    const terrify = CONTENT.spells[7399];
    for (let i = 0; i < 8 && !u.auras.some((x) => x.kind === 'fear'); i++) { f.castNow(lock, terrify, u); f.advance(f.now + 2000); }
    expect(u.auras.some((x) => x.kind === 'fear')).toBe(true);
    f.castNow(u, line('Death Wish'), u);
    expect(u.auras.some((x) => x.kind === 'fear')).toBe(false);
    for (let i = 0; i < 6; i++) { f.castNow(lock, terrify, u); f.advance(f.now + 2000); }
    expect(u.auras.some((x) => x.kind === 'fear')).toBe(false);
  });

  it('Last Stand gives 30 percent of the life now and as maximum for 20 seconds', () => {
    const u = hero('Guerrier', 60, 'tank', undefined, 'hero', { talentSet: set({ 'Last Stand': 1 }) });
    const max = u.stats.hpMax;
    u.hp = max * 0.4;
    const f = arena(u, [dummy(60)]);
    f.castNow(u, line('Last Stand'), u);
    expect(u.stats.hpMax).toBeCloseTo(max * 1.3, 4);
    expect(u.hp).toBeCloseTo(max * 0.7, 4);
    f.advance(21_000);
    expect(u.stats.hpMax).toBeCloseTo(max, 4);
    expect(u.hp).toBeLessThanOrEqual(max + 1e-6);
  });

  it('Concussion Blow stuns for 5 seconds and Piercing Howl slows the foes it reaches', () => {
    expect(line('Concussion Blow').effects.some((e) => e.kind === 'aura' && e.aura === 'stun')).toBe(true);
    expect(durationMs(hero('Guerrier', 60, 'tank'), line('Concussion Blow'))).toBe(5000);
    expect(line('Piercing Howl').effects.some((e) => e.kind === 'aura' && e.aura === 'slow')).toBe(true);
  });
});

describe('the spell modifiers', () => {
  it('cost less, last longer and recover sooner as Classic says', () => {
    const base = hero('Guerrier', 60, 'tank');
    const u = hero('Guerrier', 60, 'tank', undefined, 'hero', { talentSet: set({ 'Improved Heroic Strike': 3, 'Improved Shield Wall': 2, 'Improved Taunt': 2, 'Improved Thunder Clap': 3, 'Improved Execute': 2 }) });
    const hs = line('Heroic Strike');
    expect(cost(u, hs)).toBe(cost(base, hs) - 3);
    expect(cost(u, line('Thunder Clap'))).toBe(cost(base, line('Thunder Clap')) - 4);
    expect(cost(u, line('Execute'))).toBe(cost(base, line('Execute')) - 5);
    expect(durationMs(u, line('Shield Wall'))).toBe(durationMs(base, line('Shield Wall')) + 5000);
    expect(cooldownMs(u, line('Taunt'))).toBe(cooldownMs(base, line('Taunt')) - 2000);
  });
});

describe('Tactical Mastery', () => {
  const stance = (v?: number): Unit => {
    const u = hero('Guerrier', 40, 'dps');
    u.power = 'rage'; u.pow = 60;
    if (v !== undefined) (u.scripts ??= []).push({ id: 'warrior.tacticalMastery', script: SCRIPTS['warrior.tacticalMastery'], v, v2: 0, spells: {} });
    applyForm(u, 'battle');
    u.pow = 60;
    applyForm(u, 'defensive');
    return u;
  };
  it('a change of stance empties the rage, down to the talent’s value with it', () => {
    expect(stance().pow).toBe(0);
    expect(stance(15).pow).toBe(15);
  });
});

describe('the rage and life talents', () => {
  const rageOf = (named: Record<string, number>, name: string): number => {
    const u = hero('Guerrier', 40, 'dps', undefined, 'hero', { talentSet: set(named) });
    const foe = dummy(40);
    const f = arena(u, [foe]);
    u.pow = 0;
    u.autoMelee = false;
    f.castNow(u, line(name), foe);
    return u.pow;
  };

  it('Improved Charge adds 3 rage a rank to Charge and Improved Bloodrage 2 then 5 to Bloodrage', () => {
    expect(rageOf({ 'Improved Charge': 2 }, 'Charge') - rageOf({}, 'Charge')).toBe(6);
    expect(rageOf({ 'Improved Charge': 1 }, 'Charge') - rageOf({}, 'Charge')).toBe(3);
    expect(rageOf({ 'Improved Bloodrage': 1 }, 'Bloodrage') - rageOf({}, 'Bloodrage')).toBe(2);
    expect(rageOf({ 'Improved Bloodrage': 2 }, 'Bloodrage') - rageOf({}, 'Bloodrage')).toBe(5);
  });

  it('Blood Craze heals 1, 2 or 3 percent of the life after a critical hit taken', () => {
    const u = hero('Guerrier', 40, 'tank', undefined, 'hero', { talentSet: set({ 'Blood Craze': 3 }) });
    const foe = dummy(40);
    const f = arena(u, [foe]);
    u.hp = u.stats.hpMax / 2;
    const before = u.hp;
    f.fire(u, foe, 'hitTaken', undefined, true);
    f.advance(7000);
    expect(((u.hp - before) / u.stats.hpMax) * 100).toBeCloseTo(3, 4);
  });
});

describe('the builds', () => {
  const roles = ['tank', 'dps'] as const;

  it('are two variants a role, 51 points each, played by a level-60 partner without error', () => {
    for (const role of roles) {
      const variants = CONTENT.classes.Guerrier.hero!.builds![role]!;
      expect(variants).toHaveLength(2);
      for (const picks of variants) expect(picksOfBuild(picks).reduce((n, p) => n + Number(p.split(':')[1]), 0)).toBe(51);
      for (const name of ['Brudin', 'Alvia', 'Torvald', 'Mira', 'Gorak', 'Elwin']) {
        const talents = npcTalents(CONTENT, 'Guerrier', role, name, 60);
        expect(Object.values(talents).reduce((n, r) => n + r, 0)).toBe(pointsAt(CONTENT, 60));
        const u = mate('Guerrier', 60, role, name, null, undefined, { talentSet: talentSetOf(CONTENT, 'Guerrier', talents) });
        const foe = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'foe', name: 'Foe' });
        const f = fightOf([u], [foe], 3, false);
        expect(() => f.run(120_000)).not.toThrow();
      }
    }
  });

  it('beat no talents at all: the dps deals more and the tank takes less in the same fights', () => {
    const play = (role: 'tank' | 'dps', withTalents: boolean): { dealt: number; taken: number } => {
      let dealt = 0;
      let taken = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const name = ['Brudin', 'Alvia', 'Torvald'][seed % 3];
        const set = withTalents ? talentSetOf(CONTENT, 'Guerrier', npcTalents(CONTENT, 'Guerrier', role, name, 60)) : undefined;
        const u = mate('Guerrier', 60, role, name, null, undefined, set ? { talentSet: set } : {});
        const foe = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'foe', name: 'Foe' });
        foe.base.hpMax = 1e7;
        foe.hp = 1e7;
        recompute(foe);
        const f = fightOf([u], [foe], seed, false);
        f.advance(60_000);
        dealt += u.meter.dealt;
        taken += u.meter.taken;
      }
      return { dealt, taken };
    };
    const dps = { with: play('dps', true), without: play('dps', false) };
    expect(dps.with.dealt).toBeGreaterThan(dps.without.dealt);
    const tank = { with: play('tank', true), without: play('tank', false) };
    expect(tank.with.taken).toBeLessThan(tank.without.taken);
  });
});

describe('the charges a blow spends (issue #131)', () => {
  const shieldBlock = (named: Record<string, number>) => {
    const u = hero('Guerrier', 40, 'tank', undefined, 'hero', { talentSet: set(named) });
    u.shield = true;
    applyForm(u, 'defensive');
    const foe = dummy(40);
    const f = arena(u, [foe]);
    u.pow = 100;
    f.castNow(u, line('Shield Block'), u);
    return { u, foe, f };
  };
  /** A blow the unit blocked, as the fight notes it. */
  const blocked = (f: Fight, from: Unit, u: Unit): void => (f as unknown as { noteOutcome(by: Unit, to: Unit, o: string): void }).noteOutcome(from, u, 'block');
  const blockAura = (u: Unit) => u.auras.find((a) => a.kind === 'block' && a.spell.name === 'Shield Block');

  it('Shield Block holds one charge, spent by the first blocked blow, which ends the aura', () => {
    const { u, foe, f } = shieldBlock({});
    const a = blockAura(u);
    expect(a?.charges).toBe(1);
    const before = u.stats.block;
    expect(before).toBeGreaterThan(70);
    blocked(f, foe, u);
    expect(blockAura(u)).toBeUndefined();
    expect(u.stats.block).toBeLessThan(before - 70);
  });

  it('a dodge or a parry spends nothing', () => {
    const { u, foe, f } = shieldBlock({});
    (f as unknown as { noteOutcome(by: Unit, to: Unit, o: string): void }).noteOutcome(foe, u, 'dodge');
    expect(blockAura(u)?.charges).toBe(1);
  });

  it('Improved Shield Block: one more blocked blow, and its longer duration', () => {
    const bare = shieldBlock({});
    const imp = shieldBlock({ 'Improved Shield Block': 3 });
    expect(blockAura(imp.u)?.charges).toBe(2);
    expect(blockAura(imp.u)!.until - blockAura(bare.u)!.until).toBe(2000);
    blocked(imp.f, imp.foe, imp.u);
    expect(blockAura(imp.u)?.charges).toBe(1);
    blocked(imp.f, imp.foe, imp.u);
    expect(blockAura(imp.u)).toBeUndefined();
    // A rank 1 talent adds the one charge too (the dump's SPELLMOD_CHARGES is one point at every rank) and half a second.
    expect(blockAura(shieldBlock({ 'Improved Shield Block': 1 }).u)?.charges).toBe(2);
  });

  it('a block with no Shield Block on spends nothing and draws nothing', () => {
    const u = hero('Guerrier', 40, 'tank');
    const foe = dummy(40);
    const f = arena(u, [foe]);
    const state = f.rng.state;
    blocked(f, foe, u);
    expect(f.rng.state).toBe(state);
    expect(u.auras).toHaveLength(0);
  });
});

describe('the reach of Improved Slam (issue #128)', () => {
  it('shortens Slam’s cast, and its text names Slam alone: Concussion Blow shares the mask’s bit but has no cast time to shorten', () => {
    const t = warriorTalents.find((x) => x.name === 'Improved Slam')!;
    const fx = t.fx[0];
    expect(fx.k === 'mod' && fx.op === 'castTime' && fx.mask === '2097152').toBe(true);
    const slam = line('Slam');
    const concussion = rankOf('Guerrier', 'Concussion Blow');
    expect(concussion.castMs).toBe(0);
    const u = hero('Guerrier', 60, 'dps', [], 'hero', { talentSet: set({ 'Improved Slam': 5 }) });
    expect(modsOf(u, slam).castMs).toBe(-500);
    expect(castTime(u, slam)).toBe(slam.castMs - 500);
    expect(castTime(u, concussion)).toBe(0);
    const said = talentText(CONTENT, t, 5).join(' ');
    expect(said).toContain('Heurtoir');
    expect(said).not.toContain('Coup traumatisant');
  });
});
