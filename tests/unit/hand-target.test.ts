import { describe, expect, it } from 'vitest';
import { dummy, fightOf, hero, rankOf } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { conditionOf, EMERGENCY_CONDS, pickTarget } from '../../src/sim/combat/index.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';

/* The hand flag of pickTarget (rotation.ts): the player's click skips the reaction time and the life threshold, nothing else. */

describe('pickTarget by hand', () => {
  it('an interrupt on a cast that started now: null by the rule until reactMs, the foe by hand', () => {
    const u = hero('Voleur', 30, 'dps', ['Kick']);
    const foe = dummy(30, { id: 'foe0' });
    const f = fightOf([u], [foe], 3, true);
    u.target = foe.id;
    foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 3000, start: f.now, full: 3000 };
    const r = u.rotation.find((x) => x.cond === 'interrupt')!;
    expect(r).toBeTruthy();
    expect(reactMs(u)).toBeGreaterThan(0);
    expect(pickTarget(u, r, f)).toBeNull();
    expect(pickTarget(u, r, f, true)).toBe(foe);
  });

  it('no cast means null by hand, with no damage-shock fallback', () => {
    const u = hero('Voleur', 30, 'dps', ['Kick']);
    const foe = dummy(30, { id: 'foe0' });
    const f = fightOf([u], [foe], 3, true);
    u.target = foe.id;
    const r = u.rotation.find((x) => x.cond === 'interrupt')!;
    expect(pickTarget(u, r, f, true)).toBeNull();
  });

  it('a defensive line: null at 90 % life, the hero by hand', () => {
    const u = hero('Voleur', 30, 'dps', ['Evasion']);
    const f = fightOf([u], [dummy(30, { id: 'foe0' })], 3, true);
    u.hp = u.stats.hpMax * 0.9;
    const r = u.rotation.find((x) => x.cond === 'defensive');
    expect(r).toBeTruthy();
    expect(pickTarget(u, r!, f)).toBeNull();
    expect(pickTarget(u, r!, f, true)).toBe(u);
  });

  it('warrior, rogue, paladin and druid have an emergency line on their default bar (the mage’s ten lines hold none: Ice Block is cut by `compact`)', () => {
    const lists: Record<string, string[]> = {};
    for (const cls of ['Guerrier', 'Voleur', 'Mage', 'Paladin', 'Druide']) {
      const out = new Set<string>();
      for (const role of ['tank', 'dps', 'heal'] as const) {
        if (!CONTENT.classes[cls].hero!.rotations?.[role]) continue;
        const u = hero(cls, 60, role);
        for (const r of u.rotation) if (EMERGENCY_CONDS.includes(r.cond) && EMERGENCY_CONDS.includes(conditionOf(r.spell))) out.add(`${role}:${r.line}`);
      }
      lists[cls] = [...out];
    }
    console.log('emergency lines per class', JSON.stringify(lists));
    for (const cls of ['Guerrier', 'Voleur', 'Paladin', 'Druide']) expect(lists[cls].length, cls).toBeGreaterThan(0);
  });
});
