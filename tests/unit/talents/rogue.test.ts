import { readFileSync } from 'node:fs';
import { buildLines, matchingVariant } from '../../../src/sim/talents.ts';
import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/validate.ts';
import type { SpellDef } from '../../../src/content/types.ts';
import { rotationOf } from '../../../src/sim/bar.ts';
import { applyForm, compact, conditionOf, energyTick, meleeTable, pickTarget, recompute, resolveRotation, spellHit, talentSetOf, type Unit } from '../../../src/sim/combat/index.ts';
import { armorReduction, weaponDamageAt } from '../../../src/sim/combat/damage.ts';
import { critChance } from '../../../src/sim/combat/table.ts';
import { damageMult, modsOf } from '../../../src/sim/combat/mods.ts';
import { canCast, highestKnown } from '../../../src/sim/combat/spells.ts';
import { SCRIPTS } from '../../../src/sim/combat/talent-scripts/index.ts';
import { TEXT } from '../../../src/ui/talent-text/rogue.ts';
import { CONTENT } from '../helpers/content.ts';
import { dummy, fightOf, giveCombo, hero, mate, rankOf } from '../helpers/combat.ts';
import { talentsByName, picksOfBuild } from '../helpers/talents.ts';

/*
 * The rogue's talents (issue #1, the Voleur lane): every talent compiles at every rank, each hand-table effect and script does what the dump
 * and CMaNGOS say, the talent spells (Cold Blood, Preparation, Riposte, Premeditation, Blade Flurry, Adrenaline Rush) play, the builds are
 * legal and a build out-damages the same rogue with nothing. Run on the regenerated real world.
 */

const CLS = 'Voleur';
const TALENTS = Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === CLS);
const named = (n: string) => {
  const t = TALENTS.find((x) => x.name === n);
  if (!t) throw new Error(`no talent ${n}`);
  return t;
};

/** A level-60 rogue with these talents (the rotation of its set: the lines of the talents it holds), no gear. */
function rogue(held: Record<string, number>, level = 60, id = 'hero'): Unit {
  const ranks = talentsByName(CLS, held);
  const u = hero(CLS, level, 'dps', undefined, id, { talentSet: talentSetOf(CONTENT, CLS, ranks) });
  u.rotation = compact(resolveRotation(CONTENT, CLS, rotationOf(CONTENT, CLS, 'dps', ranks), null, level, ranks));
  return u;
}

const foe = (level = 60, o: { armor?: number; dmg?: [number, number]; id?: string } = {}) => dummy(level, o);
const fight = (u: Unit, foes: Unit[], seed = 1) => fightOf([u], foes, seed, true);
const line = (name: string): SpellDef => rankOf(CLS, name);

describe('the rogue’s talent set', () => {
  it('compiles every talent alone at every rank', () => {
    for (const t of TALENTS) for (let r = 1; r <= t.ranks.length; r++) expect(() => talentSetOf(CONTENT, CLS, { [t.id]: r }), `${t.name} rank ${r}`).not.toThrow();
  });

  it('leaves nothing pending in the hand table', () => {
    const hand = JSON.parse(readFileSync(new URL('../../../tools/import-cmangos/talents/Voleur.json', import.meta.url), 'utf8')) as Record<string, { pending?: string; none?: string }>;
    for (const [k, e] of Object.entries(hand)) if (!k.startsWith('//')) expect(e.pending, k).toBeUndefined();
    for (const t of TALENTS) expect(t.none?.includes('other') ?? false, t.name).toBe(false);
  });

  it('has a French sentence for every script it uses, and nothing more', () => {
    const ids = new Set<string>();
    for (const t of TALENTS) for (const f of t.fx) if (f.k === 'script') ids.add(f.id);
    expect([...ids].sort()).toEqual(Object.keys(TEXT).sort());
    for (const id of ids) {
      expect(SCRIPTS[id], id).toBeDefined();
      expect(TEXT[id](3, 211), id).toMatch(/\S/);
    }
  });

  it('plays the dump’s own values: the modifiers on the right lines', () => {
    expect(named('Improved Slice and Dice').fx).toMatchObject([{ k: 'mod', op: 'duration', pct: true, v: [15, 30, 45] }]);
    expect(named('Remorseless Attacks').fx).toMatchObject([{ k: 'proc', on: 'kill', chance: [100, 100], spell: [14143, 14149] }]);
    expect(named('Seal Fate').fx).toMatchObject([{ k: 'proc', on: 'meleeCrit', chance: [20, 40, 60, 80, 100], spell: [14189, 14189, 14189, 14189, 14189] }]);
    expect(named('Mace Specialization').fx).toMatchObject([{ k: 'proc', on: 'meleeHit', chance: [1, 2, 3, 4, 6] }, { k: 'stat', aura: 'skill', misc: 54, v: [1, 2, 3, 4, 5], weapon: ['mace'] }]);
    expect(named('Weapon Expertise').fx).toMatchObject([
      { k: 'stat', aura: 'skill', v: [3, 5], weapon: ['sword'] },
      { k: 'stat', aura: 'skill', v: [3, 5], weapon: ['dagger'] },
      { k: 'stat', aura: 'skill', v: [3, 5], weapon: ['fist'] },
    ]);
  });
});

