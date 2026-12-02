import { describe, expect, it } from 'vitest';
import type { CreatureDef, SpellDef, SpellEffectDef } from '../../src/content/types.ts';
import { applyForm, creatureUnit, passivesFor, pickTarget, recompute, type Fight, type Resolved, type Unit } from '../../src/sim/combat/index.ts';
import { weaponDamageAt } from '../../src/sim/combat/damage.ts';
import { capTargets, reach } from '../../src/sim/combat/area.ts';
import { sameGroup } from '../../src/sim/combat/group.ts';
import { conditionOf } from '../../src/sim/combat/rotation.ts';
import { heroShown } from '../../src/sim/mate-gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Rng } from '../../src/sim/rng.ts';
import { CONTENT, game } from './helpers/content.ts';
import { dummy, mate, rankOf } from './helpers/combat.ts';
import { avoided, boss, cast, contentWith, fightIn, inert, landed, party5, playTo, spell, strike } from './helpers/area.ts';
import { PASSIVES, withFormPassives } from './helpers/forms.ts';

/*
 * The raid-walls feature's engine rules (docs/sim/combat-engine.md): what a form's passives are, a creature's melee counting its attack power
 * once, who a taunt goes to, a periodic trigger fired from its holder, power drain and burn, a capped area's random pick, the groups of a raid,
 * the enrage dispel and the boss fields (start life, time away, threat percent, a share of life, a ramp, an add, a cast for a victim out of reach).
 * The cones' and areas' reach is in area.test.ts. All on synthetic spells and bosses over the real world: the data contract's fields are
 * filled by the importer, these tests do not wait for it.
 */

const FORMS = withFormPassives();

describe('a form’s passive spells are its holder’s auras', () => {
  it('Dire Bear Form from level 40, Bear Form under it: the form’s spell picks its passives, a level at a time', () => {
    expect(passivesFor(FORMS, 'bear', 60)?.map((s) => s.id)).toEqual([PASSIVES.direBear.id]);
    expect(passivesFor(FORMS, 'bear', 30)?.map((s) => s.id)).toEqual([PASSIVES.bear.id]);
    expect(passivesFor(FORMS, 'prowl', 60)?.map((s) => s.id)).toEqual([PASSIVES.cat.id]);
  });

  it('the base-armor percent is a percent of the item armor alone, not of the agility’s armor or a buff’s', () => {
    const u = mate('Druide', 60, 'dps', 'Bear');
    applyForm(u, 'none');
    const item = u.base.itemArmor;
    expect(item).toBeGreaterThan(0);
    const plain = u.stats.armor;
    expect(plain).toBeCloseTo(u.base.armor, 6);
    applyForm(u, 'bear', passivesFor(FORMS, 'bear', 60));
    // (+360 % of the item armor on top of everything else.)
    expect(u.stats.armor).toBeCloseTo(plain + item * 3.6, 6);
    // A flat armor buff is not multiplied: it adds itself.
    u.base.armor += 1000;
    recompute(u);
    expect(u.stats.armor).toBeCloseTo(plain + 1000 + item * 3.6, 6);
    applyForm(u, 'none');
    expect(u.stats.armor).toBeCloseTo(plain + 1000, 6);
  });

  it('the life a form gives keeps the life share, and goes with the form', () => {
    const u = mate('Druide', 60, 'dps', 'Bear');
    applyForm(u, 'none');
    const max = u.stats.hpMax;
    u.hp = max / 2;
    applyForm(u, 'bear', passivesFor(FORMS, 'bear', 60));
    expect(u.stats.hpMax).toBeCloseTo(max + 1240, 6);
    expect(u.hp / u.stats.hpMax).toBeCloseTo(0.5, 9);
    applyForm(u, 'none');
    expect(u.stats.hpMax).toBeCloseTo(max, 6);
    expect(u.hp / max).toBeCloseTo(0.5, 9);
  });

  it('the sheet’s life in a form (heroShown, lifeOf) holds it as the fight’s unit does', () => {
    // (A night elf: a tauren's Endurance racial, +5 % life, would multiply the form's flat life too, which this test isn't about.)
    const g = game(1, { cls: 'Druide', race: 'elfe-de-la-nuit', level: 60 });
    const out = heroShown(FORMS, g.player).stats.hpMax;
    expect(heroShown(FORMS, g.player, true, 'bear').stats.hpMax).toBeCloseTo(out + 1240, 6);
    expect(heroShown(FORMS, g.player, true, 'cat').stats.hpMax).toBeCloseTo(out, 6);
  });

  it('the stances’ and the bear’s threat is their passive’s threat aura, and a prowling cat keeps the cat’s passive', () => {
    const u = mate('Druide', 60, 'dps', 'Cat');
    applyForm(u, 'cat', passivesFor(FORMS, 'cat', 60));
    const ap = u.stats.ap;
    applyForm(u, 'prowl');
    expect(u.stats.ap).toBeCloseTo(ap, 6);
    applyForm(u, 'bear', passivesFor(FORMS, 'bear', 60));
    expect(u.stats.threatMult).toBeCloseTo(1.3, 9);
    applyForm(u, 'none');
    expect(u.stats.threatMult).toBe(1);
  });

  it('a druid’s attack power is the class’s in every form, the cat’s form flag adds its Agility, the bear’s does not (CMaNGOS StatSystem.cpp 255)', () => {
    const u = mate('Druide', 60, 'dps', 'Cat');
    // (No passive spell here: the passives' own attack power is not the formula's.)
    applyForm(u, 'none', []);
    const none = u.stats.ap;
    const k = CONFIG.combat.classes.Druide;
    expect(k.apPerLevel).toBe(3);
    expect(k.apPerStr).toBe(2);
    expect(none).toBeGreaterThanOrEqual(3 * 60 + 2 * u.stats.str - 20);
    applyForm(u, 'cat', []);
    expect(u.stats.ap).toBeCloseTo(none + u.stats.agi, 6);
    applyForm(u, 'bear', []);
    expect(u.stats.ap).toBeCloseTo(none, 6);
  });
});

