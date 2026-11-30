import { describe, expect, it, vi } from 'vitest';
import {
  absorb, canCast, coefficient, creatureUnit, meleeTable, newFight, pointsRange, rageFromDamage, refresh, retarget, spellDamage, spellPoints,
  ttk, weaponDamage, petUnit, petRotation, type Fight, type PotionOptions, type Unit, rageConversion,
} from '../../src/sim/combat/index.ts';
import { cost, pointsOn } from '../../src/sim/combat/spells.ts';
import { pickTarget } from '../../src/sim/combat/index.ts';
import { atRange } from '../../src/sim/combat/range.ts';
import { Rng } from '../../src/sim/rng.ts';
import { CONTENT } from './helpers/content.ts';
import { creatureNamed, dummy, fightOf, giveCombo, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';

/*
 * The fight engine against Classic's numbers: the formulas (points, coefficients, tables, armor, rage), the rules (GCD,
 * cooldowns, the five-second rule, threat, conditions), determinism and cost.
 */

const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Sets a base stat on a unit and its live stats. */
function setBase(u: Unit, patch: Partial<Unit['base']>): void {
  Object.assign(u.base, patch);
  u.dirty = true;
  refresh(u);
}

/** Plays until the first record of a kind by a unit appears (steps of 50 ms), up to a limit. */
function until(f: Fight, pred: () => boolean, limit = 60000): void {
  for (let t = 50; t <= limit && !pred(); t += 50) f.advance(t);
}

describe('spell points and coefficients', () => {
  it('Fireball rank 12 rolls 596-760 at level 60, and spell power adds its coefficient', () => {
    const fb = rankOf('Mage', 'Fireball');
    expect(fb.rank).toBe(12);
    const e = fb.effects[0];
    if (e.kind !== 'damage') throw new Error('not a damage effect');
    const [lo, hi] = pointsRange(e, fb, 60);
    expect([lo, hi]).toEqual([596, 760]);
    const rng = new Rng(7);
    const rolls = Array.from({ length: 1000 }, () => spellPoints(e, fb, 60, rng));
    expect(Math.min(...rolls)).toBeGreaterThanOrEqual(596);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(760);
    expect(Math.min(...rolls)).toBeLessThan(620);
    expect(Math.max(...rolls)).toBeGreaterThan(735);
    const mage = hero('Mage', 60);
    const d = dummy(60);
    const base = spellDamage(mage, d, fb, e, 700, 'fire', false);
    setBase(mage, { sp: 100 });
    const withSp = spellDamage(mage, d, fb, e, 700, 'fire', false);
    expect(coefficient(fb, e, false)).toBeCloseTo(1, 3);
    expect(withSp - base).toBeCloseTo(100 * coefficient(fb, e, false), 6);
    console.log(`Fireball r12: points ${lo}-${hi}, mean of 1000 rolls ${mean(rolls).toFixed(1)}, +100 sp -> +${(withSp - base).toFixed(1)}`);
  });

  it('a spell learned under level 20 carries the sub-20 penalty', () => {
    const r1 = rankOf('Mage', 'Fireball', 1);
    const e1 = r1.effects[0];
    const r12 = rankOf('Mage', 'Fireball');
    // The client's own coefficient already holds the cast time and the penalty: 1.5 / 3.5 × (1 − 19 × 0.0375) = 0.123.
    expect(coefficient(r1, e1, false)).toBeCloseTo(0.123, 2);
    expect(coefficient(r1, e1, false)).toBeLessThan(coefficient(r12, r12.effects[0], false) / 5);
    // Without the client's number or the dump's bonus: the default formula applies the penalty itself.
    const { bonus: _b, ...bare } = r1;
    const noCoef = { ...e1 } as typeof e1 & { coef?: number };
    delete noCoef.coef;
    const withPenalty = coefficient(bare, noCoef, false);
    const r20 = { ...bare, spellLevel: 20 };
    expect(withPenalty).toBeCloseTo(coefficient(r20, noCoef, false) * (1 - 19 * 0.0375), 6);
  });
});

describe('white blows, armor and the tables', () => {
  it('a Guerrier with a 2.7 s 80-150 weapon and 1,000 AP hits a 3,700 armor dummy for about 184', () => {
    const w = hero('Guerrier', 60, 'dps', []);
    setBase(w, { mainHand: { min: 80, max: 150, speedMs: 2700 }, ap: 1000, hit: 100 });
    const target = dummy(60, { armor: 3700 });
    setBase(target, { dodge: 0 });
    const f = fightOf([w], [target]);
    f.run(2_000 * 2700 + 5000);
    const hits = f.log.filter((r) => r.by === w.id && r.spell === 0 && r.kind === 'hit').map((r) => r.amount as number);
    expect(hits.length).toBeGreaterThan(1000);
    // (115 + 1000 / 14 × 2.7) × (1 − 3700 / (3700 + 400 + 85 × 60)) = 307.9 × 0.598
    const expected = (115 + (1000 / 14) * 2.7) * (1 - 3700 / (3700 + 400 + 85 * 60));
    expect(Math.abs(mean(hits) / expected - 1)).toBeLessThan(0.05);
    console.log(`white hit: expected ${expected.toFixed(1)}, measured ${mean(hits).toFixed(1)} over ${hits.length} hits`);
  });

  it('the melee table sums to 1 for a player against a level 63 and a creature against a player', () => {
    const pl = hero('Guerrier', 60);
    const boss = dummy(63);
    const t = meleeTable(pl, boss, { white: true });
    const sum = (x: typeof t.p): number => x.miss + x.dodge + x.parry + x.glance + x.crush + x.block + x.crit + x.hit;
    expect(sum(t.p)).toBeCloseTo(1, 9);
    expect(t.p.miss).toBeCloseTo(0.08, 6);
    expect(t.p.dodge).toBeCloseTo(0.065, 6);
    expect(t.p.glance).toBeCloseTo(0.4, 6);
    const back = meleeTable(boss, pl, { white: true });
    expect(sum(back.p)).toBeCloseTo(1, 9);
    expect(back.p.crush).toBeCloseTo(0.15, 9);
    const even = meleeTable(dummy(60), pl, { white: true });
    expect(even.p.crush).toBe(0);
    expect(back.hit).toBe(1);
    expect(t.hit).toBe(1);
  });

  it("a Defias Pillager's swing is rand(dmg) × dmgK (its attack power is in the dump's damage, counted once) and its Fireball lands", () => {
    const c = creatureNamed('Defias Pillager');
    const mob = creatureUnit(CONTENT, c, 18, { id: 'pillager' });
    const rng = new Rng(3);
    const swings = Array.from({ length: 6000 }, () => weaponDamage(mob, mob.stats.mainHand!, rng));
    // (The dump's MinMeleeDmg and MaxMeleeDmg already hold (BaseDamage + AP / 14) × speed: only a change of its attack power adds.)
    const expected = ((c.dmg[0] + c.dmg[1]) / 2) * c.dmgK;
    expect(Math.abs(mean(swings) / expected - 1)).toBeLessThan(0.02);
    const rogue = hero('Voleur', 18, 'dps', []);
    const f = fightOf([rogue], [mob]);
    f.advance(8000);
    const fire = f.log.filter((r) => r.by === 'pillager' && r.spell === 19816);
    expect(fire.some((r) => r.kind === 'cast')).toBe(true);
    expect(fire.some((r) => r.kind === 'hit' || r.kind === 'crit' || r.kind === 'resist')).toBe(true);
    // It pays the Fireball: its mana drops by the spell's cost at each cast (the core's regen starts 5 s after the last spend).
    const fb = CONTENT.spells[19816];
    const price = cost(mob, fb);
    expect(price).toBeGreaterThan(0);
    const m0 = mob.manaMax;
    // (Its Frost Armor, an EventAI event 27 it casts for mana too, is taken off: the check is the Fireball’s price.)
    const mob2 = creatureUnit(CONTENT, { ...c, casts: c.casts!.filter((x) => x.spell === 19816) }, 18, { id: 'pillager' });
    const f2 = fightOf([hero('Voleur', 18, 'dps', [])], [mob2]);
    const casts = (): number => f2.log.filter((r) => r.by === 'pillager' && r.spell === 19816 && r.kind === 'cast').length;
    let seen = 0;
    for (let t = 50; t <= 60000 && seen < 2; t += 50) {
      f2.advance(t);
      if (casts() > seen) { seen = casts(); expect(mob2.mana).toBeCloseTo(m0 - seen * price, 6); }
    }
    expect(seen).toBe(2);
    console.log(`Defias Pillager L18: ${c.dmg[0]}-${c.dmg[1]}, ap ${c.ap}, ${c.speedMs} ms: swing mean ${mean(swings).toFixed(2)} (expected ${expected.toFixed(2)})`);
  });
});

describe('auras, the GCD and cooldowns', () => {
  it('Serpent Sting rank 1 ticks 4 damage five times and never a sixth; a refresh keeps the period', () => {
    const h = hero('Chasseur', 10, 'dps', []);
    setBase(h, { hit: 100, rap: 0, ap: 0, sp: 0 });
    const d = dummy(10);
    const f = fightOf([h], [d]);
    const ss = rankOf('Chasseur', 'Serpent Sting', 1);
    f.castNow(h, ss, d);
    f.advance(20000);
    let ticks = f.log.filter((r) => r.kind === 'periodic' && r.spell === ss.id);
    expect(ticks.length).toBe(5);
    expect(ticks.every((r) => r.amount === 4)).toBe(true);
    expect(ticks.map((r) => r.t)).toEqual([3000, 6000, 9000, 12000, 15000]);
    // Again, recast with 1 s left: no tick closer than the period, and the old ticks all kept.
    const h2 = hero('Chasseur', 10, 'dps', []);
    setBase(h2, { hit: 100, rap: 0, ap: 0, sp: 0 });
    const d2 = dummy(10);
    const f2 = fightOf([h2], [d2]);
    f2.castNow(h2, ss, d2);
    f2.advance(14000);
    f2.castNow(h2, ss, d2);
    f2.advance(40000);
    ticks = f2.log.filter((r) => r.kind === 'periodic' && r.spell === ss.id);
    const gaps = ticks.slice(1).map((r, i) => r.t - ticks[i].t);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(3000);
    expect(ticks.filter((r) => r.t <= 15000).length).toBe(5);
    expect(ticks.length).toBe(9);
  });

  it('the GCD holds two instants 1.5 s apart, Fire Blast keeps its cooldown, the shocks share a category', () => {
    const mage = hero('Mage', 60, 'dps', ['Fire Blast', 'Fireball']);
    const d = dummy(60);
    const f = fightOf([mage], [d]);
    f.advance(15000);
    const casts = f.log.filter((r) => r.kind === 'cast' && r.by === mage.id);
    expect(casts[1].t - casts[0].t).toBeGreaterThanOrEqual(1500);
    const blasts = casts.filter((r) => r.spell === rankOf('Mage', 'Fire Blast').id);
    expect(blasts.length).toBeGreaterThanOrEqual(2);
    expect(blasts[1].t - blasts[0].t).toBeGreaterThanOrEqual(8000);
    // canCast, directly.
    const m2 = hero('Mage', 60, 'dps', []);
    const f2 = fightOf([m2], [dummy(60)]);
    f2.castNow(m2, rankOf('Mage', 'Fire Blast'), f2.foes[0]);
    const nova = rankOf('Mage', 'Frost Nova');
    f2.advance(1000);
    expect(canCast(m2, nova, f2)).toBe(false);
    f2.advance(1600);
    expect(canCast(m2, nova, f2)).toBe(true);
    const sh = hero('Chaman', 60, 'dps', []);
    const f3 = fightOf([sh], [dummy(60)]);
    const earth = rankOf('Chaman', 'Earth Shock');
    const flame = rankOf('Chaman', 'Flame Shock');
    expect(earth.category).toBe(flame.category);
    f3.castNow(sh, earth, f3.foes[0]);
    f3.advance(5000);
    expect(canCast(sh, flame, f3)).toBe(false);
    f3.advance(6100);
    expect(canCast(sh, flame, f3)).toBe(true);
  });
});

describe('power', () => {
  it('mana: no spirit regen for 5 s after a spend, mp5 always; energy +20 per 2 s capped; rage from white hits only', () => {
    const pr = hero('Prêtre', 60, 'heal', []);
    setBase(pr, { mp5: 50 });
    const f = fightOf([pr], [dummy(60)]);
    const shield = rankOf('Prêtre', 'Power Word: Shield');
    f.castNow(pr, shield, pr);
    const m0 = pr.mana;
    f.advance(2100);
    expect(pr.mana - m0).toBeCloseTo(20, 6);
    f.advance(4100);
    expect(pr.mana - m0).toBeCloseTo(40, 6);
    f.advance(6100);
    expect(pr.mana - m0).toBeGreaterThan(70);
    // Energy.
    const ro = hero('Voleur', 20, 'dps', []);
    const f2 = fightOf([ro], [dummy(20)]);
    const ss = rankOf('Voleur', 'Sinister Strike');
    f2.castNow(ro, ss, f2.foes[0]);
    const e0 = ro.pow;
    expect(e0).toBeLessThan(100);
    f2.advance(2100);
    expect(ro.pow).toBe(Math.min(100, e0 + 20));
    f2.advance(30000);
    expect(ro.pow).toBeLessThanOrEqual(100);
    // Rage: a white hit gives 7.5 × dmg / RC(L), Heroic Strike none.
    const w = hero('Guerrier', 60, 'dps', []);
    setBase(w, { mainHand: { min: 100, max: 100, speedMs: 2000 }, ap: 0, hit: 100 });
    const tg = dummy(60);
    setBase(tg, { dodge: 0 });
    const f3 = fightOf([w], [tg]);
    until(f3, () => f3.log.some((r) => r.by === w.id && r.spell === 0 && r.amount));
    const first = f3.log.find((r) => r.by === w.id && r.spell === 0 && r.amount)!;
    expect(w.pow).toBeCloseTo(rageFromDamage(first.amount as number, 60), 1);
    expect(rageConversion(60)).toBeCloseTo(230.6, 0);
    const w2 = hero('Guerrier', 60, 'dps', []);
    setBase(w2, { mainHand: { min: 100, max: 100, speedMs: 2000 }, ap: 0, hit: 100 });
    const tg2 = dummy(60);
    setBase(tg2, { dodge: 0 });
    const f4 = fightOf([w2], [tg2]);
    const hs = rankOf('Guerrier', 'Heroic Strike', 1);
    w2.pow = 50;
    f4.castNow(w2, hs, tg2);
    expect(w2.pow).toBe(35);
    until(f4, () => f4.log.some((r) => r.by === w2.id && r.spell === hs.id && r.kind !== 'cast'));
    expect(w2.pow).toBe(35);
  });
});

describe('threat', () => {
  it('a melee pulls above 110 % of the tank, a caster above 130 %; Taunt holds 3 s; a pet Growl switches the target', () => {
    const tank = hero('Guerrier', 60, 'tank', []);
    const mg = mate('Mage', 60, 'dps', 'Mage', null, []);
    const ro = mate('Voleur', 60, 'dps', 'Voleur', null, []);
    const boss = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'boss' });
    const f = fightOf([tank, mg, ro], [boss]);
    expect(boss.target).toBe(tank.id);
    boss.threat.set(tank.id, 1000);
    boss.threat.set(ro.id, 1090);
    retarget(boss, f);
    expect(boss.target).toBe(tank.id);
    boss.threat.set(ro.id, 1101);
    retarget(boss, f);
    expect(boss.target).toBe(ro.id);
    boss.threat.set(ro.id, 0);
    boss.target = tank.id;
    boss.threat.set(mg.id, 1290);
    retarget(boss, f);
    expect(boss.target).toBe(tank.id);
    boss.threat.set(mg.id, 1301);
    retarget(boss, f);
    expect(boss.target).toBe(mg.id);
    f.castNow(tank, rankOf('Guerrier', 'Taunt'), boss);
    expect(boss.target).toBe(tank.id);
    expect(boss.threat.get(tank.id)!).toBeGreaterThan(boss.threat.get(mg.id)!);
    // Taunt's aura (MOD_TAUNT, 3 s) holds the boss on the warrior whatever the mage does, then the 130 % rule is back.
    boss.threat.set(mg.id, 1e6);
    retarget(boss, f);
    expect(boss.target).toBe(tank.id);
    f.advance(3100);
    retarget(boss, f);
    expect(boss.target).toBe(mg.id);
    // A hunter's pet growls at a creature that is after its owner: its Growl is the dump's, a threat of 110 at 20 and no taunt (issue #54): the monster turns on it
    // only once that threat, with its blows, passes the hunter's by 110 %.
    const h = hero('Chasseur', 20, 'dps', []);
    const pet = petUnit(CONTENT, h, 'npc:2958', 20, 'pet', petRotation(CONTENT, 'npc:2958', 20));
    pet.role = 'tank';
    const wolf = creatureUnit(CONTENT, plainCreature(20), 20, { id: 'wolf' });
    const f3 = fightOf([h, pet], [wolf]);
    wolf.target = h.id;
    wolf.threat.set(h.id, 100);
    f3.advance(5200);
    expect(f3.log.some((r) => r.by === pet.id && r.kind === 'cast' && r.spell === pet.rotation[0].spell.id)).toBe(true);
    expect(wolf.threat.get(pet.id) ?? 0).toBeGreaterThanOrEqual(110);
    expect(wolf.target).toBe(pet.id);
    expect(f3.log.some((r) => r.by === pet.id && r.kind === 'cast' && r.spell === 0)).toBe(false);
  });

  it('the damage a caster deals is the threat it holds', () => {
    const mg = mate('Mage', 60, 'dps', 'Mage', null, []);
    const d = dummy(60);
    setBase(d, { armor: 0 });
    const f = fightOf([mg], [d]);
    f.castNow(mg, rankOf('Mage', 'Fireball'), d);
    f.advance(4000);
    const hit = f.log.find((r) => r.by === mg.id && (r.kind === 'hit' || r.kind === 'crit') && r.spell === rankOf('Mage', 'Fireball').id)!;
    expect(hit).toBeTruthy();
    expect(d.threat.get(mg.id)!).toBeGreaterThanOrEqual(hit.amount as number);
  });
});

