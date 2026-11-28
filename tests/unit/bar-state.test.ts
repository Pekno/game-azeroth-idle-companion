import { describe, expect, it } from 'vitest';
import type { SpellDef } from '../../src/content/types.ts';
import { fightBlock, idleBlock, slotLook } from '../../src/sim/bar-state.ts';
import { canCast, castBlock, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { cost, formAllows, healthCost, pointsOn, poolOf, reactiveOpen } from '../../src/sim/combat/spells.ts';
import { closed, shooter } from '../../src/sim/combat/range.ts';
import { spellLocked } from '../../src/sim/combat/lock.ts';
import { CONTENT, game } from './helpers/content.ts';
import { dummy, fightOf, giveCombo, hero, rankOf } from './helpers/combat.ts';

/*
 * What the action bar dims (sim/bar-state.ts): castBlock gives the reason a spell cannot be cast apart from its cooldowns and
 * the GCD, canCast is rebuilt on it, and the look of each reason. No decision of the fight moves: canCast is checked against a
 * copy of the check it replaced.
 */

/** The canCast of before castBlock existed, verbatim: the reference the rebuilt one must equal on every unit and spell. */
function oldCanCast(unit: Unit, spell: SpellDef, fight: Fight, ignorePower = false): boolean {
  const now = fight.now;
  if (!formAllows(unit, spell)) return false;
  // (The shield spells, since the warrior's talents: a unit that wears no shield cannot cast them.)
  if (spell.needsShield && unit.shield === false) return false;
  // (Ambush and Backstab want a dagger in the main hand.)
  if (spell.needsDagger && unit.dagger === false) return false;
  // (A reactive spell waits for its window: Overpower and Revenge, Riposte.)
  if (spell.reactive && !reactiveOpen(unit, spell, now)) return false;
  if ((unit.cds.get(spell.id) ?? 0) > now) return false;
  if (spell.category && (unit.catCds.get(spell.category) ?? 0) > now) return false;
  if (spell.gcdMs > 0 && unit.gcdUntil > now) return false;
  if (spellLocked(unit, spell, now)) return false;
  if (spell.comboReq && unit.combo < 1) return false;
  if (spell.onNextSwing && (unit.queuedSwing || (shooter(unit) ? !closed(fight, unit) : !unit.autoMelee))) return false;
  if (spell.minRange > 0 && closed(fight, unit)) return false;
  if (shooter(unit) && spell.dmgClass === 'melee' && !closed(fight, unit)) return false;
  const hc = healthCost(unit, spell);
  if (hc > 0 && unit.hp <= hc) return false;
  if (!ignorePower && !spell.healthCost) {
    const pool = poolOf(unit, spell.power);
    const c = cost(unit, spell);
    if (c > 0 && (pool === null || pool < c)) return false;
    if (c === 0 && spell.power !== 'mana' && pool === null && !spell.effects.some((e) => e.kind === 'shapeshift')) return false;
  }
  return true;
}

const allSpells = (cls: string): SpellDef[] => CONTENT.classSpells[cls].lines.flatMap((l) => l.ranks.map((r) => CONTENT.spells[r.id]));

describe('castBlock: one reason per check', () => {
  it('power: not enough rage, energy or mana, and nothing for a free spell', () => {
    const w = hero('Guerrier', 30, 'dps', []);
    const f = fightOf([w], [dummy(30)]);
    const hs = rankOf('Guerrier', 'Heroic Strike', 1);
    w.pow = 0;
    expect(castBlock(w, hs, f)).toBe('power');
    expect(castBlock(w, hs, f, true)).toBeNull();
    w.pow = 100;
    expect(castBlock(w, hs, f)).toBeNull();
    const m = hero('Mage', 30, 'dps', []);
    const fm = fightOf([m], [dummy(30)]);
    const fb = rankOf('Mage', 'Fireball');
    m.mana = 0;
    expect(castBlock(m, fb, fm)).toBe('power');
    m.mana = m.manaMax;
    expect(castBlock(m, fb, fm)).toBeNull();
  });

  it('combo: a finisher with no points, or with points on another foe when the bar reads a target', () => {
    const r = hero('Voleur', 40, 'dps', ['Eviscerate']);
    const foe = dummy(40);
    const other = dummy(40, { id: 'other' });
    const f = fightOf([r], [foe, other]);
    const evis = rankOf('Voleur', 'Eviscerate');
    r.pow = 100;
    r.combo = 0;
    expect(castBlock(r, evis, f)).toBe('combo');
    giveCombo(r, other, 3);
    // canCast reads the unit's own count: points on any foe do.
    expect(castBlock(r, evis, f)).toBeNull();
    expect(castBlock(r, evis, f, false, other)).toBeNull();
    expect(pointsOn(r, foe)).toBe(0);
    expect(castBlock(r, evis, f, false, foe)).toBe('combo');
    expect(castBlock(r, evis, f, false, null)).toBe('combo');
  });

  it('form: a spell the stance or the form does not allow', () => {
    const w = hero('Guerrier', 30, 'dps', []);
    const f = fightOf([w], [dummy(30)]);
    const spells = allSpells('Guerrier');
    const blocked = spells.filter((s) => !formAllows(w, s));
    expect(blocked.length).toBeGreaterThan(0);
    for (const s of blocked) expect(castBlock(w, s, f)).toBe('form');
  });

  it('lock: a silence on a caster, never on a physical spell', () => {
    const m = hero('Mage', 30, 'dps', []);
    const f = fightOf([m], [dummy(30)]);
    const fb = rankOf('Mage', 'Fireball');
    m.silencedUntil = f.now + 5000;
    expect(castBlock(m, fb, f)).toBe('lock');
    expect(canCast(m, fb, f)).toBe(false);
    const w = hero('Guerrier', 30, 'dps', []);
    const fw = fightOf([w], [dummy(30)]);
    w.silencedUntil = fw.now + 5000;
    w.pow = 100;
    expect(castBlock(w, rankOf('Guerrier', 'Heroic Strike', 1), fw)).toBeNull();
  });

  it('health: a spell that costs life when the caster has less than it', () => {
    const w = hero('Guerrier', 30, 'dps', []);
    const f = fightOf([w], [dummy(30)]);
    const bb = rankOf('Guerrier', 'Bloodrage');
    expect(healthCost(w, bb)).toBeGreaterThan(0);
    expect(castBlock(w, bb, f)).toBeNull();
    w.hp = 1;
    expect(castBlock(w, bb, f)).toBe('health');
    // The power check is skipped for a spell paid in life, so ignorePower changes nothing here.
    expect(castBlock(w, bb, f, true)).toBe('health');
  });

  it('range: the hunter has a dead zone (no shot at a monster on him, no melee skill at one that is not), a swing skill needs a melee chain', () => {
    const h = hero('Chasseur', 40, 'dps', []);
    const f = fightOf([h], [dummy(40)]);
    expect(shooter(h)).toBe(true);
    const shots = allSpells('Chasseur').filter((s) => s.minRange > 0 && formAllows(h, s));
    const melee = allSpells('Chasseur').filter((s) => s.dmgClass === 'melee' && formAllows(h, s));
    expect(shots.length).toBeGreaterThan(0);
    expect(melee.length).toBeGreaterThan(0);
    h.pow = 100;
    h.mana = h.manaMax;
    // Not closed on: the shot is free of the zone, the melee skill is not.
    expect(closed(f, h)).toBe(false);
    expect(castBlock(h, shots[0], f)).not.toBe('range');
    expect(castBlock(h, melee[0], f)).toBe('range');
    // Closed on: the other way round.
    f.foes[0].target = h.id;
    f.advance(5000);
    f.foes[0].target = h.id;
    if (closed(f, h)) {
      expect(castBlock(h, shots[0], f)).toBe('range');
      expect(castBlock(h, melee[0], f)).not.toBe('range');
    }
    const w = hero('Guerrier', 30, 'dps', []);
    const fw = fightOf([w], [dummy(30)]);
    w.pow = 100;
    const hs = rankOf('Guerrier', 'Heroic Strike', 1);
    expect(hs.onNextSwing).toBe(true);
    w.autoMelee = false;
    expect(castBlock(w, hs, fw)).toBe('range');
    w.autoMelee = true;
    expect(castBlock(w, hs, fw)).toBeNull();
  });

  it('swing: a next-swing skill already queued (a reason of its own, left undimmed like the client lights it)', () => {
    const w = hero('Guerrier', 30, 'dps', []);
    const f = fightOf([w], [dummy(30)]);
    w.pow = 100;
    w.autoMelee = true;
    const hs = rankOf('Guerrier', 'Heroic Strike', 1);
    w.queuedSwing = hs;
    expect(castBlock(w, hs, f)).toBe('swing');
    expect(canCast(w, hs, f)).toBe(false);
    expect(slotLook('swing')).toBe('');
  });

  it('is first the form, then the lock, the points, the swing, the range, the life, the power', () => {
    const r = hero('Voleur', 40, 'dps', ['Eviscerate']);
    const f = fightOf([r], [dummy(40)]);
    const evis = rankOf('Voleur', 'Eviscerate');
    r.pow = 0;
    r.combo = 0;
    expect(castBlock(r, evis, f)).toBe('combo');
    r.combo = 5;
    expect(castBlock(r, evis, f)).toBe('power');
  });

  it('a cooldown or the GCD is not a block (the sweeps show them)', () => {
    const m = hero('Mage', 30, 'dps', []);
    const f = fightOf([m], [dummy(30)]);
    const spell = rankOf('Mage', 'Fireball');
    m.cds.set(spell.id, f.now + 9999);
    m.gcdUntil = f.now + 9999;
    expect(castBlock(m, spell, f)).toBeNull();
    expect(canCast(m, spell, f)).toBe(false);
  });
});

describe('canCast is what it was', () => {
  it('equals the old check on every spell of every class, across units states', () => {
    let n = 0;
    for (const cls of Object.keys(CONTENT.classSpells)) {
      if (!CONTENT.classes[cls]?.hero) continue;
      const states: Array<(u: Unit, f: Fight) => void> = [
        () => {},
        (u) => { u.pow = 0; u.mana = 0; u.combo = 0; },
        (u) => { u.pow = 100; u.mana = u.manaMax; u.combo = 3; u.comboOn = 'dummy'; },
        (u, f) => { u.silencedUntil = f.now + 4000; u.hp = 2; },
        (u) => { u.autoMelee = false; u.pow = 100; },
        (u, f) => { u.gcdUntil = f.now + 1000; },
      ];
      for (const set of states) {
        const u = hero(cls, 40, 'dps', []);
        const f = fightOf([u], [dummy(40)]);
        set(u, f);
        for (const s of allSpells(cls)) {
          for (const ignore of [false, true]) {
            expect(canCast(u, s, f, ignore), `${cls} ${s.name} #${s.id} ignorePower=${ignore}`).toBe(oldCanCast(u, s, f, ignore));
            n++;
          }
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
  });

  it('canCast = no block, off its cooldowns, off the GCD', () => {
    const m = hero('Mage', 40, 'dps', []);
    const f = fightOf([m], [dummy(40)]);
    const fb = rankOf('Mage', 'Fireball');
    expect(canCast(m, fb, f)).toBe(castBlock(m, fb, f) === null);
    m.gcdUntil = f.now + 1500;
    expect(canCast(m, fb, f)).toBe(false);
    expect(castBlock(m, fb, f)).toBeNull();
  });
});

describe('the look of each reason', () => {
  it('power is blue, range red, points/life/lock dim, form and swing untouched', () => {
    expect(slotLook('power')).toBe('oom');
    expect(slotLook('range')).toBe('far');
    expect(slotLook('combo')).toBe('dim');
    expect(slotLook('health')).toBe('dim');
    expect(slotLook('lock')).toBe('dim');
    expect(slotLook('form')).toBe('');
    expect(slotLook('swing')).toBe('');
    expect(slotLook(null)).toBe('');
  });

  it('in a fight, the finisher reads the points on the hero’s target', () => {
    const r = hero('Voleur', 40, 'dps', ['Eviscerate']);
    const foe = dummy(40);
    const other = dummy(40, { id: 'other' });
    const f = fightOf([r], [foe, other]);
    const evis = rankOf('Voleur', 'Eviscerate');
    r.pow = 100;
    giveCombo(r, other, 4);
    r.target = foe.id;
    expect(fightBlock(r, evis, f)).toBe('combo');
    r.target = other.id;
    expect(fightBlock(r, evis, f)).toBeNull();
    r.target = null;
    expect(fightBlock(r, evis, f)).toBeNull();
  });
});

describe('out of a fight', () => {
  it('a finisher is dim, rage down is blue, a full rogue and a free spell are not', () => {
    const w = game(3, { cls: 'Guerrier', race: 'humain', level: 30 });
    const hs = rankOf('Guerrier', 'Heroic Strike', 1);
    expect(idleBlock(w, hs, { kind: 'rage', pct: 0, mana: 100 })).toBe('power');
    expect(idleBlock(w, hs, { kind: 'rage', pct: 100, mana: 100 })).toBeNull();
    expect(idleBlock(w, rankOf('Guerrier', 'Bloodrage'), { kind: 'rage', pct: 0, mana: 100 })).toBeNull();
    // Overpower and Revenge wait for their proc: dim out of a fight, as the client greys them.
    expect(idleBlock(w, rankOf('Guerrier', 'Overpower', 1), { kind: 'rage', pct: 100, mana: 100 })).toBe('reactive');
    expect(slotLook('reactive')).toBe('dim');
    const r = game(3, { cls: 'Voleur', race: 'humain', level: 40 });
    const evis = rankOf('Voleur', 'Eviscerate');
    expect(idleBlock(r, evis, { kind: 'energy', pct: 100, mana: 0 })).toBe('combo');
    const sinister = rankOf('Voleur', 'Sinister Strike');
    expect(idleBlock(r, sinister, { kind: 'energy', pct: 100, mana: 0 })).toBeNull();
    expect(idleBlock(r, sinister, { kind: 'energy', pct: 0, mana: 0 })).toBe('power');
    const m = game(3, { cls: 'Mage', race: 'humain', level: 30 });
    const fb = rankOf('Mage', 'Fireball');
    expect(idleBlock(m, fb, { kind: 'mana', pct: null, mana: 100 })).toBeNull();
    expect(idleBlock(m, fb, { kind: 'mana', pct: null, mana: 0 })).toBe('power');
  });
});
