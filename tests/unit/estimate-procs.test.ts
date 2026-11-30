import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { RACE_OF, creatureNamed, fightOf } from './helpers/combat.ts';
import { dollOf } from './helpers/gear.ts';
import { creatureUnit } from '../../src/sim/combat/index.ts';
import { profile } from '../../src/sim/combat/estimate.ts';
import { meleeTable } from '../../src/sim/combat/table.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { classRoles, soloStyle } from '../../src/sim/hero.ts';
import type { Role } from '../../src/sim/types.ts';

/*
 * The estimate's event lines (Profile.events): how often a unit's blows and casts fire, the rates the talents' procs are priced on.
 */

/** A level's quiet foe, as real-combat-rules.test.ts: it hits for nothing, so the hero's own rates are all that is measured. */
const quietOf = (level: number) => ({ ...creatureNamed('Young Wolf'), level: [level, level] as [number, number], hp: [level * 60, level * 60] as [number, number], dmg: [0, 0] as [number, number], ap: 0, armor: level * 15, spells: null });

describe('the event lines of a profile', () => {
  it('a level-30 warrior in greens: the main hand’s hit line is the engine’s landed white blows a second, with the table’s crit share', () => {
    const level = 30;
    const cls = 'Guerrier';
    const role = soloStyle(classRoles(CONTENT, cls)) as Role;
    const g = game(1, { cls, race: RACE_OF[cls], level, spells: null, equipment: dollOf(CONTENT, cls, level, 'green', role) });
    const foe = (): ReturnType<typeof creatureUnit> => creatureUnit(CONTENT, quietOf(level), level, { id: 'foe0' });
    const hero = heroUnitOf(g);
    const line = profile(hero, foe()).events.find((e) => e.ev === 'meleeHit' && e.hand === 'main' && !e.spell);
    expect(line).toBeDefined();
    let blows = 0;
    let secs = 0;
    for (let s = 1; s <= 12; s++) {
      const h = heroUnitOf(g);
      const f = fightOf([h], [foe()], s, true);
      f.run(300_000);
      // (A next-swing strike, Heroic Strike, stands for the white blow it replaces: the line counts the swings.)
      blows += f.log.filter((r) => r.by === h.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'glance' || r.kind === 'block') && (r.spell === 0 || CONTENT.spells[r.spell]?.onNextSwing)).length;
      secs += f.now / 1000;
    }
    const sim = blows / secs;
    expect(Math.abs(line!.rate / sim - 1), `est ${line!.rate.toFixed(3)} a second, sim ${sim.toFixed(3)}`).toBeLessThan(0.1);
    const t = meleeTable(hero, foe(), { white: true });
    const landed = t.p.hit + t.p.crit + t.p.glance + t.p.crush + t.p.block;
    expect(line!.crit).toBeCloseTo(t.p.crit / landed, 6);
    expect(line!.speedMs).toBe(hero.stats.mainHand!.speedMs);
  });

  it('a unit with a rotation also has its yellow lines: a cast line for each priced spell, and the lines are the same on a second call', () => {
    const level = 30;
    const cls = 'Mage';
    const role = soloStyle(classRoles(CONTENT, cls)) as Role;
    const g = game(1, { cls, race: RACE_OF[cls], level, spells: null, equipment: dollOf(CONTENT, cls, level, 'green', role) });
    const foe = creatureUnit(CONTENT, quietOf(level), level, { id: 'foe0' });
    const a = profile(heroUnitOf(g), foe).events;
    const b = profile(heroUnitOf(g), foe).events;
    expect(a.some((e) => e.ev === 'cast' && e.rate > 0)).toBe(true);
    expect(a.some((e) => e.ev === 'spellHit' && e.rate > 0 && e.crit > 0)).toBe(true);
    expect(b).toEqual(a);
  });
});