describe('conditions', () => {
  it('Execute only under 20 %; Eviscerate at 4 combo points and consumes them; Slice and Dice grows with them', () => {
    const w = hero('Guerrier', 30, 'dps', ['Execute']);
    w.pow = 100;
    const tg = dummy(30, { hp: 1000 });
    const f = fightOf([w], [tg]);
    f.advance(3000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === w.id)).toBe(false);
    tg.hp = 150;
    f.advance(6000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === w.id && r.spell === rankOf('Guerrier', 'Execute', 2)?.id || r.spell === rankOf('Guerrier', 'Execute', 1).id)).toBe(true);

    const ro = hero('Voleur', 30, 'dps', ['Eviscerate']);
    const tg2 = dummy(30);
    const f2 = fightOf([ro], [tg2]);
    giveCombo(ro, tg2, 3);
    f2.advance(4000);
    expect(f2.log.some((r) => r.kind === 'cast' && r.by === ro.id)).toBe(false);
    giveCombo(ro, tg2, 4);
    f2.advance(6000);
    expect(f2.log.some((r) => r.kind === 'cast' && r.by === ro.id)).toBe(true);
    // (Spent only if the blow landed: a miss keeps the points.)
    const landed = f2.log.some((r) => r.by === ro.id && r.spell === rankOf('Voleur', 'Eviscerate').id && (r.kind === 'hit' || r.kind === 'crit'));
    if (landed) expect(ro.combo).toBe(0);

    const sd = rankOf('Voleur', 'Slice and Dice', 1);
    const durations: number[] = [];
    for (const cp of [1, 5]) {
      const r = hero('Voleur', 30, 'dps', []);
      const dm = dummy(30);
      const fx = fightOf([r], [dm]);
      giveCombo(r, dm, cp);
      fx.castNow(r, sd, r);
      const a = r.auras.find((x) => x.id === sd.id)!;
      durations.push(a.until - fx.now);
      expect(r.stats.haste).toBeCloseTo(0.2, 6);
    }
    expect(durations).toEqual([9000, 21000]);
  });

  it('Bear Form gives rage at 0, Cat Form energy; Maul only in bear', () => {
    const dr = hero('Druide', 20, 'tank', []);
    const f = fightOf([dr], [dummy(20)]);
    const bear = rankOf('Druide', 'Bear Form', 1);
    const cat = rankOf('Druide', 'Cat Form');
    const maul = rankOf('Druide', 'Maul', 2);
    dr.pow = 0;
    expect(canCast(dr, maul, f)).toBe(false);
    f.castNow(dr, bear, dr);
    expect(dr.form).toBe('bear');
    expect(dr.power).toBe('rage');
    expect(dr.pow).toBe(0);
    dr.pow = 40;
    expect(canCast(dr, maul, f)).toBe(true);
    f.advance(2000);
    f.castNow(dr, cat, dr);
    expect(dr.form).toBe('cat');
    expect(dr.power).toBe('energy');
    expect(canCast(dr, maul, f)).toBe(false);
  });

  it('a Prêtre heals the hurt under 60 %, Greater Heal under 35 %; overheal is recorded, Renew is not recast, the shield soaks', () => {
    const pr = hero('Prêtre', 60, 'heal', ['Power Word: Shield', 'Renew', 'Greater Heal', 'Flash Heal', 'Lesser Heal']);
    const tk = mate('Guerrier', 60, 'tank', 'Tank');
    const d = dummy(60);
    const f = fightOf([pr, tk], [d]);
    tk.hp = tk.stats.hpMax * 0.3;
    let renews = 0;
    const renew = rankOf('Prêtre', 'Renew');
    for (let t = 500; t <= 12000; t += 500) {
      f.advance(t);
      tk.hp = Math.min(tk.hp, tk.stats.hpMax * 0.3);
    }
    renews = f.log.filter((r) => r.kind === 'cast' && r.by === pr.id && r.spell === renew.id).length;
    expect(renews).toBe(1);
    const heals = f.log.filter((r) => r.kind === 'heal' && r.by === pr.id);
    // (The Renew running on the tank is counted on the way: its projected life is over bigHealBelow, so the cheap heal goes. With nothing on the way, the big one does, below.)
    expect(heals.length).toBeGreaterThan(0);
    const pr1 = hero('Prêtre', 60, 'heal', ['Greater Heal', 'Lesser Heal']);
    const tk1 = mate('Guerrier', 60, 'tank', 'Tank');
    const f1 = fightOf([pr1, tk1], [dummy(60)]);
    tk1.hp = tk1.stats.hpMax * 0.3;
    f1.advance(2100);
    expect(f1.log.find((r) => r.kind === 'cast' && r.by === pr1.id)!.spell).toBe(rankOf('Prêtre', 'Greater Heal').id);
    expect(f.log.some((r) => r.kind === 'cast' && r.spell === rankOf('Prêtre', 'Power Word: Shield').id)).toBe(true);
    // Above 35 % but under 60 %: the cheap heal, not the big one.
    const pr2 = hero('Prêtre', 60, 'heal', ['Greater Heal', 'Flash Heal', 'Lesser Heal']);
    const tk2 = mate('Guerrier', 60, 'tank', 'Tank');
    const f2 = fightOf([pr2, tk2], [dummy(60)]);
    tk2.hp = tk2.stats.hpMax * 0.5;
    // (The healer looks again at the 2 s regen tick when nothing hurt it first.)
    f2.advance(2100);
    const cast = f2.log.find((r) => r.kind === 'cast' && r.by === pr2.id)!;
    expect(cast.spell).toBe(rankOf('Prêtre', 'Lesser Heal').id);
    // Overheal.
    const pr3 = hero('Prêtre', 60, 'heal', []);
    const mg = mate('Mage', 60, 'dps', 'Mage');
    const f3 = fightOf([pr3, mg], [dummy(60)]);
    mg.hp = mg.stats.hpMax - 100;
    f3.castNow(pr3, rankOf('Prêtre', 'Greater Heal'), mg);
    f3.advance(4000);
    const over = f3.log.find((r) => r.kind === 'heal')!;
    expect(over.over).toBeGreaterThan(1000);
    expect(pr3.meter.overheal).toBeGreaterThan(1000);
    // The shield soaks the blow and fades once spent.
    const pr4 = hero('Prêtre', 60, 'heal', []);
    const tk4 = mate('Guerrier', 60, 'tank', 'Tank');
    const hitter = dummy(60, { dmg: [2000, 2000] });
    const f4 = fightOf([pr4, tk4], [hitter]);
    hitter.target = tk4.id;
    const pws = rankOf('Prêtre', 'Power Word: Shield');
    f4.castNow(pr4, pws, tk4);
    f4.advance(8000);
    expect(tk4.meter.absorbed).toBeGreaterThan(0);
    expect(f4.log.some((r) => r.kind === 'absorb' && r.to === tk4.id)).toBe(true);
    expect(f4.log.some((r) => r.kind === 'fade' && r.spell === pws.id)).toBe(true);
    expect(tk4.auras.some((a) => a.id === pws.id)).toBe(false);
    expect(absorb(tk4, 10, 'physical').absorbed).toBe(0);
  });
});

