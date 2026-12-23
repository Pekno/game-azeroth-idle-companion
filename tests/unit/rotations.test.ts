import { describe, expect, it } from 'vitest';
import { RACE_OF, dummy, fightOf, giveCombo, inPosture, mate, rankOf, rotationFor } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { applyForm, conditionOf, pickTarget, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import { canCast, castBlock } from '../../src/sim/combat/spells.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { generateGear, parK, personUnit } from '../../src/sim/mate-gear.ts';
import { usesOf, utilityOf } from '../../src/sim/uses.ts';
import type { Role } from '../../src/sim/types.ts';

/*
 * What the melee classes really press (rotation.ts). Three mistakes the fights had: a rogue's Slice and Dice took every combo
 * point and his Feint every spare bit of energy, a cat druid's Tiger's Fury and Rake starved Claw, and two warriors kept
 * replacing each other's Sunder Armor. Each test plays the real class behind a warrior tank who is being hit.
 */

const C = CONFIG.combat.conditions;
const L = 60;
/** A foe the three of them fell in about a minute. */
const FALLS = 20_000;

const person = (name: string, cls: string, role: Role, id = name): Unit => {
  const who = { name, cls, role, level: L };
  return inPosture(personUnit(CONTENT, { ...who, id, race: RACE_OF[cls], rotation: rotationFor(cls, role, L) }, generateGear(CONTENT, who, parK(L))), cls, role, L, false, true);
};

/** Casts by spell name over several people, per person; the unit of the last fight. */
function casts(cls: string, role: Role, hp?: number, ms = 60_000): { n: Map<string, number>; rate: number } {
  const n = new Map<string, number>();
  const PEOPLE = 8;
  let dealt = 0;
  for (let i = 0; i < PEOPLE; i++) {
    const u = person(`Person${i}`, cls, role, 'M');
    const tank = person(`Tank${i}`, 'Guerrier', 'tank', 'T');
    const heal = person(`Heal${i}`, 'Prêtre', 'heal', 'H');
    const foe = dummy(L, { armor: 3400, id: 'foe0', dmg: [180, 240], ...(hp ? { hp } : {}) });
    const f = fightOf([tank, heal, u], [foe], i * 13 + 1, true);
    f.run(ms);
    dealt += u.meter.dealt / (Math.max(1, f.now) / 1000);
    for (const r of f.log) if (r.kind === 'cast' && r.by === u.id) { const name = CONTENT.spells[r.spell]?.name ?? '?'; n.set(name, (n.get(name) ?? 0) + 1 / PEOPLE); }
  }
  return { n, rate: dealt / PEOPLE };
}

const line = (u: Unit, name: string) => {
  const r = u.rotation.find((x) => x.line === name);
  if (!r) throw new Error(`no line ${name}`);
  return r;
};

describe('the rogue', () => {
  it('Slice and Dice leaves combo points to the others: he keeps it up and plays Eviscerate at five points, as the combat rogue of Classic does (Rupture is the last of the bar)', () => {
    const long = casts('Voleur', 'dps').n;
    expect(long.get('Slice and Dice') ?? 0).toBeGreaterThan(0.5);
    expect(long.get('Eviscerate') ?? 0).toBeGreaterThan(long.get('Rupture') ?? 0);
    expect(long.get('Eviscerate') ?? 0).toBeGreaterThanOrEqual(1);
    const falling = casts('Voleur', 'dps', FALLS, 120_000).n;
    // (≈ one fight in three of 40 s: four points take ≈ 20 s, and the first go to Slice and Dice.)
    expect(falling.get('Eviscerate') ?? 0).toBeGreaterThan(0.1);
  });

  it('a self-buff of a finisher waits its turn after being played, and only while there is another finisher to play', () => {
    const u = person('Sur', 'Voleur', 'dps', 'M');
    const foe = dummy(L, { id: 'foe0' });
    const f = fightOf([person('Tank', 'Guerrier', 'tank', 'T'), u], [foe], 3, false);
    giveCombo(u, foe, 5);
    const sd = line(u, 'Slice and Dice');
    expect(pickTarget(u, sd, f)).toBe(u);
    u.lastFinisher = 'Slice and Dice';
    expect(pickTarget(u, sd, f)).toBeNull();
    // Alone on the bar: nothing else wants the points.
    u.rotation = [sd];
    expect(pickTarget(u, sd, f)).toBe(u);
  });

  it('on a foe about to fall, the points go to the finisher that hits now', () => {
    const u = person('Sur', 'Voleur', 'dps', 'M');
    const foe = dummy(L, { id: 'foe0', hp: 10_000 });
    const f = fightOf([person('Tank', 'Guerrier', 'tank', 'T'), u], [foe], 3, false);
    giveCombo(u, foe, 5);
    foe.hp = foe.stats.hpMax * (C.finishBelow - 0.05);
    expect(pickTarget(u, line(u, 'Slice and Dice'), f)).toBeNull();
    expect(pickTarget(u, line(u, 'Rupture'), f)).toBeNull();
    expect(pickTarget(u, line(u, 'Eviscerate'), f)).toBe(foe);
    foe.hp = foe.stats.hpMax * (C.finishBelow + 0.05);
    expect(pickTarget(u, line(u, 'Rupture'), f)).toBe(foe);
  });

  it('Feint is no filler: not while the tank is well ahead, yes close to his threat or under the blows', () => {
    const feint = rankOf('Voleur', 'Feint');
    expect(conditionOf(feint)).toBe('shed');
    const u = person('Sur', 'Voleur', 'dps', 'M');
    const tank = person('Tank', 'Guerrier', 'tank', 'T');
    const foe = dummy(L, { id: 'foe0' });
    const f = fightOf([tank, u], [foe], 3, false);
    const r = line(u, 'Feint');
    foe.target = tank.id;
    foe.threat.set(tank.id, 1000);
    foe.threat.set(u.id, 1000 * (C.shedAt - 0.1));
    expect(pickTarget(u, r, f)).toBeNull();
    foe.threat.set(u.id, 1000 * (C.shedAt + 0.1));
    expect(pickTarget(u, r, f)).toBe(foe);
    foe.threat.set(u.id, 0);
    foe.target = u.id;
    expect(pickTarget(u, r, f)).toBe(foe);
  });

  it('alone, a rogue has nobody to shed threat to', () => {
    const u = person('Seul', 'Voleur', 'dps', 'M');
    const foe = dummy(L, { id: 'foe0' });
    const f = fightOf([u], [foe], 3, false);
    foe.target = u.id;
    expect(pickTarget(u, line(u, 'Feint'), f)).toBeNull();
  });
});

describe('the cat druid', () => {
  it('spends on his strikes: Tiger’s Fury only out of spare energy, Rake not over a running bleed, Claw and the finishers played', () => {
    const { n } = casts('Druide', 'dps');
    expect(n.get('Tiger\'s Fury') ?? 0).toBeLessThan(3);
    expect(n.get('Rake') ?? 0).toBeGreaterThan(4);
    expect(n.get('Rake') ?? 0).toBeLessThanOrEqual(60_000 / rankOf('Druide', 'Rake').durationMs + 1);
    expect(n.get('Claw') ?? 0).toBeGreaterThan(3);
    expect(n.get('Rip') ?? 0).toBeGreaterThan(1);
    const falling = casts('Druide', 'dps', FALLS, 120_000).n;
    expect(falling.get('Ferocious Bite') ?? 0).toBeGreaterThan(0);
  });

  it('Tiger’s Fury waits for twice its cost in energy', () => {
    const u = person('Griffe', 'Druide', 'dps', 'M');
    const f = fightOf([person('Tank', 'Guerrier', 'tank', 'T'), u], [dummy(L, { id: 'foe0' })], 3, false);
    const r = line(u, 'Tiger\'s Fury');
    // (He played it at the pull, with a full bar.)
    u.auras.length = 0;
    u.pow = 2 * r.spell.cost - 1;
    expect(pickTarget(u, r, f)).toBeNull();
    u.pow = 2 * r.spell.cost;
    expect(pickTarget(u, r, f)).toBe(u);
  });

  it('a dot worth more than its blow is played as a dot, a small burn as the spell it follows', () => {
    expect(conditionOf(rankOf('Druide', 'Rake'))).toBe('refresh');
    expect(conditionOf(rankOf('Mage', 'Fireball'))).toBe('always');
    expect(conditionOf(rankOf('Mage', 'Frostbolt'))).toBe('always');
    expect(conditionOf(rankOf('Druide', 'Moonfire'))).toBe('refresh');
  });
});

describe('the warriors', () => {
  it('two warriors build one Sunder Armor to its 5 stacks and no more: the rage goes to Heroic Strike', () => {
    const { n } = casts('Guerrier', 'dps');
    expect(n.get('Sunder Armor') ?? 0).toBeLessThan(7);
    expect(n.get('Heroic Strike') ?? 0).toBeGreaterThan(n.get('Sunder Armor') ?? 0);
  });

  it('a debuff that is no dot is one on the target, whoever laid it; a dot is each caster’s own', () => {
    const a = person('Un', 'Guerrier', 'dps', 'A');
    const b = person('Deux', 'Guerrier', 'dps', 'B');
    const foe = dummy(L, { id: 'foe0' });
    const f: Fight = fightOf([a, b], [foe], 3, false);
    const sunder = line(b, 'Sunder Armor');
    expect(pickTarget(b, sunder, f)).toBe(foe);
    foe.auras.push({ id: sunder.spell.id, kind: 'armor', key: 'sunder', by: a.id, target: foe.id, until: f.now + 30_000, amount: -450, school: 'physical', stacks: 1, spell: sunder.spell, effect: 0 } as never);
    // (One stack of five: the other warrior builds it on.)
    expect(pickTarget(b, sunder, f)).toBe(foe);
    foe.auras[0].stacks = 5;
    expect(pickTarget(b, sunder, f)).toBeNull();
    foe.auras.length = 0;
    const w1 = person('Sombre', 'Démoniste', 'dps', 'W1');
    const w2 = person('Noir', 'Démoniste', 'dps', 'W2');
    const foe2 = dummy(L, { id: 'foe0' });
    const f2 = fightOf([w1, w2], [foe2], 3, false);
    const corr = line(w2, 'Corruption');
    foe2.auras.push({ id: corr.spell.id, kind: 'dot', key: 'c', by: w1.id, target: foe2.id, until: f2.now + 18_000, amount: 100, school: 'shadow', stacks: 1, spell: corr.spell, effect: 0 } as never);
    expect(pickTarget(w2, corr, f2)).toBe(foe2);
  });
});

/* ---------- phase 5a: Overpower and Revenge ---------- */

/** A warrior of the level with only these lines on the bar, in the stance (battle: Overpower, defensive: Revenge), full of rage. */
const warrior = (name: string, role: Role, stance: 'battle' | 'defensive', lines: string[]): Unit => {
  const who = { name, cls: 'Guerrier', role, level: L };
  const u = personUnit(CONTENT, { ...who, id: 'W', race: RACE_OF.Guerrier, rotation: rotationFor('Guerrier', role, L, lines), talentSet: null }, generateGear(CONTENT, who, parK(L)));
  applyForm(u, stance);
  u.pow = u.powMax;
  return u;
};

const castsOf = (f: Fight, u: Unit, name: string): number[] => f.log.filter((r) => r.kind === 'cast' && r.by === u.id && CONTENT.spells[r.spell]?.name === name).map((r) => r.t);

describe('Whirlwind is a strike, not an area spell', () => {
  it('is cast on a single foe (Classic’s fury warrior), while an area spell still waits for aoeAt foes', () => {
    const ww = rankOf('Guerrier', 'Whirlwind');
    expect(conditionOf(ww)).toBe('strike');
    expect(conditionOf(rankOf('Mage', 'Arcane Explosion'))).toBe('aoe');
    expect(conditionOf(rankOf('Mage', 'Blizzard'))).toBe('aoe');
    const u = person('Fury', 'Guerrier', 'dps', 'M');
    const foe = dummy(L, { id: 'foe0' });
    const f = fightOf([person('Tank', 'Guerrier', 'tank', 'T'), u], [foe], 3, false);
    const r = u.rotation.find((x) => x.line === 'Whirlwind');
    if (r) expect(pickTarget(u, r, f)).toBe(foe);
    const m = person('Mage', 'Mage', 'dps', 'G');
    const f2 = fightOf([person('Tank2', 'Guerrier', 'tank', 'T2'), m], [dummy(L, { id: 'foe0' })], 3, false);
    const ae = m.rotation.find((x) => x.line === 'Arcane Explosion');
    if (ae) expect(pickTarget(m, ae, f2)).toBeNull();
  });
});

describe('Overpower and Revenge (the reactive windows)', () => {
  it('are read from the data and played as « reactive », not as a filler', () => {
    expect(conditionOf(rankOf('Guerrier', 'Overpower'))).toBe('reactive');
    expect(conditionOf(rankOf('Guerrier', 'Revenge'))).toBe('reactive');
    expect(C.reactiveMs).toBe(5000);
  });

  it('Overpower: shut without the dodge, open for 5 s after it, on the foe that dodged, once the person has noticed', () => {
    const u = warrior('Sur', 'dps', 'battle', ['Overpower']);
    const foe0 = dummy(L, { id: 'foe0' });
    const foe1 = dummy(L, { id: 'foe1' });
    const f = fightOf([u], [foe0, foe1], 3, false);
    const r = line(u, 'Overpower');
    expect(canCast(u, r.spell, f)).toBe(false);
    expect(castBlock(u, r.spell, f)).toBe('reactive');
    expect(pickTarget(u, r, f)).toBeNull();
    // The second foe dodged it (not the focus): at once the cell lights, the person answers a reaction time later.
    u.reactive = { dodged: { on: foe1.id, from: f.now + 600, until: f.now + C.reactiveMs } };
    expect(castBlock(u, r.spell, f)).toBeNull();
    expect(pickTarget(u, r, f)).toBeNull();
    u.reactive.dodged!.from = f.now;
    expect(pickTarget(u, r, f)).toBe(foe1);
    // The window is over at 5 s.
    u.reactive.dodged!.until = f.now;
    expect(castBlock(u, r.spell, f)).toBe('reactive');
    expect(pickTarget(u, r, f)).toBeNull();
    // A foe that died is no target.
    u.reactive = { dodged: { on: foe1.id, from: f.now, until: f.now + 1000 } };
    foe1.alive = false;
    expect(pickTarget(u, r, f)).toBeNull();
  });

  it('Revenge: open after a dodge, a parry or a block of ours (not after the target’s dodge), on the usual foe', () => {
    const u = warrior('Garde', 'tank', 'defensive', ['Revenge']);
    const foe = dummy(L, { id: 'foe0' });
    const f = fightOf([u], [foe], 3, false);
    const r = line(u, 'Revenge');
    expect(castBlock(u, r.spell, f)).toBe('reactive');
    u.reactive = { dodged: { on: foe.id, from: f.now, until: f.now + 1000 } };
    expect(castBlock(u, r.spell, f)).toBe('reactive');
    u.reactive = { defended: { from: f.now + 600, until: f.now + C.reactiveMs } };
    expect(castBlock(u, r.spell, f)).toBeNull();
    expect(pickTarget(u, r, f)).toBeNull();
    u.reactive.defended!.from = f.now;
    expect(pickTarget(u, r, f)).toBe(foe);
  });

  it('a foe that dodges everything opens Overpower after the person’s reaction time; each cast shuts it, and the 5 s category holds the next', () => {
    const u = warrior('Sur', 'dps', 'battle', ['Overpower']);
    const foe = dummy(L, { id: 'foe0' });
    foe.stats.dodge = 100;
    const f = fightOf([u], [foe], 5, true);
    let opened = -1;
    for (let t = 20; t <= 20_000 && opened < 0; t += 20) {
      f.advance(t);
      if (u.reactive?.dodged) opened = u.reactive.dodged.until - C.reactiveMs;
    }
    expect(opened).toBeGreaterThanOrEqual(0);
    expect(u.reactive!.dodged!.from).toBe(opened + reactMs(u));
    f.advance(opened + 30_000);
    const t = castsOf(f, u, 'Overpower');
    expect(t.length).toBeGreaterThan(3);
    // The first answer comes after the reaction time, never before; two casts are at least the category's 5 s apart.
    expect(t[0]).toBeGreaterThanOrEqual(opened + reactMs(u));
    // (The first cast waits for its rage too, which the gear's weapon sets: the window is a few seconds, not a tick.)
    expect(t[0]).toBeLessThan(opened + reactMs(u) + 3000);
    for (let i = 1; i < t.length; i++) expect(t[i] - t[i - 1]).toBeGreaterThanOrEqual(rankOf('Guerrier', 'Overpower').categoryMs!);
    // (Cannot be dodged: Overpower landed on a foe that dodges every other blow.)
    expect(f.log.some((x) => x.kind === 'hit' && x.by === u.id && CONTENT.spells[x.spell]?.name === 'Overpower')).toBe(true);
    expect(f.log.some((x) => (x.kind === 'dodge' || x.kind === 'parry') && x.by === u.id && CONTENT.spells[x.spell]?.name === 'Overpower')).toBe(false);
  });

  it('a warrior who dodges everything is answered by Revenge, and only while the window is open', () => {
    const u = warrior('Garde', 'tank', 'defensive', ['Revenge']);
    u.stats.dodge = 100;
    const foe = dummy(L, { id: 'foe0', dmg: [60, 80] });
    const f = fightOf([u], [foe], 5, true);
    f.advance(40_000);
    const dodges = f.log.filter((x) => x.kind === 'dodge' && x.to === u.id).map((x) => x.t);
    const t = castsOf(f, u, 'Revenge');
    expect(dodges.length).toBeGreaterThan(8);
    expect(t.length).toBeGreaterThan(3);
    for (const at of t) expect(dodges.some((d) => at >= d && at < d + C.reactiveMs + 1), `Revenge at ${at}`).toBe(true);
    // Without any avoided blow it is never cast.
    const v = warrior('Autre3', 'tank', 'defensive', ['Revenge']); // (the name picks the gear drawn: the PvP gear in the peers, #243, gave 'Autre' a dodge)
    v.stats.dodge = 0; v.stats.parry = 0; v.stats.block = 0;
    const g = fightOf([v], [dummy(L, { id: 'foe0', dmg: [0, 0] })], 5, true);
    g.advance(20_000);
    expect(castsOf(g, v, 'Revenge')).toHaveLength(0);
  });

  it('a Berserker Stance warrior never plays Overpower (a form that does not allow it)', () => {
    const u = warrior('Furie', 'dps', 'battle', ['Overpower']);
    applyForm(u, 'berserker');
    u.reactive = { dodged: { on: 'foe0', from: 0, until: 5000 } };
    const f = fightOf([u], [dummy(L, { id: 'foe0' })], 3, false);
    expect(castBlock(u, line(u, 'Overpower').spell, f)).toBe('form');
  });
});

/* ---------- phase 5b: Innervate and Feign Death ---------- */

describe('Innervate', () => {
  const inn = () => rankOf('Druide', 'Innervate');

  it('is a gift of mana to an ally, not an Evocation: no utility, not a buff', () => {
    expect(conditionOf(inn())).toBe('manaGift');
    expect(conditionOf(rankOf('Mage', 'Evocation'))).toBe('evocation');
    expect(utilityOf(inn())).toBeNull();
    expect(utilityOf(rankOf('Mage', 'Evocation'))).toBe('evocation');
    expect(usesOf(CONTENT, 'Druide', 'Innervate').has('utility')).toBe(false);
    expect(usesOf(CONTENT, 'Druide', 'Innervate').has('rotation')).toBe(true);
  });

  it('goes to the healer who runs lowest under the threshold, the caster included, never to one who has it', () => {
    const dru = person('Sage', 'Druide', 'heal', 'D');
    dru.rotation = rotationFor('Druide', 'heal', L, ['Innervate']);
    const pri = person('Soin', 'Prêtre', 'heal', 'P');
    const mage = person('Boule', 'Mage', 'dps', 'M');
    const tank = person('Tank', 'Guerrier', 'tank', 'T');
    const f = fightOf([tank, dru, pri, mage], [dummy(L, { id: 'foe0' })], 3, false);
    const r = line(dru, 'Innervate');
    const set = (u: Unit, share: number): void => { u.mana = share * u.manaMax; };
    set(dru, 1); set(pri, 1); set(mage, 1);
    expect(pickTarget(dru, r, f)).toBeNull();
    // A mage far lower than the priest: the healer first.
    set(mage, 0.02); set(pri, 0.15);
    expect(pickTarget(dru, r, f)).toBe(pri);
    // Two healers low: the lower one, the caster if it is her.
    set(dru, 0.1);
    expect(pickTarget(dru, r, f)).toBe(dru);
    // Only a non-healer low: him.
    set(dru, 1); set(pri, 1);
    expect(pickTarget(dru, r, f)).toBe(mage);
    // One that has the aura already is left alone; the warrior has no mana and is never a target.
    mage.auras.push({ id: r.spell.id, kind: 'manaRegenPct', key: 'k', by: dru.id, target: mage.id, until: f.now + 20_000, amount: 400, school: 'nature', stacks: 1, spell: r.spell, effect: 1 } as never);
    expect(pickTarget(dru, r, f)).toBeNull();
  });

  it('a fight: the priest low on mana is given it, regenerates four times faster while it lasts, and the cooldown is the spell’s 6 min', () => {
    const dru = person('Sage', 'Druide', 'heal', 'D');
    const pri = person('Soin', 'Prêtre', 'heal', 'P');
    const tank = person('Tank', 'Guerrier', 'tank', 'T');
    pri.mana = 0.1 * pri.manaMax;
    const f = fightOf([tank, dru, pri], [dummy(L, { id: 'foe0', dmg: [100, 140] })], 4, true);
    f.advance(10_000);
    const c = f.log.filter((r) => r.kind === 'cast' && r.by === dru.id && r.spell === inn().id);
    expect(c.length).toBe(1);
    expect(c[0].to).toBe(pri.id);
    expect(dru.cds.get(inn().id)! - c[0].t).toBe(360_000);
    expect(pri.auras.some((a) => a.kind === 'manaRegenPct')).toBe(true);
    expect(pri.stats.regenMult).toBe(4);
    expect(pri.stats.castRegen).toBe(1);
    expect(dru.stats.regenMult).toBe(1);
  });

  it('a druid in a beast form does not cast it: the form refuses, and the fight plays without', () => {
    const dru = person('Griffe', 'Druide', 'dps', 'D');
    dru.rotation = rotationFor('Druide', 'dps', L, ['Innervate']);
    const mage = person('Boule', 'Mage', 'dps', 'M');
    mage.mana = 0.05 * mage.manaMax;
    expect(dru.form).toBe('cat');
    const f = fightOf([person('Tank', 'Guerrier', 'tank', 'T'), dru, mage], [dummy(L, { id: 'foe0' })], 3, true);
    expect(castBlock(dru, inn(), f)).toBe('form');
    f.advance(15_000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === dru.id && r.spell === inn().id)).toBe(false);
  });
});