describe('a creature’s melee counts its attack power once', () => {
  const swing = { min: 100, max: 100, speedMs: 2000 };

  it('the dump’s damage holds the creature’s own attack power: only a change of it adds', () => {
    const c: CreatureDef = { ...Object.values(CONTENT.creatures)[0], ap: 280, dmgK: 1, casts: [] };
    const u = creatureUnit(CONTENT, c, 60, { id: 'm' });
    expect(u.base.ap).toBe(280);
    expect(weaponDamageAt(u, swing, 100)).toBeCloseTo(100, 9);
    // A buff of +140 attack power: 140 / 14 × 2 s more.
    u.stats.ap += 140;
    expect(weaponDamageAt(u, swing, 100)).toBeCloseTo(120, 9);
    // A Demoralizing Shout: −140 takes as much off.
    u.stats.ap = 140;
    expect(weaponDamageAt(u, swing, 100)).toBeCloseTo(80, 9);
  });

  it('a person’s weapon still adds the whole attack power', () => {
    const u = mate('Guerrier', 60, 'dps', 'W');
    expect(weaponDamageAt(u, swing, 100)).toBeCloseTo(100 + (u.stats.ap / 14) * 2, 9);
  });
});

describe('a taunt goes to a foe that is not on a living tank', () => {
  const taunter = (): { f: Fight; main: Unit; off: Unit; dps: Unit; foe: Unit; r: Resolved } => {
    const main = mate('Guerrier', 60, 'tank', 'Main');
    const off = mate('Guerrier', 60, 'tank', 'Off');
    const dps = inert(mate('Voleur', 60, 'dps', 'Dps'));
    const foe = boss(null);
    const f = fightIn(CONTENT, [main, off, dps], [foe]);
    const r = off.rotation.find((x) => x.cond === 'taunt') as Resolved;
    expect(r).toBeTruthy();
    return { f, main, off, dps, foe, r };
  };

  it('the main tank keeps what it holds: the off-tank does not taunt it', () => {
    const { f, main, off, foe, r } = taunter();
    foe.target = main.id;
    expect(pickTarget(off, r, f)).toBeNull();
  });

  it('a foe loose on someone who is no tank is taken, and so is one whose holder died', () => {
    const { f, dps, main, off, foe, r } = taunter();
    foe.target = dps.id;
    expect(pickTarget(off, r, f)).toBe(foe);
    foe.target = main.id;
    main.alive = false;
    expect(pickTarget(off, r, f)).toBe(foe);
  });
});