function squad(seed: number, log = true): Fight {
  const party = [hero('Guerrier', 40, 'tank', undefined, 'hero'), mate('Mage', 40, 'dps', 'Mage'), mate('Prêtre', 40, 'heal', 'Priest'), mate('Voleur', 40, 'dps', 'Rogue')];
  const foes = [creatureUnit(CONTENT, plainCreature(40), 40, { id: 'a' }), creatureUnit(CONTENT, creatureNamed('Defias Pillager'), 40, { id: 'b' })];
  return newFight({ content: CONTENT, rng: new Rng(seed), party, foes, log, logMax: 1_000_000 });
}

describe('the blows durability hangs on (onBlow)', () => {
  /** The hero (10,000 life, or `hp`) against a dummy that swings `dmg` a blow every 2 s: every blow that reaches onBlow, with the victim's life at that moment. */
  function blows(o: { hp?: number; dmg: [number, number]; foeHp?: number }) {
    const h = hero('Guerrier', 20, 'tank', undefined, 'hero');
    setBase(h, { hpMax: 10_000, armor: 0, dodge: 0, parry: 0, block: 0, mainHand: { min: 80, max: 150, speedMs: 2700 }, ap: 1000, hit: 100 });
    h.hp = o.hp ?? 10_000;
    const d = dummy(20, { dmg: o.dmg, hp: o.foeHp });
    const seen: Array<{ by: string; to: string; hp: number }> = [];
    const f = newFight({ content: CONTENT, rng: new Rng(1), party: [h], foes: [d], log: true, logMax: 1_000_000, onBlow: (by, to) => seen.push({ by: by.id, to: to.id, hp: to.hp }) });
    return { f, seen };
  }
  const damaging = (f: Fight, to: string) => f.log.filter((r) => ['hit', 'crit', 'crush', 'glance', 'periodic'].includes(r.kind) && r.to === to && (r.amount ?? 0) >= 1);

  it('is called for every blow that does damage and leaves its victim alive, the hero’s and the one at them, once each', () => {
    const { f, seen } = blows({ dmg: [20, 20] });
    f.advance(30_000);
    const atHero = seen.filter((s) => s.to === 'hero');
    const atFoe = seen.filter((s) => s.to === 'dummy');
    expect(atHero.length).toBeGreaterThan(5);
    expect(atFoe.length).toBeGreaterThan(5);
    expect(seen.every((s) => s.hp > 0 && s.by !== s.to)).toBe(true);
    expect(atHero).toHaveLength(damaging(f, 'hero').length);
    expect(atFoe).toHaveLength(damaging(f, 'dummy').length);
  });

  it('is not called for a killing blow, nor for a blow that does no damage', () => {
    // 15 life against 20 a blow: the first blow at the hero kills them, and rolls nothing.
    const dying = blows({ hp: 15, dmg: [20, 20] });
    dying.f.advance(30_000);
    expect(dying.f.over).toBe('wipe');
    expect(dying.seen.filter((s) => s.to === 'hero')).toHaveLength(0);
    // The foe's blows are zeroes: only the hero's land, and the foe's last one (the kill) rolls nothing.
    const soft = blows({ dmg: [0, 0], foeHp: 600 });
    soft.f.advance(60_000);
    expect(soft.f.over).toBe('win');
    expect(soft.seen.filter((s) => s.to === 'hero')).toHaveLength(0);
    const hits = damaging(soft.f, 'dummy');
    expect(hits.length).toBeGreaterThan(1);
    expect(soft.seen.filter((s) => s.to === 'dummy')).toHaveLength(hits.length - 1);
  });
});