describe('Feign Death', () => {
  const feign = () => rankOf('Chasseur', 'Feign Death');
  const hunter = (): Unit => {
    const u = person('Traque', 'Chasseur', 'dps', 'H');
    u.rotation = rotationFor('Chasseur', 'dps', L, ['Feign Death']);
    return u;
  };

  it('is played as shed threat, only with someone to take the monster (a pet counts, a tank does, nobody does not)', () => {
    expect(conditionOf(feign())).toBe('shed');
    const h = hunter();
    const foe = dummy(L, { id: 'foe0' });
    const alone = fightOf([h], [foe], 3, false);
    foe.target = h.id;
    expect(pickTarget(h, line(h, 'Feign Death'), alone)).toBeNull();
    const pet = person('Bete', 'Guerrier', 'tank', 'B');
    pet.kind = 'pet';
    const withPet = fightOf([h, pet], [foe], 3, false);
    foe.target = h.id;
    expect(pickTarget(h, line(h, 'Feign Death'), withPet)).toBe(foe);
    // Not while the tank holds the foe with a lead; yes when the hunter closes in on his threat.
    const tank = person('Tank', 'Guerrier', 'tank', 'T');
    const grouped = fightOf([tank, h], [foe], 3, false);
    foe.threat.clear();
    foe.target = tank.id;
    foe.threat.set(tank.id, 1000);
    foe.threat.set(h.id, 1000 * (C.shedAt - 0.1));
    expect(pickTarget(h, line(h, 'Feign Death'), grouped)).toBeNull();
    foe.threat.set(h.id, 1000 * (C.shedAt + 0.1));
    expect(pickTarget(h, line(h, 'Feign Death'), grouped)).toBe(foe);
  });

  it('drops the hunter’s threat on every foe and turns the one that was on him toward the tank (or the top threat)', () => {
    let dropped = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const h = hunter();
      const tank = person('Tank', 'Guerrier', 'tank', 'T');
      const a = dummy(L, { id: 'foe0' });
      const b = dummy(L, { id: 'foe1' });
      a.target = h.id; b.target = tank.id;
      a.threat.set(h.id, 900); a.threat.set(tank.id, 300);
      b.threat.set(h.id, 100); b.threat.set(tank.id, 800);
      const f = fightOf([tank, h], [a, b], seed, true);
      // (The tank's first blows, at the pull, are threat of its own: Feign Death leaves what it holds as it is.)
      const held = a.threat.get(tank.id);
      f.castNow(h, feign(), a);
      if (f.log.some((r) => r.kind === 'resist' && r.spell === feign().id)) continue;
      dropped++;
      expect(a.threat.has(h.id)).toBe(false);
      expect(b.threat.has(h.id)).toBe(false);
      expect(a.target).toBe(tank.id);
      expect(b.target).toBe(tank.id);
      expect(a.threat.get(tank.id)).toBe(held);
    }
    expect(dropped).toBeGreaterThan(0);
  });

  it('a resisted Feign Death changes nothing; the resist is the spell-miss chance (17 % at +3 levels, 4 % at an even level); other streams stay put', () => {
    const count = (foeLevel: number): number => {
      let resisted = 0;
      const N = 400;
      for (let seed = 1; seed <= N; seed++) {
        const h = hunter();
        const tank = person('Tank', 'Guerrier', 'tank', 'T');
        const a = dummy(foeLevel, { id: 'foe0' });
        const f = fightOf([tank, h], [a], seed, true);
        a.target = h.id;
        a.threat.set(h.id, 500);
        f.castNow(h, feign(), a);
        const out = f.log.some((r) => r.kind === 'resist' && r.spell === feign().id);
        if (out) {
          resisted++;
          expect(a.threat.get(h.id)).toBe(500);
          expect(a.target).toBe(h.id);
        }
      }
      return resisted / N;
    };
    expect(count(L + 3)).toBeGreaterThan(0.1);
    expect(count(L + 3)).toBeLessThan(0.25);
    expect(count(L)).toBeLessThan(0.1);
    // A hunter who never needs it: the bar with Feign Death replays the fight of the bar without it, draw for draw.
    const play = (withFeign: boolean) => {
      const h = hunter();
      h.rotation = rotationFor('Chasseur', 'dps', L, withFeign ? ['Arcane Shot', 'Feign Death'] : ['Arcane Shot']);
      const tank = person('Tank', 'Guerrier', 'tank', 'T');
      const foe = dummy(L, { id: 'foe0', dmg: [100, 140] });
      // (The tank holds it by a mile, from before the pull: the hunter has no reason to feign. The tank's own first Sunder is threat too.)
      foe.threat.set(tank.id, 1e9);
      const f = fightOf([tank, h], [foe], 9, true);
      f.advance(20_000);
      return JSON.stringify(f.log);
    };
    expect(play(true)).toBe(play(false));
  });
});