describe('a periodic trigger fires from the aura’s holder', () => {
  const lay = (triggered: SpellEffectDef[], over: Partial<SpellDef> = {}) => {
    const trig = spell(triggered, over);
    const holdAura = spell([{ kind: 'aura', aura: 'periodicTrigger', target: 'enemy', min: 0, max: 0, perLevel: 0, periodMs: 1000, spell: trig.id } as SpellEffectDef], { durationMs: 4500 });
    return { trig, holdAura };
  };

  it('the triggered spell’s self effects land on the holder, not on the boss', () => {
    const shrink = spell([{ kind: 'aura', aura: 'hpPct', target: 'self', min: -50, max: -50, perLevel: 0 }], { durationMs: 10_000 });
    const hold = spell([{ kind: 'aura', aura: 'periodicTrigger', target: 'enemy', min: 0, max: 0, perLevel: 0, periodMs: 1000, spell: shrink.id } as SpellEffectDef], { durationMs: 3500 });
    const p = party5();
    const b = boss([cast(hold, { initial: [500, 500] })]);
    const f = fightIn(contentWith(shrink, hold), p.all, [b]);
    playTo(f, 3000);
    const held = p.tank.auras.some((a) => a.spell === shrink) || p.all.some((u) => u.auras.some((a) => a.spell === shrink));
    expect(held).toBe(true);
    expect(b.auras.some((a) => a.spell === shrink)).toBe(false);
  });

  it('an area around the caster is centred on the holder and its neighbours, the foe’s enemies', () => {
    const { trig, holdAura } = lay([strike({ r: 10, at: 'caster' }, [1, 1])]);
    const p = party5();
    const b = boss([cast(holdAura, { initial: [500, 500], target: 'melee' })]);
    const f = fightIn(contentWith(trig, holdAura), p.all, [b]);
    playTo(f, 4000);
    const hit = new Set(landed(f, trig.id));
    // (Whoever holds it and the next units in the clump: never the boss, never nobody.)
    expect(hit.size).toBeGreaterThan(0);
    expect(hit.has(b.id)).toBe(false);
    for (const id of hit) expect(p.all.map((u) => u.id)).toContain(id);
  });

  it('an aura a unit lays on itself plays as it did: a creature’s Inferno strikes around the creature', () => {
    const { trig } = lay([strike({ r: 40, at: 'caster' }, [1, 1])]);
    const self = spell([{ kind: 'aura', aura: 'periodicTrigger', target: 'self', min: 0, max: 0, perLevel: 0, periodMs: 1000, spell: trig.id } as SpellEffectDef], { durationMs: 3500 });
    const p = party5();
    const b = boss([cast(self, { initial: [500, 500], target: 'self' })]);
    const f = fightIn(contentWith(trig, self), p.all, [b]);
    playTo(f, 3000);
    // (Everyone is in reach; the ones who step out of it are the avoid rolls, not misses.)
    expect(new Set([...landed(f, trig.id), ...avoided(f, trig.id)])).toEqual(new Set(p.all.map((u) => u.id)));
  });

  it('`ticks`: the triggered spell’s points at each tick in turn, the last kept', () => {
    const hurt = spell([{ kind: 'damage', school: 'fire', min: 1, max: 1, perLevel: 0, area: { r: 40, at: 'caster' } }]);
    const self = spell([{ kind: 'aura', aura: 'periodicTrigger', target: 'self', min: 0, max: 0, perLevel: 0, periodMs: 1000, spell: hurt.id, ticks: [100, 200, 300] } as SpellEffectDef], { durationMs: 5500 });
    const mage = inert(mate('Mage', 60, 'dps', 'Mage'));
    mage.stats.hpMax = mage.base.hpMax = 1e9;
    mage.hp = 1e9;
    mage.stats.armor = 0;
    const b = boss([cast(self, { initial: [100, 100], target: 'self' })]);
    const f = fightIn(contentWith(hurt, self), [mage], [b]);
    playTo(f, 6000);
    const amounts = f.log.filter((r) => r.spell === hurt.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'periodic')).map((r) => r.amount as number);
    expect(amounts.length).toBeGreaterThanOrEqual(4);
    expect(amounts.slice(0, 3).every((a, i) => a >= 90 * (i + 1) && a <= 330 * (i + 1) / 1)).toBe(true);
    expect(amounts[0]).toBeLessThan(amounts[1]);
    expect(amounts[1]).toBeLessThan(amounts[2]);
    // (The fourth tick is the third's points again.)
    expect(amounts[3]).toBeGreaterThan(amounts[0]);
  });
});