describe('the talents the scripts play', () => {
  it('Dual Wield Specialization: the off hand hits 10 % harder a rank', () => {
    const base = rogue({});
    const dw = rogue({ Precision: 5, 'Dual Wield Specialization': 5 });
    for (const u of [base, dw]) {
      u.base.offHand = { min: 20, max: 20, speedMs: 1500 };
      recompute(u);
    }
    const a = weaponDamageAt(base, base.stats.offHand!, 20, { offHand: true });
    const b = weaponDamageAt(dw, dw.stats.offHand!, 20, { offHand: true });
    expect(b / a).toBeCloseTo(1.5, 5);
    // The main hand is left alone.
    expect(weaponDamageAt(dw, dw.stats.mainHand!, 20)).toBeCloseTo(weaponDamageAt(base, base.stats.mainHand!, 20), 8);
  });

  it('Deadliness: attack power +2 % a rank', () => {
    const base = rogue({});
    for (let r = 1; r <= 5; r++) expect(rogue({ Deadliness: r }).stats.ap / base.stats.ap).toBeCloseTo(1 + (2 * r) / 100, 5);
  });

  it('Sleight of Hand: melee and ranged crits against the rogue fall by a point a rank; Heightened Senses: ranged blows and spells miss more', () => {
    const att = foe(60);
    att.stats.crit = 10;
    const base = rogue({});
    const sh = rogue({ 'Sleight of Hand': 2 });
    expect(sh.stats.critAvoid).toBe(2);
    expect(sh.stats.rangedCritAvoid).toBe(2);
    const crit = (d: Unit, ranged: boolean) => meleeTable(att, d, { white: true, ranged }).p.crit;
    expect(crit(base, false) - crit(sh, false)).toBeCloseTo(0.02, 5);
    expect(crit(base, true) - crit(sh, true)).toBeCloseTo(0.02, 5);
    const hs = rogue({ 'Heightened Senses': 2 });
    expect(hs.stats.rangedAvoid).toBe(4);
    expect(hs.stats.spellAvoid).toBe(4);
    expect(meleeTable(att, hs, { white: false, ranged: true }).p.miss - meleeTable(att, base, { white: false, ranged: true }).p.miss).toBeCloseTo(0.04, 5);
    expect(meleeTable(att, hs, { white: false }).p.miss).toBeCloseTo(meleeTable(att, base, { white: false }).p.miss, 8);
    expect(spellHit(att, base) - spellHit(att, hs)).toBeCloseTo(0.04, 5);
  });

  it('Murder: 1 and 2 % more damage to beasts, dragonkin, giants, humanoids and critters, no one else', () => {
    const u = rogue({ Murder: 2 });
    const f = foe(60);
    const type = (n: number) => { f.creature = { ...f.creature!, ctype: n }; return damageMult(u, f, undefined); };
    for (const t of [1, 2, 5, 7, 8]) expect(type(t), `type ${t}`).toBeCloseTo(1.02, 8);
    for (const t of [3, 4, 6, 9]) expect(type(t), `type ${t}`).toBe(1);
    expect(damageMult(rogue({ Murder: 1 }), (f.creature = { ...f.creature!, ctype: 7 }, f), undefined)).toBeCloseTo(1.01, 8);
  });

  it('Serrated Blades: the physical blows ignore 100, 200 and 300 armor points at level 60', () => {
    const f = foe(60, { armor: 3000 });
    for (const [r, pen] of [[1, 100.2], [2, 200.4], [3, 300]] as const) {
      const u = rogue({ 'Serrated Blades': r });
      const want = (1 - armorReduction(3000 - pen, 60)) / (1 - armorReduction(3000, 60));
      expect(damageMult(u, f, undefined), `rank ${r}`).toBeCloseTo(want, 6);
      expect(want).toBeGreaterThan(1);
    }
    // A magic blow is left alone.
    expect(damageMult(rogue({ 'Serrated Blades': 3 }), f, CONTENT.spells[8680])).toBe(1);
  });

  it('Setup: a dodge of the rogue’s target gives it a combo point, 15 % a rank, and only that target', () => {
    let got = 0;
    let other = 0;
    const N = 400;
    for (let seed = 1; seed <= N; seed++) {
      const r = rogue({ Setup: 3 });
      const a = foe(60, { id: 'a' });
      const b = foe(60, { id: 'b' });
      const f = fightOf([r], [a, b], seed, false);
      r.target = a.id;
      f.fire(r, a, 'dodge');
      if (r.combo === 1 && r.comboOn === a.id) got++;
      r.combo = 0;
      f.fire(r, b, 'dodge');
      if (r.combo > 0) other++;
    }
    expect(got / N).toBeGreaterThan(0.35);
    expect(got / N).toBeLessThan(0.55);
    expect(other).toBe(0);
  });

  it('Relentless Strikes: a finisher restores 25 energy, 20 % for each combo point spent', () => {
    const run = (points: number, n: number, talent: boolean) => {
      let hits = 0;
      for (let seed = 1; seed <= n; seed++) {
        const u = rogue(talent ? { 'Relentless Strikes': 1 } : {});
        const f = fight(u, [foe(60)], seed);
        giveCombo(u, f.foes[0], points);
        u.pow = 60;
        u.gcdUntil = 0;
        f.castNow(u, line('Eviscerate'), f.foes[0]);
        if (u.pow > 30) hits++;
      }
      return hits / n;
    };
    expect(run(5, 30, true)).toBe(1);
    expect(run(5, 30, false)).toBe(0);
    const p = run(1, 500, true);
    expect(p).toBeGreaterThan(0.14);
    expect(p).toBeLessThan(0.27);
  });

  it('Ruthlessness: a finisher that lands adds a combo point afterwards, 20 % a rank', () => {
    let one = 0;
    let none = 0;
    const N = 600;
    for (let seed = 1; seed <= N; seed++) {
      const u = rogue({ Ruthlessness: 3 });
      const f = fight(u, [foe(60)], seed);
      giveCombo(u, f.foes[0], 5);
      u.pow = 100;
      f.castNow(u, line('Eviscerate'), f.foes[0]);
      if (u.combo === 5) continue; // it missed: the points are kept
      if (u.combo === 1) one++;
      else if (u.combo === 0) none++;
    }
    const p = one / (one + none);
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(0.7);
    // Without the talent no point is ever added.
    const u = rogue({});
    const f = fight(u, [foe(60)], 3);
    giveCombo(u, f.foes[0], 5);
    f.castNow(u, line('Eviscerate'), f.foes[0]);
    expect(u.combo).not.toBe(1);
  });

  it('Blade Flurry: each melee hit is copied onto another foe while the aura lasts', () => {
    const run = (talent: boolean) => {
      const u = rogue(talent ? { 'Blade Flurry': 1 } : {});
      const a = foe(60, { id: 'a' });
      const b = foe(60, { id: 'b' });
      const f = fight(u, [a, b], 5);
      f.castNow(u, line('Blade Flurry'), u);
      expect(u.auras.some((x) => x.id === 13877)).toBe(true);
      f.advance(8000);
      return { a: a.meter.taken, b: b.meter.taken };
    };
    const w = run(true);
    const wo = run(false);
    expect(w.a).toBeGreaterThan(0);
    expect(w.b).toBeGreaterThan(0.3 * w.a);
    expect(wo.b).toBe(0);
  });
});