describe('the druid’s Entangling Roots (#246)', () => {
  it('is in the book (ranks from level 8), on the balance build’s bar, and the druid roots one of two foes', () => {
    expect(CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Entangling Roots')!.ranks.map((r) => r.level)).toEqual([8, 18, 28, 38, 48, 58]);
    const builds = CONTENT.classes.Druide.hero!.builds!.dps as ReadonlyArray<{ rotation?: readonly string[] }>;
    const balance = builds.find((b) => b.rotation?.includes('Wrath') && b.rotation.includes('Starfire'))!;
    expect(balance.rotation).toContain('Entangling Roots');
    let n = 0;
    for (let i = 0; i < 6; i++) {
      const dru = person(`Sage${i}`, 'Druide', 'dps', 'D');
      applyForm(dru, 'none'); // the balance druid casts out of the cat's form (as moonkin.test.ts's)
      dru.posture = undefined;
      dru.power = 'mana';
      dru.rotation = rotationFor('Druide', 'dps', L, [...balance.rotation!]);
      const foe = dummy(L, { armor: 3400, id: 'foe0', dmg: [180, 240] });
      const f = fightOf([person(`Tank${i}`, 'Guerrier', 'tank', 'T'), dru], [foe, dummy(L, { armor: 3400, id: 'foe1', dmg: [180, 240] })], i * 13 + 1, true);
      f.run(60_000);
      n += f.log.filter((r) => r.kind === 'cast' && r.by === dru.id && CONTENT.spells[r.spell]?.name === 'Entangling Roots').length;
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('the warlock’s Drain Life (alone or in a group)', () => {
  const lock = (): Unit => mate('Démoniste', 40, 'dps', 'Seul', null, ['Curse of Agony', 'Corruption', 'Drain Life', 'Shadow Bolt']);
  const firstOf = (f: Fight, u: Unit): string[] => f.log.filter((r) => r.kind === 'cast' && r.by === u.id).map((r) => CONTENT.spells[r.spell]?.name ?? '?');

  it('alone with his demon, at full life, he channels Drain Life before any Shadow Bolt', () => {
    const u = lock();
    const pet = mate('Guerrier', 40, 'tank', 'Demon', null, ['Heroic Strike'], { id: 'pet1' });
    pet.kind = 'pet';
    const f = fightOf([u, pet], [dummy(40, { id: 'foe0', hp: 1_000_000 })], 5, true);
    f.run(30_000);
    const names = firstOf(f, u);
    expect(names).toContain('Drain Life');
    const bolt = names.indexOf('Shadow Bolt');
    expect(bolt < 0 || names.indexOf('Drain Life') < bolt).toBe(true);
  });

  it('beside a warrior tank, at full life, he casts Shadow Bolt and no Drain Life', () => {
    const u = lock();
    const tank = mate('Guerrier', 40, 'tank', 'Tank', null, undefined, { id: 'tank1' });
    const f = fightOf([tank, u], [dummy(40, { id: 'foe0', hp: 1_000_000 })], 5, true);
    f.run(30_000);
    const names = firstOf(f, u);
    expect(names).toContain('Shadow Bolt');
    expect(names).not.toContain('Drain Life');
  });
});

describe('the Enhancement shaman’s bar', () => {
  it('has no Chain Lightning at 60, and Flame Shock is a refresh', () => {
    const names = rotationFor('Chaman', 'dps', 60).map((r) => r.line);
    expect(names).not.toContain('Chain Lightning');
    expect(conditionOf(rankOf('Chaman', 'Flame Shock'))).toBe('refresh');
  });

  it('has Lightning Bolt from level 1, ahead of the shocks: the pull, cast once at a fresh foe and never in the melee', () => {
    expect(rotationFor('Chaman', 'dps', 1).map((r) => r.line)).toEqual(['Lightning Bolt', 'Healing Wave']);
    for (const level of [1, 40]) {
      const u = mate('Chaman', level, 'dps', 'Eclair');
      const f = fightOf([u], [dummy(level, { id: 'foe0' })], 3, true);
      f.run(30_000);
      const names = f.log.filter((r) => r.kind === 'cast' && r.by === u.id).map((r) => CONTENT.spells[r.spell]?.name ?? '?');
      expect(names[0], `level ${level}`).toBe('Lightning Bolt');
      expect(names.filter((n) => n === 'Lightning Bolt').length, `level ${level}`).toBe(1);
    }
    // A foe a blow has already reached gets none; a healer's bolt stays a filler.
    const u = mate('Chaman', 40, 'dps', 'Eclair');
    const foe = dummy(40, { id: 'foe0' });
    foe.struck = true;
    const f = fightOf([u], [foe], 3, true);
    const bolt = u.rotation.find((r) => r.line === 'Lightning Bolt')!;
    expect(pickTarget(u, bolt, f)).toBeNull();
    const h = mate('Chaman', 40, 'heal', 'Soin');
    const g = fightOf([h], [foe], 3, true);
    expect(pickTarget(h, h.rotation.find((r) => r.line === 'Lightning Bolt')!, g)).toBe(foe);
  });
});

describe('the DPS shaman’s Earth Shock (an interrupt that is also his damage shock)', () => {
  const shaman = (role: Role = 'dps'): Unit => mate('Chaman', 40, role, 'Eclair', null, ['Flame Shock', 'Earth Shock', 'Stormstrike', 'Lightning Shield']);
  const castNames = (f: Fight, u: Unit): string[] => f.log.filter((r) => r.kind === 'cast' && r.by === u.id).map((r) => CONTENT.spells[r.spell]?.name ?? '?');
  const entry = (u: Unit, line: string) => u.rotation.find((r) => r.line === line)!;

  it('casts Flame Shock first, then Earth Shock, on a dummy that does not cast', () => {
    const u = shaman();
    const f = fightOf([u], [dummy(40, { id: 'foe0' })], 3, true);
    f.run(20_000);
    const names = castNames(f, u);
    expect(names).toContain('Earth Shock');
    expect(names.indexOf('Flame Shock')).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('Flame Shock')).toBeLessThan(names.indexOf('Earth Shock'));
  });

  it('a casting foe is still the interrupt’s target', () => {
    const u = shaman();
    const foe = dummy(40, { id: 'foe0' });
    const f = fightOf([u], [foe], 3, true);
    foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 5000, start: f.now - 2000, full: 7000 };
    expect(pickTarget(u, entry(u, 'Earth Shock'), f)).toBe(foe);
  });

  it('a healer shaman never casts it on a foe that is not casting', () => {
    const u = shaman('heal');
    const foe = dummy(40, { id: 'foe0' });
    const f = fightOf([u], [foe], 3, true);
    const r = u.rotation.find((x) => x.line === 'Earth Shock');
    if (r) expect(pickTarget(u, r, f)).toBeNull();
    f.run(20_000);
    expect(castNames(f, u)).not.toContain('Earth Shock');
  });
});