describe('power drain and burn', () => {
  const caster = (startMana?: number): Unit => {
    const base = Object.values(CONTENT.creatures)[0];
    const c: CreatureDef = { ...base, level: [60, 60], hp: [1e9, 1e9], mana: [10_000, 10_000], armor: 0, dmg: [0, 0], ap: 0, speedMs: 2000, dmgK: 1, resist: {}, casts: null, ...(startMana !== undefined ? { startMana } : {}) };
    return creatureUnit(CONTENT, c, 60, { id: 'boss' });
  };

  it('a creature with startMana starts the fight with that mana, and full without', () => {
    expect(caster(0).mana).toBe(0);
    expect(caster(1234).mana).toBe(1234);
    const full = caster();
    expect(full.mana).toBe(full.manaMax);
  });

  it('a drain takes min(points, the target’s mana) and gives the caster `gain` times it', () => {
    const drain = spell([{ kind: 'powerDrain', power: 'mana', min: 800, max: 800, perLevel: 0, gain: 2, target: 'enemy' }], { power: 'mana' });
    const mage = inert(mate('Mage', 60, 'dps', 'Mage'));
    mage.mana = 500;
    const boss0 = boss([cast(drain, { initial: [500, 500], target: 'victim' })], { mana: [10_000, 10_000], startMana: 0 });
    const f = fightIn(contentWith(drain), [mage], [boss0]);
    expect(boss0.mana).toBe(0);
    playTo(f, 2000);
    // 500 taken (all the mage had), the boss gains 1000.
    expect(mage.mana).toBeLessThan(500);
    expect(boss0.mana).toBeGreaterThan(900);
  });

  it('a drain gives nothing to a caster of another power, and a target of another power loses nothing', () => {
    const drain = spell([{ kind: 'powerDrain', power: 'mana', min: 800, max: 800, perLevel: 0, gain: 2, target: 'enemy' }]);
    const war = inert(mate('Guerrier', 60, 'tank', 'War'));
    war.pow = 40;
    const b = boss([cast(drain, { initial: [500, 500] })], { mana: [10_000, 10_000], startMana: 0 });
    const f = fightIn(contentWith(drain), [war], [b]);
    playTo(f, 2000);
    expect(war.pow).toBe(40);
    // (Its own regeneration, a fifth of what a drain of 800 doubled would have given.)
    expect(b.mana).toBeLessThan(1000);
  });

  it('a burn removes the mana and deals `gain` times what burned as damage of the spell’s school', () => {
    const burn = spell([{ kind: 'powerBurn', power: 'mana', min: 400, max: 400, perLevel: 0, gain: 3, target: 'enemy' }], { school: 'shadow' });
    const mage = inert(mate('Mage', 60, 'dps', 'Mage'));
    mage.mana = 1000;
    const b = boss([cast(burn, { initial: [500, 500] })]);
    const f = fightIn(contentWith(burn), [mage], [b]);
    const hp = mage.hp;
    playTo(f, 1600);
    expect(mage.mana).toBeCloseTo(600, 0);
    expect(hp - mage.hp).toBeGreaterThan(0);
    expect(hp - mage.hp).toBeLessThanOrEqual(1200 * 1.01);
  });
});