describe('the procs of the dump', () => {
  it('Remorseless Attacks: a kill makes the next Sinister Strike crit 20 and 40 points more, once', () => {
    for (const [r, pts] of [[1, 20], [2, 40]] as const) {
      const u = rogue({ 'Remorseless Attacks': r });
      const f = fight(u, [foe(60)], 5);
      const ss = line('Sinister Strike');
      const before = critChance(u, ss);
      f.fire(u, f.foes[0], 'kill');
      expect(u.auras.some((a) => a.kind === 'spellMod'), `rank ${r}`).toBe(true);
      expect(critChance(u, ss) - before).toBe(pts);
      expect(critChance(u, line('Eviscerate'))).toBe(critChance(rogue({}), line('Eviscerate')));
      giveCombo(u, f.foes[0], 0);
      u.pow = 100;
      f.castNow(u, ss, f.foes[0]);
      expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    }
  });

  it('Seal Fate: a crit of a combo builder adds a point, 20 % a rank (always at 5)', () => {
    const u = rogue({ 'Seal Fate': 5 });
    const f = fight(u, [foe(60)], 5);
    giveCombo(u, f.foes[0], 2);
    f.fire(u, f.foes[0], 'meleeHit', line('Sinister Strike'), true);
    expect(u.combo).toBe(3);
    f.fire(u, f.foes[0], 'meleeHit', line('Sinister Strike'), false);
    expect(u.combo).toBe(3);
  });

  it('Initiative: a stealth opener adds a point, 25 % a rank', () => {
    let more = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const u = rogue({ Initiative: 1 });
      u.rotation = [];
      applyForm(u, 'stealth');
      const f = fight(u, [foe(60)], seed);
      f.castNow(u, line('Garrote'), f.foes[0]);
      if (u.combo === 2) more++;
    }
    expect(more / 200).toBeGreaterThan(0.15);
    expect(more / 200).toBeLessThan(0.36);
  });
});