describe('the healing potion', () => {
  /** The hero (10,000 life, at `hp`) against a dummy that swings 20 a blow every 2 s: they lose about 10 life a second. */
  function drinker(o: { hp?: number; potion?: Partial<PotionOptions> | null; seed?: number } = {}) {
    const h = hero('Guerrier', 20, 'tank', undefined, 'hero');
    setBase(h, { hpMax: 10_000, armor: 0, dodge: 0, parry: 0, block: 0 });
    h.hp = o.hp ?? 10_000;
    const d = dummy(20, { dmg: [20, 20] });
    const drunk: Array<{ healed: number; left: number; before: number }> = [];
    const potion: PotionOptions | undefined = o.potion === null ? undefined : { unit: 'hero', id: 118, min: 70, max: 90, below: 30, cooldownMs: 120_000, readyIn: 0, count: 3, ...o.potion, onDrink: (healed, left) => drunk.push({ healed, left, before: (h.hp - healed) / h.stats.hpMax }) };
    const f = newFight({ content: CONTENT, rng: new Rng(o.seed ?? 1), party: [h], foes: [d], log: true, logMax: 1_000_000, potion });
    return { f, h, drunk, potions: () => f.log.filter((r) => r.kind === 'heal' && r.spell === -118) };
  }

  it('is drunk when a blow leaves the hero alive under 30 %: instant, a heal record of the potion, the count down, in its range', () => {
    const { f, h, drunk, potions } = drinker({ hp: 3_050 });
    f.advance(20_000);
    expect(drunk).toHaveLength(1);
    // Under 30 % and alive when it was drunk, in the range, to the hero, a heal record whose spell is -118 (the item's number).
    expect(drunk[0].before).toBeGreaterThan(0);
    expect(drunk[0].before).toBeLessThan(0.3);
    expect(drunk[0].healed).toBeGreaterThanOrEqual(70);
    expect(drunk[0].healed).toBeLessThanOrEqual(90);
    expect(drunk[0].left).toBe(2);
    const rec = potions();
    expect(rec).toHaveLength(1);
    expect(rec[0]).toMatchObject({ by: 'hero', to: 'hero', kind: 'heal', spell: -118, amount: drunk[0].healed });
    // It heals like a heal: the hero's meter has it, under that spell id.
    expect(h.meter.healed).toBe(drunk[0].healed);
    expect(h.meter.bySpell.get(-118)).toMatchObject({ n: 1, amount: drunk[0].healed });
    // It is not a cast: no GCD, no cast record of it.
    expect(f.log.some((r) => r.kind === 'cast' && r.spell === -118)).toBe(false);
  });

  it('is not drunk above 30 %, or with none carried', () => {
    const above = drinker({ hp: 9_000 });
    above.f.advance(60_000);
    expect(above.drunk).toHaveLength(0);
    // Just under 30 % with no potion in the pocket: nothing happens, the engine has no potion at all.
    for (const potion of [null, { count: 0 }] as const) {
      const none = drinker({ hp: 3_050, potion });
      none.f.advance(30_000);
      expect(none.drunk).toHaveLength(0);
      expect(none.potions()).toHaveLength(0);
    }
  });

  it('is kept by a hero under the threshold who is winning anyway: drunk only when they would fall before the foes', () => {
    // A hero with a weapon at 33 % (3,300 life, set once in the fight: the warrior's prebuff costs life), losing about 10
    // life a second, against a dummy of 6,000 life: by the time a blow takes them under 30 % the fight has a pace, they
    // kill it long before it kills them, and the potion stays. (With no pace yet, the first blow of a fight begun under
    // the threshold, they drink: the other tests.)
    const h = hero('Guerrier', 20, 'tank', undefined, 'hero');
    setBase(h, { hpMax: 10_000, armor: 0, dodge: 0, parry: 0, block: 0, mainHand: { min: 80, max: 150, speedMs: 2700 }, ap: 1000, hit: 100 });
    let drunk = 0;
    const potion: PotionOptions = { unit: 'hero', id: 118, min: 70, max: 90, below: 30, cooldownMs: 120_000, readyIn: 0, count: 3, onDrink: () => drunk++ };
    const f = newFight({ content: CONTENT, rng: new Rng(1), party: [h], foes: [dummy(20, { hp: 6_000, dmg: [20, 20] })], potion });
    h.hp = 3_300;
    f.advance(600_000);
    expect(f.over).toBe('win');
    expect(h.hp / h.stats.hpMax).toBeLessThan(0.3);
    expect(drunk).toBe(0);
  });

  it('shares its cooldown: not twice within the potion’s 2 min, again after it, and the cooldown runs across fights', () => {
    const a = drinker({ hp: 3_050 });
    a.f.advance(100_000);
    expect(a.drunk).toHaveLength(1);
    // Still under 30 % all that time (the hero loses about 1,000 life in 100 s, a potion gives back 80): the second one waits for the cooldown.
    expect(a.h.hp / a.h.stats.hpMax).toBeLessThan(0.3);
    a.f.advance(130_000);
    expect(a.drunk).toHaveLength(2);
    expect(a.drunk[1].left).toBe(1);
    expect(a.potions()[1].t).toBeGreaterThanOrEqual(a.potions()[0].t + 120_000);
    // The next fight starts with what is left of it (Player.potionCd): 60 s still to wait.
    const b = drinker({ hp: 3_050, potion: { readyIn: 60_000 } });
    b.f.advance(59_000);
    expect(b.drunk).toHaveLength(0);
    b.f.advance(80_000);
    expect(b.drunk).toHaveLength(1);
    expect(b.potions()[0].t).toBeGreaterThanOrEqual(60_000);
  });

  it('is not drunk while the hero is stunned: the first blow after the stun does it', () => {
    const { f, h, drunk, potions } = drinker({ hp: 3_050 });
    h.stunnedUntil = 30_000;
    f.advance(29_000);
    expect(drunk).toHaveLength(0);
    f.advance(60_000);
    expect(drunk).toHaveLength(1);
    expect(potions()[0].t).toBeGreaterThanOrEqual(30_000);
  });

  it('only the unit named drinks: a mate under 30 % does not', () => {
    const { f, h } = drinker({ hp: 9_000 });
    const m = mate('Prêtre', 20, 'heal', 'Soin');
    setBase(m, { hpMax: 1_000 });
    m.hp = 200;
    f.addParty(m);
    // Everyone is hit by the dummy in turn, the priest too: no potion for him, he has none.
    f.advance(30_000);
    expect(f.log.filter((r) => r.spell === -118)).toHaveLength(0);
    expect(h.meter.bySpell.has(-118)).toBe(false);
  });

  it('rolls over its whole range from the fight’s Rng, the same for the same seed', () => {
    const amounts = Array.from({ length: 60 }, (_, s) => {
      const { f, drunk } = drinker({ hp: 3_050, seed: s + 1 });
      f.advance(20_000);
      return drunk[0]?.healed ?? -1;
    });
    expect(Math.min(...amounts)).toBeGreaterThanOrEqual(70);
    expect(Math.max(...amounts)).toBeLessThanOrEqual(90);
    expect(Math.min(...amounts)).toBeLessThan(75);
    expect(Math.max(...amounts)).toBeGreaterThan(85);
    const a = drinker({ hp: 3_050, seed: 9 });
    const b = drinker({ hp: 3_050, seed: 9 });
    a.f.advance(60_000);
    for (let t = 17; t < 60_000 + 17; t += 17) b.f.advance(t);
    expect(JSON.stringify(b.f.log)).toBe(JSON.stringify(a.f.log));
    expect(b.f.rng.state).toBe(a.f.rng.state);
  });

});

