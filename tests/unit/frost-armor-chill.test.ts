import { describe, expect, it } from 'vitest';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';

/*
 * Frost Armor's chill (issue #28): a landed melee blow on a unit wearing Frost Armor or Ice Armor lays Chilled (6136 / 7321) on its
 * attacker, from the armor's own procTrigger effect (Fight.meleeTaken). Never for a ranged blow.
 */

const CHILLED = 6136;
const T = CONFIG.combat.meleeTakenTriggers;

/** The armor's ranks, from Frost Armor (168) to Ice Armor (10220): one line, two Chilled spells. */
const ARMORS = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Frost Armor')!.ranks.map((r) => CONTENT.spells[r.id]);
const armor = (): ReturnType<typeof rankOf> => ARMORS[0];
const chilledOn = (u: Unit): boolean => u.auras.some((a) => a.id === CHILLED);
/** A mob that swings and survives long enough to land blows on the mage. */
function mob(level: number): Unit {
  const u = creatureUnit(CONTENT, plainCreature(level), level, { id: 'mob', name: 'Mob' });
  u.base.hpMax = 1e9;
  u.hp = 1e9;
  return u;
}

function wear(f: Fight, u: Unit): void {
  f.trigger(u, armor(), u);
  expect(u.auras.some((a) => a.kind === 'procTrigger')).toBe(true);
}

describe("Frost Armor's chill", () => {
  it("the world's Frost Armor carries a procTrigger on Chilled whose flags meet the mask", () => {
    expect(T.lines).toContain(ARMORS[0].line);
    expect(ARMORS.length).toBeGreaterThan(1);
    for (const s of ARMORS) {
      const e = s.effects.find((x) => x.kind === 'aura' && x.aura === 'procTrigger') as { spell?: number; procFlags?: number } | undefined;
      expect(e?.spell, s.name).toBeTruthy();
      expect((e?.procFlags ?? 0) & T.procMask, s.name).not.toBe(0);
    }
    const first = ARMORS[0].effects.find((x) => x.kind === 'aura' && x.aura === 'procTrigger') as { spell: number };
    expect(first.spell).toBe(CHILLED);
  });

  it("a mob's landed blow on the armor's wearer lays Chilled, and slows its swing by Chilled's haste", () => {
    const m = hero('Mage', 30, 'dps');
    const foe = mob(30);
    const f = fightOf([m], [foe], 3);
    wear(f, m);
    expect(chilledOn(foe)).toBe(false);
    for (let t = 0; t < 30_000 && !chilledOn(foe) && !f.over; t += 100) f.advance(f.now + 100);
    expect(chilledOn(foe)).toBe(true);
    const haste = (CONTENT.spells[CHILLED].effects.find((e) => e.kind === 'aura' && e.aura === 'haste') as { min: number }).min / 100;
    expect(foe.stats.haste).toBeCloseTo(haste, 5);
    expect(haste).toBeLessThan(0);
  });

  it('a ranged blow lays nothing', () => {
    const m = hero('Mage', 30, 'dps');
    const hunter = mate('Chasseur', 30, 'dps', 'Archer', null, undefined, { side: 'foe' });
    const f = fightOf([m], [hunter], 3);
    wear(f, m);
    for (let t = 0; t < 20_000 && !f.over; t += 100) f.advance(f.now + 100);
    expect(f.log.some((r) => r.by === hunter.id && r.to === m.id && (r.kind === 'hit' || r.kind === 'crit'))).toBe(true);
    expect(chilledOn(hunter)).toBe(false);
  });

  it('an enemy unit wearing Frost Armor chills a party attacker the same way', () => {
    const w = hero('Guerrier', 30, 'tank');
    const foe = mate('Mage', 30, 'dps', 'Ennemi', null, undefined, { side: 'foe' });
    foe.base.hpMax = 1e9;
    foe.hp = 1e9;
    const f = fightOf([w], [foe], 3);
    wear(f, foe);
    for (let t = 0; t < 30_000 && !chilledOn(w) && !f.over; t += 100) f.advance(f.now + 100);
    expect(chilledOn(w)).toBe(true);
  });

  it("Chilled and Thunder Clap on one unit: the engine's stacker lets two slows from two spells sum (no exclusion invented)", () => {
    const foe = dummy(30);
    const f = fightOf([hero('Guerrier', 30, 'tank')], [foe], 1);
    const clapSpell = rankOf('Guerrier', 'Thunder Clap');
    const clap = clapSpell.effects.find((e) => e.kind === 'aura' && e.aura === 'haste') as { min: number } | undefined;
    const caster = f.party[0];
    f.trigger(caster, CONTENT.spells[CHILLED], foe);
    const alone = foe.stats.haste;
    f.trigger(caster, clapSpell, foe);
    expect(clap).toBeTruthy();
    expect(foe.stats.haste).toBeCloseTo(alone + clap!.min / 100, 5);
  });
});