describe('the engine reads the rogue’s modifiers', () => {
  it('Improved Poisons: +2 points a rank on the poison’s chance; Vile Poisons: +4 % a rank on its damage', () => {
    const poison = (held: Record<string, number>) => {
      const u = rogue(held);
      const l = CONTENT.classSpells[CLS].lines.find((x) => x.line === 'Instant Poison')!;
      const sp = CONTENT.spells[l.ranks[l.ranks.length - 1].id];
      const eff = sp.effects.find((e) => e.kind === 'weaponEnchant') as { proc: { spell: number; chance: number } };
      u.poisons = { main: { spell: sp.id, proc: CONTENT.spells[eff.proc.spell], chance: eff.proc.chance } };
      const f = fight(u, [foe(60, { armor: 0 })], 11);
      f.advance(240_000);
      const m = u.meter.bySpell.get(eff.proc.spell);
      return { n: m?.n ?? 0, per: m ? m.amount / m.n : 0 };
    };
    const base = poison({});
    const ip = poison({ 'Improved Poisons': 5 });
    const vp = poison({ 'Vile Poisons': 5 });
    expect(base.n).toBeGreaterThan(20);
    expect(ip.n / base.n).toBeGreaterThan(1.25);
    expect(ip.n / base.n).toBeLessThan(1.8);
    expect(vp.per / base.per).toBeGreaterThan(1.12);
    expect(vp.per / base.per).toBeLessThan(1.28);
  });

  it('Adrenaline Rush: the energy comes back twice as fast while it lasts, and the rotation casts it on low energy', () => {
    const u = rogue({ 'Adrenaline Rush': 1 });
    const f = fight(u, [foe(60)], 2);
    const ar = line('Adrenaline Rush');
    expect(conditionOf(ar)).toBe('energize');
    u.pow = 0;
    energyTick(u);
    const plain = u.pow;
    u.pow = 0;
    f.castNow(u, ar, u);
    recompute(u);
    expect(u.stats.energyMult).toBe(2);
    energyTick(u);
    expect(u.pow).toBeCloseTo(plain * 2, 5);
  });
});