describe('the mana potion', () => {
  /**
   * A mage with one spell (Fireball: 95 mana a cast, about 105 damage every 3 s) at a dummy of `foeHp` life that hits `foeDmg` every 2 s: they
   * spend their pool in about a dozen seconds. The mana potion (the Lesser Mana Potion's 280-360) is in the pocket, the healing one
   * (the Lesser Healing Potion's 140-180) beside it when `heal` is given; `hp` makes the hero a 10,000-life one at that life.
   */
  function sipper(o: { mana?: number; foeHp?: number; foeDmg?: number; hp?: number; potion?: Partial<PotionOptions> | null; heal?: Partial<PotionOptions>; seed?: number } = {}) {
    const h = hero('Mage', 20, 'dps', ['Fireball'], 'hero');
    if (o.hp !== undefined) {
      setBase(h, { hpMax: 10_000 });
      h.hp = o.hp;
    }
    h.mana = o.mana ?? h.manaMax;
    const d = dummy(20, { hp: o.foeHp ?? 1e9, dmg: [o.foeDmg ?? 0, o.foeDmg ?? 0] });
    let fight: Fight | undefined;
    const drunk: Array<{ got: number; left: number; mana: number; t: number; dealt: number }> = [];
    const potion: PotionOptions | undefined = o.potion === null ? undefined : { unit: 'hero', id: 3385, min: 280, max: 360, mana: true, below: 20, cooldownMs: 120_000, readyIn: 0, count: 3, ...o.potion, onDrink: (got, left) => drunk.push({ got, left, mana: h.mana, t: fight?.now ?? 0, dealt: h.meter.dealt }) };
    const heal: PotionOptions | undefined = o.heal ? { unit: 'hero', id: 858, min: 140, max: 180, below: 30, cooldownMs: 120_000, readyIn: 0, count: 3, ...o.heal } : undefined;
    const f = newFight({ content: CONTENT, rng: new Rng(o.seed ?? 1), party: [h], foes: [d], log: true, logMax: 1_000_000, potion: heal, manaPotion: potion });
    fight = f;
    const healed = () => f.log.filter((r) => r.kind === 'heal' && r.spell === -858).length;
    return { f, h, d, drunk, healed, records: () => f.log.filter((r) => r.kind === 'energize' && r.spell === -3385) };
  }

  it('is drunk when the mage’s mana falls under 20 % and, at the fight’s pace, they would run dry before the foe falls: an energize record of the potion, the count down, in its range', () => {
    const { f, h, drunk, records } = sipper();
    f.advance(60_000);
    expect(drunk.length).toBeGreaterThan(0);
    const first = drunk[0];
    // Gave what it rolled (280-360) to a pool that had room for it, after the cast that took the pool under 20 %.
    expect(first.got).toBeGreaterThanOrEqual(280);
    expect(first.got).toBeLessThanOrEqual(360);
    expect(first.left).toBe(2);
    expect(first.mana).toBeGreaterThanOrEqual(first.got);
    expect(first.mana - first.got).toBeLessThan(0.2 * h.manaMax);
    const rec = records();
    expect(rec[0]).toMatchObject({ by: 'hero', to: 'hero', kind: 'energize', spell: -3385, amount: Math.round(first.got) });
    // It is not a cast: no GCD, no cast record of it, and no heal record.
    expect(f.log.some((r) => r.kind === 'cast' && r.spell === -3385)).toBe(false);
    expect(f.log.some((r) => r.kind === 'heal' && r.spell === -3385)).toBe(false);
    expect(h.mana).toBeLessThanOrEqual(h.manaMax);
  });

  it('is not drunk while the pool is over 20 %, with none carried, or by a unit that is not the one named', () => {
    const full = sipper();
    full.f.advance(8_000);
    expect(full.drunk).toHaveLength(0);
    for (const potion of [null, { count: 0 }] as const) {
      const none = sipper({ potion });
      none.f.advance(40_000);
      expect(none.drunk).toHaveLength(0);
      expect(none.records()).toHaveLength(0);
    }
    const other = sipper({ potion: { unit: 'someone' } });
    other.f.advance(40_000);
    expect(other.drunk).toHaveLength(0);
  });

  it('is kept by a mage who is winning anyway: the foe falls before the mana would run out', () => {
    // The first fight finds the moment the potion is drunk and what the mage had dealt by then; the second gives the foe just that much life
    // and a few points more: it is nearly down when the pool is, and the potion stays in the pocket.
    const probe = sipper();
    probe.f.advance(60_000);
    const at = probe.drunk[0];
    const easy = sipper({ foeHp: Math.ceil(at.dealt) + 40 });
    easy.f.advance(60_000);
    expect(easy.f.over).toBe('win');
    expect(easy.drunk).toHaveLength(0);
  });

  it('shares the cooldown with the healing potion, which goes first when both would drink: one drink of either starts it for both', () => {
    // The healing potion first: the hero sits at 29 % of their life and is hit, it drinks at the first blow; the mana potion, wanted all the while, waits the 2 minutes.
    const a = sipper({ heal: {}, hp: 2_900, foeDmg: 20 });
    a.f.advance(100_000);
    expect(a.healed()).toBe(1);
    expect(a.h.mana).toBeLessThan(0.2 * a.h.manaMax);
    expect(a.drunk).toHaveLength(0);
    // At 2 minutes both are ready again and both wanted: the healing potion, still under 30 %, is the one drunk again.
    a.f.advance(150_000);
    expect(a.healed()).toBe(2);
    expect(a.drunk).toHaveLength(0);
    // The mana potion first: the pool falls under 20 % with the hero well; the healing potion, wanted later, waits for the cooldown it started.
    const b = sipper({ heal: {}, hp: 10_000, foeDmg: 20 });
    b.f.advance(30_000);
    expect(b.drunk).toHaveLength(1);
    b.h.hp = 2_900;
    b.f.advance(100_000);
    expect(b.healed()).toBe(0);
    b.f.advance(230_000);
    expect(b.healed()).toBe(1);
    // Both wanted at the same moment (neither is ready before 5 s, and the pool is under 20 % by then): the healing potion is the one drunk, the mana one stays in the pocket.
    const c = sipper({ heal: { readyIn: 5_000 }, potion: { readyIn: 5_000 }, mana: 200, hp: 2_900, foeDmg: 20 });
    c.f.advance(30_000);
    expect(c.healed()).toBe(1);
    expect(c.drunk).toHaveLength(0);
  });

  it('shares its cooldown with itself: not twice within 2 min, again after it, and the cooldown runs across fights', () => {
    const a = sipper();
    a.f.advance(100_000);
    expect(a.drunk).toHaveLength(1);
    a.f.advance(230_000);
    expect(a.drunk).toHaveLength(2);
    expect(a.drunk[1].left).toBe(1);
    expect(a.records()[1].t).toBeGreaterThanOrEqual(a.records()[0].t + 120_000);
    // The next fight starts with what is left of it (Player.potionCd).
    const b = sipper({ potion: { readyIn: 60_000 } });
    b.f.advance(59_000);
    expect(b.drunk).toHaveLength(0);
    b.f.advance(80_000);
    expect(b.drunk).toHaveLength(1);
    expect(b.records()[0].t).toBeGreaterThanOrEqual(60_000);
  });

  it('is not drunk while the mage is stunned: the first look after the stun does it', () => {
    const { f, h, drunk, records } = sipper();
    h.stunnedUntil = 30_000;
    f.advance(29_000);
    expect(drunk).toHaveLength(0);
    f.advance(90_000);
    expect(drunk).toHaveLength(1);
    expect(records()[0].t).toBeGreaterThanOrEqual(30_000);
  });

  it('rolls over its whole range from the fight’s Rng, the same for the same seed, and the hand drinks it too', () => {
    const amounts = Array.from({ length: 60 }, (_, s) => {
      const { f, drunk } = sipper({ seed: s + 1 });
      f.advance(60_000);
      return drunk[0]?.got ?? -1;
    });
    expect(Math.min(...amounts)).toBeGreaterThanOrEqual(280);
    expect(Math.max(...amounts)).toBeLessThanOrEqual(360);
    expect(Math.min(...amounts)).toBeLessThan(290);
    expect(Math.max(...amounts)).toBeGreaterThan(350);
    const a = sipper({ seed: 9 });
    const b = sipper({ seed: 9 });
    a.f.advance(60_000);
    for (let t = 17; t < 60_000 + 17; t += 17) b.f.advance(t);
    expect(JSON.stringify(b.f.log)).toBe(JSON.stringify(a.f.log));
    expect(b.f.rng.state).toBe(a.f.rng.state);
    // By hand: the pocket's own drink, whenever the pool has room, and the refusals say why.
    const hand = sipper({ mana: 300 });
    expect(hand.f.drinkByHand('mana')).toBe('ok');
    expect(hand.drunk).toHaveLength(1);
    expect(hand.f.drinkByHand('mana')).toBe('cooldown');
    expect(hand.f.drinkByHand('potion')).toBe('none');
    const full = sipper();
    // (The mage has cast as the fight began: the pool is filled again.)
    full.h.mana = full.h.manaMax;
    expect(full.f.drinkByHand('mana')).toBe('full');
    expect(sipper({ potion: null }).f.drinkByHand('mana')).toBe('none');
  });
});

