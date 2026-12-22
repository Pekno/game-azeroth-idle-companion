import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { Rng } from '../../src/sim/rng.ts';
import { newFight, pickTarget, type Aura, type Unit } from '../../src/sim/combat/index.ts';
import { healRank, healView, healsOnTheWay } from '../../src/sim/combat/rotation.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, mate, rankOf } from './helpers/combat.ts';

/*
 * A healer reads the frames (rotation.ts healsOnTheWay, healView, healRank; CONFIG.combat.heal): it takes what is already on the way off what a
 * patient is missing, casts the lowest rank that covers the rest (the top one under bigHealBelow), by its Maitrise; a long buff is never refreshed in
 * a fight; a raid's members drink a Major Mana Potion (FightOptions.memberMana).
 */

const LEVEL = 60;
const H = CONFIG.combat.heal;

/** A priest healer, a second one and a warrior tank, the tank hurt to `share` of its life; the first healer of the given Maitrise. */
function scene(share: number, mastery = 50) {
  const tank = mate('Guerrier', LEVEL, 'tank', 'Tank', null, undefined, { id: 'tank' });
  const priest = mate('Prêtre', LEVEL, 'heal', 'Soigneur', null, undefined, { id: 'priest' });
  const second = mate('Prêtre', LEVEL, 'heal', 'Second', null, undefined, { id: 'second' });
  priest.mastery = mastery;
  second.mastery = 50;
  const f = fightOf([tank, priest, second], [dummy(LEVEL)]);
  // (The healers' first casts at the pull, a Renew and a Shield, are cleared: the scene starts with nothing on the way.)
  tank.auras = tank.auras.filter((a) => a.kind !== 'hot' && a.kind !== 'absorb');
  tank.hp = Math.round(tank.stats.hpMax * share);
  return { tank, priest, second, f };
}

const heal = (u: Unit) => u.rotation.find((r) => r.line === 'Greater Heal' && r.ranks)!;

describe('the heals on the way', () => {
  it('counts a direct heal being cast at the patient, and the ticks a heal over time has left', () => {
    const { tank, second, f } = scene(0.5);
    expect(healsOnTheWay(f, tank)).toBe(0);
    second.casting = { spell: heal(second).spell, target: tank.id, until: 1500, start: 0, full: 1500 };
    expect(healsOnTheWay(f, tank)).toBeGreaterThan(0);
    // (A healer's own cast is not counted for itself.)
    expect(healsOnTheWay(f, tank, second)).toBe(0);
    second.casting = null;
    const renew = rankOf('Prêtre', 'Renew');
    const hot: Aura = { id: renew.id, kind: 'hot', key: 'renew', by: 'second', target: tank.id, until: 15000, period: 3000, nextTick: 3000, amount: 100, school: 'holy', stacks: 1, spell: renew, effect: 0 };
    tank.auras.push(hot);
    expect(healsOnTheWay(f, tank)).toBe(500);
  });

  it('is counted by Maitrise: all of it at the top, a share at the bottom', () => {
    const lo = scene(0.5, 0);
    const hi = scene(0.5, 100);
    for (const s of [lo, hi]) s.second.casting = { spell: heal(s.second).spell, target: 'tank', until: 1500, start: 0, full: 1500 };
    const raw = lo.tank.hp;
    const way = healsOnTheWay(lo.f, lo.tank, lo.priest);
    const max = lo.tank.stats.hpMax;
    expect(healView(hi.priest, hi.tank, hi.f)).toBeCloseTo(Math.min(1, (raw + way * H.seenAt[1]) / max), 6);
    expect(healView(lo.priest, lo.tank, lo.f)).toBeCloseTo(Math.min(1, (raw + way * H.seenAt[0]) / max), 6);
    expect(healView(hi.priest, hi.tank, hi.f)).toBeGreaterThan(healView(lo.priest, lo.tank, lo.f));
  });

  it('keeps a healer from healing a patient whose projected life is over the threshold', () => {
    const { tank, priest, second, f } = scene(0.7, 100);
    expect(pickTarget(priest, heal(priest), f)).toBe(tank);
    second.casting = { spell: rankOf('Prêtre', 'Greater Heal'), target: tank.id, until: 2500, start: 0, full: 2500 };
    expect(pickTarget(priest, heal(priest), f)).toBeNull();
  });
});

describe('downranking', () => {
  it('keeps the known ranks of a direct heal, the top one as the spell', () => {
    const { priest } = scene(0.5);
    const r = heal(priest);
    expect(r.ranks!.length).toBeGreaterThan(1);
    expect(r.ranks![r.ranks!.length - 1]).toBe(r.spell);
  });

  it('casts a lower rank for a small wound and the top rank under bigHealBelow', () => {
    const small = scene(0.7, 100);
    const r = heal(small.priest);
    const low = healRank(small.priest, r, small.tank, small.f);
    expect(low).not.toBe(r.spell);
    expect(low.line).toBe(r.spell.line);
    const big = scene(CONFIG.combat.conditions.bigHealBelow - 0.05, 100);
    expect(healRank(big.priest, heal(big.priest), big.tank, big.f)).toBe(heal(big.priest).spell);
  });

  it('a lower Maitrise casts a rank at or above the better player’s', () => {
    const rankIndex = (m: number): number => {
      const s = scene(0.7, m);
      const r = heal(s.priest);
      return r.ranks!.indexOf(healRank(s.priest, r, s.tank, s.f));
    };
    expect(rankIndex(0)).toBeGreaterThanOrEqual(rankIndex(100));
  });
});