describe('the talent spells', () => {
  const lines = ['Cold Blood', 'Preparation', 'Riposte', 'Premeditation', 'Blade Flurry', 'Adrenaline Rush', 'Ghostly Strike', 'Hemorrhage'];
  const held: Record<string, Record<string, number>> = {
    'Cold Blood': { 'Cold Blood': 1 }, Preparation: { Preparation: 1 }, Riposte: { Deflection: 5, Riposte: 1 }, Premeditation: { Premeditation: 1 },
    'Blade Flurry': { 'Blade Flurry': 1 }, 'Adrenaline Rush': { 'Adrenaline Rush': 1 }, 'Ghostly Strike': { 'Ghostly Strike': 1 }, Hemorrhage: { Hemorrhage: 1 },
  };

  it('are known to the rogue who holds the talent and to nobody else', () => {
    for (const l of lines) {
      expect(highestKnown(CONTENT, CLS, l, null, 60, talentsByName(CLS, held[l])), l).not.toBeNull();
      expect(highestKnown(CONTENT, CLS, l, null, 60, {}), l).toBeNull();
    }
  });

  it('Cold Blood: the next Eviscerate crits for sure, and the charge is spent', () => {
    const u = rogue({ 'Cold Blood': 1 });
    const f = fight(u, [foe(60)], 4);
    const ev = line('Eviscerate');
    const before = critChance(u, ev);
    f.castNow(u, line('Cold Blood'), u);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(true);
    expect(critChance(u, ev)).toBe(before + 100);
    expect(critChance(u, line('Slice and Dice'))).toBe(critChance(u, line('Slice and Dice')));
    giveCombo(u, f.foes[0], 5);
    u.pow = 100;
    f.castNow(u, ev, f.foes[0]);
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    expect(critChance(u, ev)).toBe(before);
    expect(conditionOf(line('Cold Blood'))).toBe('charged');
  });

  it('Cold Blood waits for a finisher in the rotation', () => {
    const u = rogue({ 'Cold Blood': 1 });
    const f = fight(u, [foe(60)], 4);
    const cb = u.rotation.find((r) => r.line === 'Cold Blood')!;
    expect(cb).toBeDefined();
    // With no points the Eviscerate does not hold, so the buff is kept; with five it is cast first.
    expect(pickTarget(u, cb, f)).toBeNull();
    giveCombo(u, f.foes[0], 5);
    u.pow = 100;
    expect(pickTarget(u, cb, f)).toBe(u);
  });

  it('Preparation: Evasion and the other long cooldowns of the rogue are over', () => {
    const u = rogue({ Preparation: 1 });
    const f = fight(u, [foe(60)], 4);
    const ev = line('Evasion');
    f.castNow(u, ev, u);
    expect(u.catCds.get(ev.category!)).toBeGreaterThan(f.now);
    const cb = line('Blade Flurry');
    f.castNow(u, cb, u);
    expect(u.cds.has(cb.id)).toBe(true);
    const prep = u.rotation.find((r) => r.line === 'Preparation')!;
    expect(prep.cond).toBe('reset');
    f.castNow(u, line('Preparation'), u);
    expect(u.catCds.has(ev.category!)).toBe(false);
    expect(u.cds.has(cb.id)).toBe(false);
  });

  it('Riposte: usable after a parry only, hits for 150 % and disarms the foe for 6 s', () => {
    const u = rogue({ Deflection: 5, Riposte: 1 });
    const f = fightOf([u], [dummy(60, { dmg: [100, 100], id: 'f1' })], 7, true);
    const rip = line('Riposte');
    expect(rip.reactive).toBe('defended');
    expect(canCast(u, rip, f)).toBe(false);
    u.reactive = { defended: { from: 0, until: 1e9 } };
    u.pow = 100;
    expect(canCast(u, rip, f)).toBe(true);
    // A dodge opens nothing for a rogue; a parry does.
    u.reactive = undefined;
    const g = fightOf([u], [dummy(60, { dmg: [100, 100], id: 'f2' })], 7, true);
    u.base.dodge = 100;
    recompute(u);
    g.advance(8000);
    expect((u.reactive as Unit['reactive'])?.defended).toBeUndefined();
    const v = rogue({ Deflection: 5, Riposte: 1 });
    const h = fightOf([v], [dummy(60, { dmg: [100, 100], id: 'f3' })], 7, true);
    v.base.parry = 100;
    recompute(v);
    h.advance(8000);
    expect(v.reactive?.defended).toBeDefined();
    // The cast: the foe is disarmed for the aura's six seconds and its blows stop.
    const w = rogue({ Deflection: 5, Riposte: 1 });
    const foe1 = dummy(60, { dmg: [100, 100], id: 'f4' });
    const k = fightOf([w], [foe1], 9, true);
    k.advance(200);
    w.reactive = { defended: { from: 0, until: 1e9 } };
    w.pow = 100;
    const taken0 = w.meter.taken;
    k.castNow(w, rip, foe1);
    expect(foe1.auras.some((a) => a.kind === 'disarm')).toBe(true);
    k.advance(5000);
    expect(w.meter.taken).toBe(taken0);
    k.advance(11000);
    expect(w.meter.taken).toBeGreaterThan(taken0);
    expect(w.meter.bySpell.get(rip.id)?.n).toBe(1);
  });

  it('Premeditation: two combo points from stealth, and the rogue stays hidden', () => {
    const u = rogue({ Premeditation: 1 });
    u.rotation = [];
    applyForm(u, 'stealth');
    const f = fight(u, [foe(60)], 2);
    const pm = line('Premeditation');
    expect(pm.keepsStealth).toBe(true);
    f.castNow(u, pm, f.foes[0]);
    expect(u.combo).toBe(2);
    expect(u.form).toBe('stealth');
    f.castNow(u, line('Garrote'), f.foes[0]);
    expect(u.form).not.toBe('stealth');
  });

  it('keep the rotation’s ten slots for the rogue’s own lines and the talents it holds', () => {
    const plain = rotationOf(CONTENT, CLS, 'dps', {});
    expect(plain).toHaveLength(10);
    expect(plain).toContain('Sinister Strike');
    // Without a talent line: the ten lines of before the trees, in their order.
    expect(plain).toEqual(['Garrote', 'Cheap Shot', 'Slice and Dice', 'Evasion', 'Eviscerate', 'Rupture', 'Kick', 'Kidney Shot', 'Sinister Strike', 'Feint']);
    // With the Combat build's lines: that build's rotation (sim/talents.ts buildLines), which keeps the builder and the finisher.
    const held = talentsByName(CLS, { 'Blade Flurry': 1, 'Adrenaline Rush': 1, Deflection: 5, Riposte: 1 });
    expect(matchingVariant(CONTENT, CLS, 'dps', held)).toBe(0);
    const combat = buildLines(CONTENT, CLS, 'dps', held, 0);
    expect(combat).toHaveLength(10);
    for (const l of ['Blade Flurry', 'Adrenaline Rush', 'Riposte', 'Eviscerate', 'Sinister Strike']) expect(combat, l).toContain(l);
  });
});