describe('determinism and cost', () => {
  it('the same seed gives the same fight, whatever the step; another seed differs', () => {
    const a = squad(5);
    const b = squad(5);
    const c = squad(5);
    const d = squad(6);
    a.advance(90000);
    for (let t = 17; t < 90000 + 17; t += 17) b.advance(t);
    for (let t = 100; t <= 90000; t += 100) c.advance(t);
    d.advance(90000);
    expect(a.log.length).toBeGreaterThan(100);
    expect(JSON.stringify(b.log)).toBe(JSON.stringify(a.log));
    expect(JSON.stringify(c.log)).toBe(JSON.stringify(a.log));
    expect(b.over).toBe(a.over);
    expect(c.over).toBe(a.over);
    expect(b.rng.state).toBe(a.rng.state);
    expect(c.rng.state).toBe(a.rng.state);
    expect(JSON.stringify(d.log)).not.toBe(JSON.stringify(a.log));
  });

  it('never touches Math.random: 50 fights through the engine', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random in the fight engine');
    });
    try {
      for (let s = 1; s <= 50; s++) squad(s, false).run(120000);
    } finally {
      spy.mockRestore();
    }
  });

  it('forty mates against one creature end under the time limit with fewer than 200,000 events', () => {
    const classes: Array<[string, 'tank' | 'heal' | 'dps']> = [['Guerrier', 'tank'], ['Mage', 'dps'], ['Prêtre', 'heal'], ['Voleur', 'dps'], ['Paladin', 'heal'], ['Chasseur', 'dps'], ['Démoniste', 'dps'], ['Chaman', 'heal']];
    const party = Array.from({ length: 40 }, (_, i) => mate(classes[i % classes.length][0], 60, classes[i % classes.length][1], `m${i}`));
    const c = { ...plainCreature(60), hp: [1_000_000, 1_000_000] as [number, number], rank: 'elite' as const };
    const boss = creatureUnit(CONTENT, c, 60, { id: 'boss' });
    const f = newFight({ content: CONTENT, rng: new Rng(2), party, foes: [boss], log: false });
    const res = f.run(600000);
    expect(res).not.toBe('timeout');
    expect(f.events).toBeLessThan(200_000);
    console.log(`40 mates vs 1,000,000 hp: ${res} at ${(f.now / 1000).toFixed(0)} s, ${f.events} events`);
  });
});