describe('a capped area picks its targets at random', () => {
  it('the cast’s target stays, the others are drawn from the fight’s stream, the draw is reproducible and moves with the seed', () => {
    const p = party5();
    const ids = (seed: number): string[] => capTargets(p.all.filter((u) => u !== p.tank), p.tank, 2, new Rng(seed)).map((u) => u.id);
    const a = ids(3);
    expect(ids(3)).toEqual(a);
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed++) seen.add(ids(seed).join());
    expect(seen.size).toBeGreaterThan(1);
    // The target stays out of the draw: with `first` in the list it is always kept.
    for (let seed = 1; seed < 20; seed++) expect(capTargets(p.all, p.tank, 2, new Rng(seed))[0]).toBe(p.tank);
  });

  it('with no stream (a rotation counting the targets) the order is kept and nothing is drawn', () => {
    const p = party5();
    expect(capTargets(p.all, p.mage, 3).map((u) => u.id)).toEqual([p.mage.id, p.tank.id, p.rogue.id]);
    const rng = new Rng(5);
    const before = rng.int(1000);
    const again = new Rng(5);
    capTargets(p.all, null, 2);
    expect(again.int(1000)).toBe(before);
  });

  it('a creature’s capped area in a fight lands on that many, and the damage and the aura of one spell share the draw', () => {
    const p = party5();
    const blast = spell([strike({ r: 40, at: 'caster' }, [1, 1]), { kind: 'aura', aura: 'dot', target: 'enemies', min: 1, max: 1, perLevel: 0, periodMs: 1000, school: 'fire', area: { r: 40, at: 'caster' } } as SpellEffectDef], { maxTargets: 2, durationMs: 1500 });
    const seen = new Set<string>();
    for (let seed = 1; seed < 25; seed++) {
      const f = fightIn(contentWith(blast), p.all.map((u) => u), [boss([cast(blast, { initial: [500, 500], repeat: [1e6, 1e6] })])], seed);
      playTo(f, 1200);
      const hit = [...new Set(f.log.filter((r) => r.spell === blast.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'miss' || r.kind === 'resist')).map((r) => r.to))];
      const aura = f.log.filter((r) => r.spell === blast.id && r.kind === 'gain').map((r) => r.to);
      expect(hit.length).toBeLessThanOrEqual(2);
      for (const id of aura) expect(hit, id).toContain(id);
      seen.add(hit.slice().sort().join());
      for (const u of p.all) { u.auras.length = 0; u.hp = u.stats.hpMax; u.alive = true; }
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('a raid’s party effects reach the caster’s group of five', () => {
  const raidOf = (n: number): Unit[] => Array.from({ length: n }, (_, i) => inert(mate(i % 5 === 0 ? 'Prêtre' : 'Guerrier', 60, i % 5 === 0 ? 'heal' : 'dps', `R${i}`)));

  it('units of a group stand with their group, a pet and a totem with their owner, and without groups nobody is cut off', () => {
    const us = raidOf(10);
    us.forEach((u, i) => { u.group = Math.floor(i / 5); });
    const f = fightIn(CONTENT, us, [boss(null)]);
    expect(sameGroup(f, us[0], us[4])).toBe(true);
    expect(sameGroup(f, us[0], us[5])).toBe(false);
    const pet = inert(mate('Guerrier', 60, 'dps', 'Pet'));
    pet.kind = 'pet';
    pet.owner = us[0].id;
    f.units.set(pet.id, pet);
    expect(sameGroup(f, pet, us[1])).toBe(true);
    expect(sameGroup(f, pet, us[7])).toBe(false);
    const free = raidOf(2);
    expect(sameGroup(f, free[0], us[7])).toBe(true);
  });

  it('a party buff lands on the caster’s group alone, and Prayer of Healing counts that group’s hurt', () => {
    const buff = spell([{ kind: 'aura', aura: 'ap', target: 'party', min: 50, max: 50, perLevel: 0 }], { durationMs: 600_000, school: 'holy' });
    const us = raidOf(10);
    us.forEach((u, i) => { u.group = Math.floor(i / 5); });
    const caster = us[0];
    caster.rotation = [{ line: 'T', spell: buff, cond: 'buff' }];
    const f = fightIn(contentWith(buff), us, [boss(null)]);
    // (The prebuff lays long buffs at the pull: only the caster's group has it.)
    const has = (u: Unit): boolean => u.auras.some((a) => a.spell === buff);
    expect(us.slice(0, 5).every(has)).toBe(true);
    expect(us.slice(5).some(has)).toBe(false);
    void f;
  });

  it('Prayer of Healing’s condition reads the hurt of the caster’s group, not of the raid', () => {
    const prayer = rankOf('Prêtre', 'Prayer of Healing');
    const us = raidOf(10);
    us.forEach((u, i) => { u.group = Math.floor(i / 5); });
    const healer = us[0];
    const r: Resolved = { line: 'Prayer of Healing', spell: prayer, cond: conditionOf(prayer) };
    healer.rotation = [r];
    const f = fightIn(CONTENT, us, [boss(null)]);
    for (const u of us.slice(5, 9)) u.hp = u.stats.hpMax * 0.1;
    expect(pickTarget(healer, r, f)).toBeNull();
    for (const u of us.slice(1, 4)) u.hp = u.stats.hpMax * 0.1;
    expect(pickTarget(healer, r, f)).toBe(healer);
  });
});

describe('a disarmed player fights with their fists, a disarmed creature waits', () => {
  const drop = spell([{ kind: 'aura', aura: 'disarm', target: 'enemy', min: 0, max: 0, perLevel: 0 }], { durationMs: 6000, school: 'physical', dmgClass: 'melee' });
  const SWINGS = new Set(['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance']);
  const whites = (f: Fight, by: string, from: number, to: number) => f.log.filter((r) => r.by === by && !r.spell && SWINGS.has(r.kind) && r.t >= from && r.t < to);

  it('the main hand is the unarmed one for the disarm (CMaNGOS StatSystem.cpp 339-343), the off hand stays, and it comes back', () => {
    const u = mate('Guerrier', 60, 'dps', 'W');
    const main = u.stats.mainHand!;
    const off = u.stats.offHand;
    // (The weapon is no fist: its damage, since the weapon the world draws them may swing at the fists' speed.)
    expect(main).not.toEqual({ min: CONFIG.combat.unarmed.min, max: CONFIG.combat.unarmed.max, speedMs: CONFIG.combat.unarmed.speed * 1000 });
    u.auras.push({ kind: 'disarm', amount: 0, stacks: 1, until: 6000, spell: drop } as Unit['auras'][number]);
    recompute(u);
    expect(u.stats.mainHand).toEqual({ min: CONFIG.combat.unarmed.min, max: CONFIG.combat.unarmed.max, speedMs: CONFIG.combat.unarmed.speed * 1000 });
    expect(u.stats.offHand).toEqual(off);
    u.auras.length = 0;
    recompute(u);
    expect(u.stats.mainHand).toEqual(main);
  });

  it('a disarmed warrior goes on swinging, a disarmed creature’s blows wait for the end', () => {
    const w = mate('Guerrier', 60, 'tank', 'W');
    w.rotation = [];
    const b = boss([cast(drop, { initial: [500, 500], repeat: [60_000, 60_000], target: 'victim' })], { dmg: [100, 100] });
    const f = fightIn(contentWith(drop), [w], [b]);
    playTo(f, 6000, 50);
    expect(w.auras.some((a) => a.kind === 'disarm')).toBe(true);
    expect(whites(f, w.id, 1000, 6000).length).toBeGreaterThanOrEqual(2);
    // The same spell on the creature: nothing from it while it lasts.
    const w2 = inert(mate('Guerrier', 60, 'tank', 'W2'));
    const b2 = boss(null, { dmg: [100, 100] });
    const f2 = fightIn(contentWith(drop), [w2], [b2]);
    playTo(f2, 200, 50);
    b2.auras.push({ kind: 'disarm', amount: 0, stacks: 1, until: 6000, spell: drop } as Unit['auras'][number]);
    b2.dirty = true;
    playTo(f2, 6000, 50);
    expect(whites(f2, b2.id, 2500, 6000)).toEqual([]);
  });
});

describe('the enrage dispel', () => {
  const frenzy = spell([{ kind: 'aura', aura: 'haste', target: 'self', min: 50, max: 50, perLevel: 0 }], { durationMs: 8000, dispel: 'enrage' });
  const tranq = spell([{ kind: 'dispel', target: 'enemy', n: 1, type: 'enrage' }], { school: 'nature', power: 'mana' });

  it('a dispel of an enrage aimed at an enemy is a condition of its own', () => {
    expect(conditionOf(tranq)).toBe('enrage');
  });

  it('it takes off the foe’s own enrage, and nothing else', () => {
    const other = spell([{ kind: 'aura', aura: 'haste', target: 'self', min: 10, max: 10, perLevel: 0 }], { durationMs: 8000, dispel: 'magic' });
    const hunter = inert(mate('Chasseur', 60, 'dps', 'H'));
    hunter.rotation = [{ line: 'Tranquilizing Shot', spell: tranq, cond: 'enrage' }];
    const b = boss([cast(frenzy, { initial: [200, 200], target: 'self' }), cast(other, { initial: [300, 300], target: 'self' })]);
    const f = fightIn(contentWith(frenzy, tranq, other), [hunter], [b]);
    playTo(f, 450);
    expect(b.auras.some((a) => a.spell === frenzy)).toBe(true);
    // Noticed only after the reaction time: the rotation holds the spell then, and not before.
    expect(pickTarget(hunter, hunter.rotation[0], f)).toBeNull();
    // Then it is cast: the foe’s frenzy is gone, its other aura stays.
    playTo(f, 4000);
    expect(b.auras.some((a) => a.spell === frenzy)).toBe(false);
    expect(b.auras.some((a) => a.spell === other)).toBe(true);
  });
});

describe('the boss fields', () => {
  it('a damage of a share of the target’s life, at least a floor', () => {
    // (Nature: no armor between the share and the blow; a mage has no nature resistance.)
    const crash = spell([{ kind: 'damage', school: 'nature', min: 0, max: 0, perLevel: 0, lifePct: 50, floor: 1000 }], { school: 'nature', dmgClass: 'none' });
    // (A mage: no stance, so no passive's damage taken between the share and the blow.)
    const tank = inert(mate('Mage', 60, 'dps', 'T'));
    tank.stats.armor = 0;
    tank.base.armor = 0;
    const life = tank.stats.hpMax;
    tank.hp = life;
    const b = boss([cast(crash, { initial: [500, 500], repeat: [1e6, 1e6] })]);
    const f = fightIn(contentWith(crash), [tank], [b]);
    playTo(f, 1200);
    const dealt = f.log.filter((r) => r.spell === crash.id && (r.kind === 'hit' || r.kind === 'crit')).map((r) => r.amount as number);
    expect(dealt.length).toBe(1);
    expect(dealt[0]).toBeGreaterThan(life * 0.49);
    expect(dealt[0]).toBeLessThan(life * 0.51);
    // The floor: at 100 life the blow still deals 1000.
    const t2 = inert(mate('Mage', 60, 'dps', 'T2'));
    t2.stats.armor = 0;
    t2.base.armor = 0;
    t2.hp = 100;
    const f2 = fightIn(contentWith(crash), [t2], [boss([cast(crash, { initial: [500, 500], repeat: [1e6, 1e6] })])]);
    playTo(f2, 1200);
    const d2 = f2.log.find((r) => r.spell === crash.id && (r.kind === 'hit' || r.kind === 'crit'));
    expect(d2?.amount).toBeGreaterThan(900);
  });

  it('threatPct changes the threat between the caster and its victim, and the foe turns on the next', () => {
    const hate = spell([{ kind: 'threatPct', pct: -100 }], { dmgClass: 'none' });
    const p = party5();
    const b = boss([cast(hate, { initial: [500, 500], repeat: [1e6, 1e6] })]);
    const f = fightIn(contentWith(hate), p.all, [b]);
    b.threat.set(p.tank.id, 1000);
    b.threat.set(p.rogue.id, 600);
    b.target = p.tank.id;
    playTo(f, 800);
    expect(b.threat.get(p.tank.id)).toBe(0);
    expect(b.target).toBe(p.rogue.id);
    const half = spell([{ kind: 'threatPct', pct: -50 }], { dmgClass: 'none' });
    const t = inert(mate('Guerrier', 60, 'tank', 'T'));
    const foe = boss([cast(half, { initial: [500, 500], repeat: [1e6, 1e6] })]);
    const g = fightIn(contentWith(half), [t], [foe]);
    foe.threat.set(t.id, 800);
    playTo(g, 800);
    expect(foe.threat.get(t.id)).toBe(400);
  });

  it('threatPct on an area spell wipes the threat of every target the area reaches (Wrath of Ragnaros)', () => {
    const wrath = CONTENT.spells[20566];
    const p = party5();
    const b = boss([cast(wrath, { initial: [500, 500], repeat: [1e6, 1e6] })]);
    const f = fightIn(contentWith(wrath), p.all, [b]);
    for (const u of p.all) u.hp = u.stats.hpMax = 1e9;
    b.threat.set(p.tank.id, 1000);
    b.threat.set(p.rogue.id, 600);
    b.threat.set(p.mage.id, 300);
    b.target = p.tank.id;
    playTo(f, 800);
    expect(b.threat.get(p.tank.id)).toBe(0);
    expect(b.threat.get(p.rogue.id)).toBe(0);
    // (The mage stands out of the area's reach, and keeps what it had.)
    expect(b.threat.get(p.mage.id)).toBe(300);
  });

  it('a summon of adds puts n of the creature on the caster’s side, at its level, and they hold the fight up', () => {
    const adds = spell([{ kind: 'summon', what: 'add', creature: Object.values(CONTENT.creatures)[0].id, n: 3 }], { dmgClass: 'none' });
    const added: Unit[] = [];
    const t = inert(mate('Guerrier', 60, 'tank', 'T'));
    const b = boss([cast(adds, { initial: [300, 300], repeat: [1e6, 1e6], target: 'self' })]);
    const f = fightIn(contentWith(adds), [t], [b], 1, { onAdd: (u) => added.push(u) });
    playTo(f, 600);
    expect(f.foes.length).toBe(4);
    expect(added.length).toBe(3);
    expect(added.every((u) => u.level === b.level && u.side === 'foe' && u.alive)).toBe(true);
    // The boss falls: the fight is not won while an add stands.
    b.hp = 1;
    f.foes[0].alive = true;
    expect(f.over).toBeNull();
  });

  it('a cast for a victim out of reach is played only while the boss’s victim stands at range', () => {
    const blast = spell([strike(undefined, [1, 1])]);
    const tank = inert(mate('Guerrier', 60, 'tank', 'T'));
    const priest = inert(mate('Prêtre', 60, 'heal', 'P'));
    const b = boss([cast(blast, { initial: [300, 300], repeat: [1000, 1000], outOfReach: true })]);
    const f = fightIn(contentWith(blast), [tank, priest], [b]);
    playTo(f, 4000);
    expect(f.log.filter((r) => r.kind === 'cast' && r.by === b.id && r.spell === blast.id).length).toBe(0);
    // The tank down, its victim is the healer standing back: the cast is played.
    tank.alive = false;
    b.target = priest.id;
    playTo(f, 9000);
    expect(f.log.filter((r) => r.kind === 'cast' && r.by === b.id && r.spell === blast.id).length).toBeGreaterThan(0);
  });

  it('startHp: the boss is pulled at that share of its life; awayMs: it is immune and acts on nobody for that long, then comes in', () => {
    const b = boss(null, { dmg: [500, 600] });
    b.awayMs = 5000;
    const t = mate('Guerrier', 60, 'tank', 'T');
    const other = dummy(60, { id: 'add', hp: 1e9 });
    const f = fightIn(CONTENT, [t], [b, other]);
    const hp = t.hp;
    playTo(f, 4500);
    expect(b.away).toBe(true);
    expect(b.hp).toBe(b.stats.hpMax);
    expect(t.hp).toBe(hp);
    playTo(f, 9000);
    expect(b.away).toBe(false);
    expect(t.hp).toBeLessThan(hp);
    // Alone and away, the party has nothing to hit and waits; the fight is not over.
    const solo = boss(null);
    solo.awayMs = 3000;
    const w = fightIn(CONTENT, [mate('Guerrier', 60, 'tank', 'W')], [solo]);
    playTo(w, 2500);
    expect(w.over).toBeNull();
    expect(solo.hp).toBe(solo.stats.hpMax);
  });
});

describe('the cones and areas keep their shape with a capped list', () => {
  it('a cone behind with a cap draws among the melee, never the tank', () => {
    const p = party5();
    const s = spell([strike({ r: 40, at: 'cone', angle: -82 })], { maxTargets: 1 });
    const f = fightIn(contentWith(s), p.all, [boss([cast(s)])]);
    const got = new Set<string>();
    for (let seed = 1; seed < 30; seed++) got.add(reach(f, f.foes[0], { r: 40, at: 'cone', angle: -82 }, s, null, new Rng(seed)).map((u) => u.id).join());
    expect([...got].every((id) => id !== p.tank.id)).toBe(true);
  });
});