describe('the builds', () => {
  const builds = CONTENT.classes[CLS].hero!.builds!.dps!;
  const ranksOf = (picks: string[]) => {
    const out: Record<string, number> = {};
    for (const p of picks) {
      const [n, r] = p.split(':');
      out[n] = (out[n] ?? 0) + Number(r);
    }
    return talentsByName(CLS, out);
  };

  it('are legal, 51 points each, and the content validates', () => {
    expect(builds.length).toBeGreaterThanOrEqual(1);
    for (const b of builds) expect(Object.values(ranksOf(picksOfBuild(b))).reduce((a, n) => a + n, 0)).toBe(51);
    expect(validateContent({ ...(CONTENT as unknown as Record<string, unknown>) })).toEqual([]);
  });

  it('are played by a level-60 partner of each variant without error', () => {
    builds.forEach((b, i) => {
      const ranks = ranksOf(picksOfBuild(b));
      const set = talentSetOf(CONTENT, CLS, ranks);
      const u = mate(CLS, 60, 'dps', `Variant${i}`, null, undefined, { talentSet: set });
      u.rotation = compact(resolveRotation(CONTENT, CLS, rotationOf(CONTENT, CLS, 'dps', ranks), null, 60, ranks));
      const f = fightOf([u], [creatureUnitFor(60)], 3, false);
      f.advance(60_000);
      expect(u.meter.dealt, `variant ${i}`).toBeGreaterThan(0);
    });
  });

  it('out-damage the same rogue with no talents, over the same seeded fights', () => {
    const ranks = ranksOf(picksOfBuild(builds[0]));
    const set = talentSetOf(CONTENT, CLS, ranks);
    let withB = 0;
    let without = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const a = mate(CLS, 60, 'dps', 'Sanity', null, undefined, { talentSet: set });
      a.rotation = compact(resolveRotation(CONTENT, CLS, buildLines(CONTENT, CLS, 'dps', ranks, 0), null, 60, ranks));
      const b = mate(CLS, 60, 'dps', 'Sanity');
      const fa = fightOf([a], [foe(60, { armor: 3500 })], seed, false);
      const fb = fightOf([b], [foe(60, { armor: 3500 })], seed, false);
      fa.advance(90_000);
      fb.advance(90_000);
      withB += a.meter.dealt;
      without += b.meter.dealt;
    }
    expect(withB).toBeGreaterThan(without);
  });

  it('are what the game gives a partner: the build of their name', () => {
    const u = mate(CLS, 60, 'dps', 'Anyone', null, undefined, { talents: true });
    expect(u.scripts !== undefined || u.passives !== undefined || u.procs !== undefined || u.mods !== undefined).toBe(true);
  });
});