describe('the buffs', () => {
  it('are not cast again to refresh one running out, only on an ally with none', () => {
    const tank = mate('Guerrier', LEVEL, 'tank', 'Tank', null, undefined, { id: 'tank' });
    const priest = mate('Prêtre', LEVEL, 'heal', 'Soigneur', null, undefined, { id: 'priest' });
    const f = fightOf([tank, priest], [dummy(LEVEL)]);
    const r = priest.rotation.find((x) => x.cond === 'buff' && x.line === 'Power Word: Fortitude');
    if (!r) throw new Error('no Fortitude on the priest’s bar');
    // Prebuffed: both have it.
    expect(pickTarget(priest, r, f)).toBeNull();
    // About to end (5 s left): still not cast.
    for (const u of [tank, priest]) for (const a of u.auras) if (a.spell === r.spell) a.until = f.now + 5000;
    expect(pickTarget(priest, r, f)).toBeNull();
    // One has none (rose): cast on it.
    tank.auras = tank.auras.filter((a) => a.spell !== r.spell);
    expect(pickTarget(priest, r, f)).toBe(tank);
  });

  it('cover a 40-man raid before the pull', () => {
    const party = [mate('Prêtre', LEVEL, 'heal', 'Soigneur', null, undefined, { id: 'p0' })];
    for (let i = 1; i < 40; i++) party.push(mate('Guerrier', LEVEL, 'dps', `D${i}`, null, undefined, { id: `d${i}` }));
    const f = fightOf(party, [dummy(LEVEL)]);
    const r = party[0].rotation.find((x) => x.cond === 'buff' && x.line === 'Power Word: Fortitude')!;
    expect(pickTarget(party[0], r, f)).toBeNull();
    for (const u of party) expect(u.auras.some((a) => a.spell === r.spell)).toBe(true);
  });
});

describe('the raid members’ mana potion', () => {
  it('is drunk once under the share and not again before the cooldown', () => {
    const priest = mate('Prêtre', LEVEL, 'heal', 'Soigneur', null, undefined, { id: 'priest' });
    const tank = mate('Guerrier', LEVEL, 'tank', 'Tank', null, undefined, { id: 'tank' });
    const P = CONFIG.potion.raid;
    const tier = CONTENT.supplies.mana.find((t) => t.item === `item:${P.item}`)!;
    const f = newFight({
      content: CONTENT, rng: new Rng(3), party: [tank, priest], foes: [dummy(LEVEL, { dmg: [50, 60] })], log: true, logMax: 1_000_000,
      memberMana: { id: P.item, min: tier.heal!, max: tier.healMax!, below: P.below, cooldownMs: tier.cooldownMs! },
    });
    priest.mana = Math.floor(priest.manaMax * 0.05);
    f.run(10_000);
    const drinks = () => f.log.filter((r) => r.kind === 'energize' && r.by === 'priest' && r.spell === -P.item).length;
    expect(drinks()).toBe(1);
    priest.mana = 0;
    f.run(20_000);
    expect(drinks()).toBe(1);
  });
});

describe('the raid members’ healing potion', () => {
  const H2 = CONFIG.potion.healing;
  const tier = CONTENT.supplies.potion.find((t) => t.item === `item:${H2.item}`)!;
  const M = CONFIG.potion.raid;
  const mana = CONTENT.supplies.mana.find((t) => t.item === `item:${M.item}`)!;
  /** A tank hurt to 10 % of its life, prepared with the potion, against a foe that hits for `dmg`. */
  function drinks(dmg: [number, number]): number {
    const tank = mate('Guerrier', LEVEL, 'tank', 'Tank', null, undefined, { id: 'tank' });
    const f = newFight({
      content: CONTENT, rng: new Rng(3), party: [tank], foes: [dummy(LEVEL, { dmg })], log: true, logMax: 1_000_000,
      memberMana: { id: M.item, min: mana.heal!, max: mana.healMax!, below: M.below, cooldownMs: mana.cooldownMs!, heal: { id: H2.item, min: tier.heal!, max: tier.healMax!, below: H2.below, units: new Set(['tank']) } },
    });
    tank.hp = Math.round(tank.stats.hpMax * 0.1);
    f.run(10_000);
    return f.log.filter((r) => r.kind === 'heal' && r.by === 'tank' && r.spell === -H2.item).length;
  }

  it('is drunk under the share when the member is losing the race, as the hero would', () => {
    expect(drinks([200, 300])).toBeGreaterThan(0);
  });

  it('is kept under the share when the member takes nothing (not losing)', () => {
    expect(drinks([0, 0])).toBe(0);
  });
});
