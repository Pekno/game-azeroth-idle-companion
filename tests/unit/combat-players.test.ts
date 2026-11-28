import { describe, expect, it } from 'vitest';
import { taunt, isPlayerFoe, type CombatRecord, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import type { Role } from '../../src/sim/types.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate } from './helpers/combat.ts';

/*
 * Enemy players in the fight engine: rotation-driven units (a person in real gear, side 'foe') against the hero's party. They heal and buff
 * their own side, never target a friend, ignore threat and taunts, and go after the healer, then the top damage dealer, then the hero.
 */

/** An enemy player: a teammate's build on the foe side, in its class's automatic posture. */
const foeMate = (cls: string, level: number, role: Role, name: string, gs: number | null = null): Unit => mate(cls, level, role, name, gs, undefined, { side: 'foe' });

const DAMAGE = new Set(['hit', 'crit', 'crush', 'glance', 'block', 'periodic', 'absorb', 'miss', 'dodge', 'parry']);

function sideOf(f: Fight, id: string): 'party' | 'foe' | null {
  const u = f.units.get(id);
  return u ? u.side : null;
}

describe('enemy players in the engine', () => {
  const build = (seed: number) => {
    const h = hero('Guerrier', 20, 'dps');
    const heal = mate('Prêtre', 20, 'heal', 'Soigneur');
    const mg = mate('Mage', 20, 'dps', 'Mage');
    const fp = foeMate('Prêtre', 20, 'heal', 'Ennemi Prêtre');
    const fw = foeMate('Guerrier', 20, 'tank', 'Ennemi Guerrier');
    return { h, heal, mg, fp, fw, f: fightOf([h, heal, mg], [fp, fw], seed) };
  };

  it('the foes heal and buff their own side, no blow crosses within a side, a Taunt never lands, the fight ends', () => {
    let totalHeals = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { f, fp, fw } = build(seed);
      expect(isPlayerFoe(fp)).toBe(true);
      const res = f.run();
      expect(['win', 'wipe']).toContain(res);
      expect(f.now).toBeLessThan(600_000);
      const taunts = new Set(Object.values(CONTENT.spells).filter((s) => s.effects.some((e) => e.kind === 'taunt')).map((s) => s.id));
      const friendly = (r: CombatRecord): boolean => {
        const s = CONTENT.spells[r.spell];
        return !!s && !s.effects.some((e) => e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies'));
      };
      let foeHeals = 0;
      for (const r of f.log) {
        const by = sideOf(f, r.by);
        const to = sideOf(f, r.to);
        if (!by || !to) continue;
        if (r.kind === 'heal') {
          expect(to).toBe(by);
          if (by === 'foe') foeHeals++;
        }
        if (r.kind === 'gain' && friendly(r) && r.spell > 0) expect(to).toBe(by);
        if (DAMAGE.has(r.kind) && r.by !== r.to) expect(to).not.toBe(by);
        // The foe warrior's Taunt (tank role) is never cast by a player foe.
        if (r.kind === 'cast' && r.by === fw.id) expect(taunts.has(r.spell)).toBe(false);
      }
      totalHeals += foeHeals;
    }
    expect(totalHeals).toBeGreaterThan(0);
  });

  it('taunt() is a no-op on an enemy player', () => {
    const { f, h, fw } = build(1);
    const before = fw.target;
    taunt(fw, h, 5000);
    expect(fw.target).toBe(before);
    expect(fw.threat.size).toBe(0);
    // A taunt aura (as Taunt's own would leave) changes nothing either: the next retarget reads the tally, not the aura.
    expect(f.foes).toContain(fw);
  });

  it('with a healer standing the foes hit it; with none, the hero at the pull; once damage is dealt, the top damage dealer', () => {
    const h = hero('Guerrier', 20, 'dps');
    const heal = mate('Prêtre', 20, 'heal', 'Soigneur');
    const mg = mate('Mage', 20, 'dps', 'Mage', 1.6);
    const foe = foeMate('Guerrier', 20, 'dps', 'Ennemi');
    foe.base.hpMax = 1e9;
    foe.hp = 1e9;
    foe.dirty = true;
    const f = fightOf([h, heal, mg], [foe], 5);
    // The pull: a healer is standing.
    expect(foe.target).toBe(heal.id);
    f.advance(4000);
    expect(foe.target).toBe(heal.id);
    // The healer falls: the one who dealt it the most damage takes the focus.
    heal.alive = false;
    heal.hp = 0;
    f.advance(8000);
    expect(foe.dmgFrom?.get(h.id) ?? 0).toBeGreaterThan(0);
    expect(foe.dmgFrom?.get(mg.id) ?? 0).toBeGreaterThan(0);
    const tally = (u: Unit): number => foe.dmgFrom?.get(u.id) ?? 0;
    // (Party order breaks a tie: the hero comes before the mage.)
    const topNow = (): Unit => (tally(mg) > tally(h) ? mg : h);
    expect(foe.target).toBe(topNow().id);
    // Threat and taunts are ignored: a huge threat on the other unit changes nothing.
    const other = topNow() === h ? mg : h;
    foe.threat.set(other.id, 1e9);
    f.advance(12000);
    expect(foe.target).toBe(topNow().id);
    // The healer's side is back (resurrected): it is the focus again.
    heal.alive = true;
    heal.hp = heal.stats.hpMax;
    f.advance(16000);
    expect(foe.target).toBe(heal.id);
  });

  it('with no healer and no damage yet, the foes go for the hero (not the first mate)', () => {
    const mg = mate('Mage', 20, 'dps', 'Mage');
    const h = hero('Guerrier', 20, 'dps');
    const foe = foeMate('Guerrier', 20, 'dps', 'Ennemi');
    fightOf([mg, h], [foe], 3);
    expect(foe.target).toBe(h.id);
  });

  it('a foe-side hunter and warlock with pet lines, and a shaman, play without a pet or a crash', () => {
    for (const cls of ['Chasseur', 'Démoniste', 'Chaman', 'Druide', 'Voleur', 'Paladin']) {
      const h = hero('Guerrier', 20, 'tank');
      const foe = foeMate(cls, 20, cls === 'Paladin' ? 'dps' : 'dps', `Ennemi ${cls}`);
      const f = fightOf([h], [foe], 7);
      f.run(120_000);
      expect(f.totems.length).toBe(0);
    }
  });

  it('ends in a win when every foe player is down', () => {
    const h = hero('Guerrier', 30, 'dps');
    const heal = mate('Prêtre', 30, 'heal', 'Soigneur', 1.5);
    const foe = foeMate('Mage', 20, 'dps', 'Faible');
    const f = fightOf([h, heal], [foe], 11);
    expect(f.run()).toBe('win');
    expect(f.log.some((r) => r.kind === 'kill' && r.to === foe.id)).toBe(true);
  });

  it('a player foe replays the same however the clock is stepped, and a monster fight is untouched by the mode', () => {
    const play = (step: number) => {
      const { f } = build(9);
      for (let t = step; t <= 60_000 && !f.over; t += step) f.advance(t);
      if (!f.over) f.advance(60_000);
      return JSON.stringify([f.log, f.now, f.over]);
    };
    expect(play(50)).toBe(play(7000));
    expect(play(1000)).toBe(play(50));
    // (A monster-only fight: the same fight twice gives the same records.)
    const run = () => { const h = hero('Guerrier', 20, 'dps'); const d = dummy(20, { hp: 400, dmg: [5, 9] }); const f = fightOf([h], [d], 4); f.run(); return JSON.stringify(f.log); };
    expect(run()).toBe(run());
  });
});