/** A level-`level` plain creature as a unit. */
function creatureUnitFor(level: number): Unit {
  return dummy(level, { hp: 1e7, armor: 3500, dmg: [20, 30] });
}

describe('Improved Kick', () => {
  /** One Kick on a foe in the middle of a cast: whether it cut it, and whether the foe is silenced (spell 18425) after. */
  function kick(held: Record<string, number>, seed: number, casting = true): { cut: boolean; silenced: boolean } {
    const u = rogue(held);
    const caster = foe();
    if (casting) caster.casting = { spell: line('Eviscerate'), target: u.id, until: 1e9, start: 0, full: 1e9 };
    const f = fight(u, [caster], seed);
    u.pow = 100;
    f.castNow(u, line('Kick'), caster);
    return { cut: f.log.some((r) => r.kind === 'interrupt'), silenced: caster.auras.some((a) => a.id === 18425) };
  }

  it('silences the caster it interrupted: sure at rank 2, never when the Kick cut nothing, missed or was dodged', () => {
    let cuts = 0;
    let misses = 0;
    let silenced = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const got = kick({ 'Improved Kick': 2 }, seed);
      if (got.silenced) expect(got.cut, `seed ${seed}`).toBe(true);
      silenced += got.silenced ? 1 : 0;
      if (got.cut) cuts++;
      else misses++;
      expect(kick({ Lethality: 1 }, seed).silenced, `seed ${seed}, no talent`).toBe(false);
      expect(kick({ 'Improved Kick': 2 }, seed, false).silenced, `seed ${seed}, nothing cast`).toBe(false);
    }
    expect(cuts).toBeGreaterThan(30);
    expect(misses).toBeGreaterThan(0);
    expect(silenced).toBeGreaterThan(cuts * 0.8);
  });
});