describe('the estimate', () => {
  function solo(cls: string, level: number): { est: number; sim: number; losses: number } {
    const c = plainCreature(level);
    const quiet = { ...c, dmg: [0, 0] as [number, number], ap: 0 };
    const times: number[] = [];
    for (let s = 1; s <= 200; s++) {
      const h = hero(cls, level, 'dps');
      const m = creatureUnit(CONTENT, quiet, level, { id: 'm' });
      const f = newFight({ content: CONTENT, rng: new Rng(s), party: [h], foes: [m], log: false });
      if (f.run(300000) === 'win') times.push(f.now);
    }
    const h = hero(cls, level, 'dps');
    const m = creatureUnit(CONTENT, quiet, level, { id: 'm' });
    return { est: ttk([h], [m]) * 1000, sim: mean(times), losses: 200 - times.length };
  }

  it('ttk stays within 15 % of the mean simulated solo fight (Guerrier 10, Mage 30, no gear)', () => {
    for (const [cls, level] of [['Guerrier', 10], ['Mage', 30]] as const) {
      const r = solo(cls, level);
      console.log(`${cls} ${level}: estimate ${(r.est / 1000).toFixed(1)} s, simulated ${(r.sim / 1000).toFixed(1)} s (${r.losses} timeouts)`);
      expect(r.losses).toBe(0);
      expect(Math.abs(r.est / r.sim - 1)).toBeLessThan(0.15);
    }
  });
});

