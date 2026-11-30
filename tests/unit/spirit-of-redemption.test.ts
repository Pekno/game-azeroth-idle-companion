import { describe, expect, it } from 'vitest';
import { rezTarget } from '../../src/sim/combat/rotation.ts';
import { SCRIPTS } from '../../src/sim/combat/talent-scripts/index.ts';
import type { Fight, Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { game } from './helpers/content.ts';
import { fingerprint, simulate } from '../../src/sim/headless.ts';
import { dummy, fightOf, hero, mate } from './helpers/combat.ts';

/*
 * Spirit of Redemption (issue #28): a priest with the talent who falls stays CONFIG.combat.spiritOfRedemptionMs as a spirit that heals for no mana,
 * is still down for every other rule (the wipe, the targets, the rez), then dies. The talent's marker is attached by hand here: the import wires it.
 */

const MS = CONFIG.combat.spiritOfRedemptionMs;

function priest(): Unit {
  const p = mate('Prêtre', 40, 'heal', 'Esprit', null, undefined, { id: 'm:priest' });
  (p.scripts ??= []).push({ id: 'priest.spiritOfRedemption', script: SCRIPTS['priest.spiritOfRedemption'], v: 1, v2: 0, spells: {} });
  return p;
}
const fall = (f: Fight, u: Unit, by: Unit): void => (f as unknown as { fall(u: Unit, by: Unit): void }).fall(u, by);
const to = (f: Fight, id: string, from = 0) => f.log.filter((r) => r.to === id && r.t >= from);

/** A tank wounded by half, the priest, and a foe that hits for nothing; the priest has fallen at once. */
function scene(seed = 5) {
  const tank = hero('Guerrier', 40, 'tank');
  tank.hp = tank.stats.hpMax * 0.4;
  const p = priest();
  const foe = dummy(40, { hp: 1e9 });
  const f = fightOf([tank, p], [foe], seed);
  return { f, tank, p, foe };
}

describe('Spirit of Redemption', () => {
  it('a priest who falls heals a mate for no mana within the window, and takes no blow', () => {
    const { f, tank, p, foe } = scene();
    const mana = p.mana;
    fall(f, p, foe);
    expect(p.alive).toBe(false);
    expect(p.spirit).toBe(f.now + MS);
    expect(p.auras.some((a) => a.kind === 'spirit')).toBe(true);
    expect(f.log.some((r) => r.kind === 'spirit' && r.to === p.id && r.amount === MS)).toBe(true);
    const before = tank.hp;
    f.advance(f.now + 5000);
    expect(f.log.some((r) => r.kind === 'heal' && r.by === p.id && r.to === tank.id)).toBe(true);
    expect(tank.hp).toBeGreaterThan(before);
    expect(p.mana).toBe(mana);
    expect(to(f, p.id).filter((r) => ['hit', 'crit', 'heal', 'periodic'].includes(r.kind))).toEqual([]);
    expect(p.alive).toBe(false);
  });

  it('ends dead at the end of its window, and is a rez target then and only then', () => {
    const { f, p, foe } = scene();
    fall(f, p, foe);
    const at = f.now;
    expect(rezTarget(f)).toBeNull();
    f.advance(at + MS - 100);
    expect(p.spirit).toBeDefined();
    expect(rezTarget(f)).toBeNull();
    f.advance(at + MS + 100);
    expect(p.spirit).toBeUndefined();
    expect(p.auras.length).toBe(0);
    expect(f.log.filter((r) => r.kind === 'spiritEnd' && r.to === p.id).map((r) => r.t)).toEqual([at + MS]);
    expect(rezTarget(f)).toBe(p);
    expect(f.log.some((r) => r.kind === 'heal' && r.by === p.id && r.t > at + MS)).toBe(false);
  });

  it('the party is wiped when its last standing member falls while he is a spirit', () => {
    const { f, tank, p, foe } = scene();
    fall(f, p, foe);
    expect(f.over).toBeNull();
    fall(f, tank, foe);
    expect(f.over).toBe('wipe');
    f.advance(f.now + 1000);
    expect(f.over).toBe('wipe');
  });

  it('the last standing member of the party falling during the window is a wipe, and ends the spirit', () => {
    const { f, p, tank, foe } = scene();
    fall(f, tank, foe);
    expect(f.over).toBeNull();
    fall(f, p, foe);
    expect(f.over).toBe('wipe');
    expect(p.spirit).toBeUndefined();
  });

  it('a spirit with nobody to heal and a full party has no target: no throw, no heal, and his end still comes', () => {
    const tank = hero('Guerrier', 40, 'tank');
    const p = priest();
    const foe = dummy(40, { hp: 1e9, dmg: [0, 0] });
    const f = fightOf([tank, p], [foe], 5);
    tank.hp = tank.stats.hpMax;
    fall(f, p, foe);
    const at = f.now;
    f.advance(at + MS + 500);
    const heals = f.log.filter((r) => r.kind === 'heal' && r.by === p.id && r.t > at);
    expect(heals.map((r) => [r.to, r.amount])).toEqual([]);
    expect(f.log.filter((r) => r.kind === 'spiritEnd' && r.to === p.id).length).toBe(1);
    expect(f.over).toBeNull();
  });

  it('a priest without the talent just falls', () => {
    const tank = hero('Guerrier', 40, 'tank');
    const p = mate('Prêtre', 40, 'heal', 'Plain', null, undefined, { id: 'm:plain' });
    const foe = dummy(40, { hp: 1e9 });
    const f = fightOf([tank, p], [foe], 5);
    fall(f, p, foe);
    expect(p.spirit).toBeUndefined();
    expect(f.log.some((r) => r.kind === 'spirit')).toBe(false);
  });

  it('replays to the same records from the same seed', () => {
    const run = () => {
      const { f, p, foe } = scene(9);
      f.advance(2000);
      fall(f, p, foe);
      f.advance(f.now + MS + 5000);
      return JSON.stringify(f.log);
    };
    expect(run()).toBe(run());
  });

  it('a seeded simulate() run is the same twice with the spirit code in the engine', () => {
    const once = () => {
      const g = game(7);
      simulate(g, 20_000, {});
      return fingerprint(g);
    };
    expect(once()).toBe(once());
  });
});