describe('the gaps the trees left (issue #131)', () => {
  it('Setup, its other half: a spell the rogue fully resists gives the point too (the dump’s proc flags: resist and dodge)', () => {
    let got = 0;
    let other = 0;
    const N = 400;
    for (let seed = 1; seed <= N; seed++) {
      const r = rogue({ Setup: 3 });
      const a = foe(60, { id: 'a' });
      const b = foe(60, { id: 'b' });
      const f = fightOf([r], [a, b], seed, false);
      r.target = a.id;
      f.fire(r, a, 'resist');
      if (r.combo === 1 && r.comboOn === a.id) got++;
      r.combo = 0;
      f.fire(r, b, 'resist');
      if (r.combo > 0) other++;
    }
    expect(got / N).toBeGreaterThan(0.35);
    expect(got / N).toBeLessThan(0.55);
    expect(other).toBe(0);
  });

  it('Hemorrhage: its extra damage counts 30 blows, and a blow it added to spends one', () => {
    // (A seed where the blow lands: it can miss or be dodged.)
    let r!: Unit;
    let target!: Unit;
    let f!: ReturnType<typeof fight>;
    let a;
    for (let seed = 1; !a && seed < 40; seed++) {
      r = rogue({});
      target = foe(60, { armor: 0 });
      f = fight(r, [target], seed);
      r.pow = 100;
      f.castNow(r, line('Hemorrhage'), target);
      a = target.auras.find((x) => x.kind === 'damageTakenFlat' && x.spell.name === 'Hemorrhage');
    }
    expect(a?.charges).toBe(30);
    expect(target.stats.damageTakenFlat.physical).toBeGreaterThan(0);
    type Striker = { strike(by: Unit, to: Unit, n: number, s: string, id: number, k: string, w: boolean, c: boolean): number };
    const strike = (amount: number): void => void (f as unknown as Striker).strike(r, target, amount, 'physical', 0, 'hit', true, false);
    const hp = target.hp;
    strike(100);
    const took = hp - target.hp;
    expect(took).toBeCloseTo(100 + (target.stats.damageTakenFlat.physical ?? 0), 6);
    expect(a?.charges).toBe(29);
    // A magic blow adds nothing and spends nothing.
    (f as unknown as Striker).strike(r, target, 100, 'fire', 0, 'hit', true, false);
    expect(a?.charges).toBe(29);
    // The thirtieth blow ends it.
    for (let i = 0; i < 29; i++) strike(10);
    expect(target.auras.some((x) => x.spell.name === 'Hemorrhage')).toBe(false);
    expect(target.stats.damageTakenFlat.physical ?? 0).toBe(0);
  });
});

describe('the reach of the poisons’ talents (issue #128)', () => {
  it('Improved Poisons and Vile Poisons name the flags of the poisons’ own spells (the dump’s enchant spell and proc spell, 8192 for Instant Poison): the world’s line is the conjuring, its proc spell is the one read', () => {
    const line = CONTENT.classSpells[CLS].lines.find((x) => x.line === 'Instant Poison')!;
    const enchant = CONTENT.spells[line.ranks[line.ranks.length - 1].id];
    const proc = CONTENT.spells[(enchant.effects.find((e) => e.kind === 'weaponEnchant') as { proc: { spell: number } }).proc.spell];
    const u = rogue({ 'Improved Poisons': 5, 'Vile Poisons': 5 });
    // (The line is the spell that conjures the poison, with no flags; the enchant spell the dump's mask names has no line, and the proc spell carries the same flags.)
    expect(enchant.familyFlags).toBe('0');
    expect(proc.familyFlags).toBe('8192');
    expect(modsOf(u, proc).procChance).toBe(10);
    expect(modsOf(u, proc).dmgPct).toBe(20);
    // (The Deadly Poison dot of Vile Poisons' second modifier is read now: the world has the line.)
    expect(named('Vile Poisons').none).toEqual(['dispelResist']);
  });
});