describe('combo points are on the target (Classic)', () => {
  const rogue = (): { r: Unit; a: Unit; b: Unit; f: Fight } => {
    const r = hero('Voleur', 40, 'dps', []);
    const a = dummy(40, { id: 'a', hp: 1e6 });
    const b = dummy(40, { id: 'b', hp: 1e6 });
    for (const d of [a, b]) setBase(d, { dodge: 0, parry: 0, armor: 0 });
    return { r, a, b, f: fightOf([r], [a, b]) };
  };
  const ss = rankOf('Voleur', 'Sinister Strike');
  const evis = rankOf('Voleur', 'Eviscerate');

  it('building on another target starts the points over', () => {
    const { r, a, b, f } = rogue();
    for (let i = 0; i < 40 && !(r.comboOn === 'a' && r.combo === 1); i++) f.castNow(r, ss, a);
    expect([r.comboOn, r.combo]).toEqual(['a', 1]);
    for (let i = 0; i < 40 && r.comboOn !== 'b'; i++) f.castNow(r, ss, b);
    expect([r.comboOn, r.combo]).toEqual(['b', 1]);
  });

  it('a missed finisher keeps its points; a landed one spends them', () => {
    const { r, a, f } = rogue();
    setBase(a, { dodge: 1000 });
    giveCombo(r, a, 4);
    f.castNow(r, evis, a);
    expect(f.log.some((x) => x.by === r.id && x.spell === evis.id && (x.kind === 'dodge' || x.kind === 'miss'))).toBe(true);
    expect([r.comboOn, r.combo]).toEqual(['a', 4]);
    setBase(a, { dodge: 0 });
    for (let i = 0; i < 40 && r.combo > 0; i++) f.castNow(r, evis, a);
    expect([r.comboOn, r.combo]).toEqual([null, 0]);
  });

  it('a finisher reads only the points on its target, and the target falling loses them', () => {
    const { r, a, b, f } = rogue();
    giveCombo(r, a, 5);
    expect(pointsOn(r, a)).toBe(5);
    expect(pointsOn(r, b)).toBe(0);
    const fin = hero('Voleur', 40, 'dps', ['Eviscerate']);
    const f2 = fightOf([fin], [a, b]);
    giveCombo(fin, a, 5);
    expect(pickTarget(fin, fin.rotation[0], f2)).toBe(a);
    giveCombo(fin, b, 5);
    expect(pickTarget(fin, fin.rotation[0], f2)).toBeNull();
    a.hp = 1;
    for (let i = 0; i < 40 && a.alive; i++) f.castNow(r, ss, a);
    expect(a.alive).toBe(false);
    expect([r.comboOn, r.combo]).toEqual([null, 0]);
  });

  it('Kidney Shot rank 1 stuns 1 s per point, and no longer for ever', () => {
    const ks = CONTENT.spells[408];
    expect(ks.durationPerCombo).toBe(1000);
    for (const n of [1, 3]) {
      const { r, a, f } = rogue();
      giveCombo(r, a, n);
      for (let i = 0; i < 20 && !a.auras.some((x) => x.id === 408); i++) { giveCombo(r, a, n); f.castNow(r, ks, a); }
      const au = a.auras.find((x) => x.id === 408)!;
      expect(au).toBeTruthy();
      expect(au.until - f.now).toBe(n * 1000);
      expect(Number.isFinite(au.until)).toBe(true);
    }
  });
});

describe('the damage shaman in melee', () => {
  it('stands in melee with his swings on, and the healer stays at range', () => {
    const s = hero('Chaman', 40, 'dps');
    const h = hero('Chaman', 40, 'heal');
    expect(s.autoMelee).toBe(true);
    const f = fightOf([s, h], [dummy(40)]);
    expect(atRange(f, s)).toBe(false);
    expect(atRange(f, h)).toBe(true);
  });

  it('lands white swings that carry his weapon imbue', () => {
    const swings = (imbued: boolean): number[] => {
      const s = hero('Chaman', 40, 'dps', []);
      expect(s.posture).toBeTruthy();
      if (!imbued) s.posture = undefined;
      setBase(s, { mainHand: { min: 50, max: 80, speedMs: 2600 }, hit: 100 });
      const t = dummy(40);
      const f = fightOf([s], [t]);
      f.run(30_000);
      expect(!!s.enchant).toBe(imbued);
      return f.log.filter((r) => r.by === s.id && r.spell === 0 && (r.kind === 'hit' || r.kind === 'crit')).map((r) => r.amount as number);
    };
    const bare = swings(false);
    const imbued = swings(true);
    expect(bare.length).toBeGreaterThan(3);
    expect(imbued.length).toBeGreaterThan(3);
    expect(mean(imbued)).toBeGreaterThan(mean(bare));
  });
});
