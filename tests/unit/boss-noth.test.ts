import { describe, expect, it } from 'vitest';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import { addThreat } from '../../src/sim/combat/threat.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fightIn, inert } from './helpers/area.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * Noth the Plaguebringer (boss_noth.cpp; src/sim/combat/boss-scripts/noth.ts): each Blink (every 25 s) wipes everyone's threat on him
 * (DoResetThreat) and Cripple (29212) falls on the raid.
 */

const NOTH = 'npc:15954';
const CRIPPLE = 29212;

function fight(): { f: Fight; boss: Unit; tank: Unit; mage: Unit; priest: Unit } {
  const boss = creatureUnit(CONTENT, CONTENT.creatures[NOTH], 63, { id: 'noth' });
  boss.stats.hpMax = 1e12;
  boss.base.hpMax = 1e12;
  boss.hp = 1e12;
  const tank = inert(mate('Guerrier', 60, 'tank', 'Tank'));
  const mage = inert(mate('Mage', 60, 'dps', 'Mage'));
  const priest = inert(mate('Prêtre', 60, 'heal', 'Priest'));
  for (const u of [tank, mage, priest]) { u.stats.hpMax = 1e9; u.base.hpMax = 1e9; u.hp = 1e9; }
  const f = fightIn(CONTENT, [tank, mage, priest], [boss], 1, { encounter: { script: 'noth', bosses: [boss.id] } });
  return { f, boss, tank, mage, priest };
}

describe("Noth's Blink", () => {
  it('is an encounter of the raid config with its script; the world has Blink and Cripple', () => {
    expect(CONFIG.raid.encounters.find((e) => e.script === 'noth')).toMatchObject({ bosses: [NOTH], loot: 'each' });
    expect(BOSS_SCRIPTS.noth).toBeDefined();
    expect(CONTENT.spells[CRIPPLE].name).toBe('Cripple');
    expect(CONTENT.creatures[NOTH].casts!.some((c) => c.spell === 29208 && c.initial[0] === 25_000)).toBe(true);
  });

  it('after Blink every unit has 0 threat on him and he picks the unit that builds threat first', () => {
    const { f, boss, tank, mage, priest } = fight();
    boss.threat.set(tank.id, 5_000);
    boss.threat.set(mage.id, 3_000);
    boss.threat.set(priest.id, 1_000);
    boss.target = tank.id;
    f.advance(24_000);
    expect(boss.threat.get(tank.id)).toBe(5_000);
    f.advance(25_500);
    expect(f.log.some((r) => r.by === boss.id && r.kind === 'cast' && r.spell === 29208)).toBe(true);
    for (const u of [tank, mage, priest]) expect(boss.threat.get(u.id) ?? 0).toBe(0);
    // The mage is the first to build threat: Noth turns on him, off the tank.
    addThreat(boss, mage, 100);
    f.advance(30_000);
    expect(boss.target).toBe(mage.id);
  });

  it('re-arms: a second Blink at 50 s wipes the threat again', () => {
    const { f, boss, tank, mage } = fight();
    f.advance(25_500);
    addThreat(boss, tank, 4_000);
    addThreat(boss, mage, 2_000);
    const blinks = () => f.log.filter((r) => r.by === boss.id && r.kind === 'cast' && r.spell === 29208).length;
    expect(blinks()).toBe(1);
    f.advance(45_000);
    expect(blinks()).toBe(1);
    expect(boss.threat.get(tank.id)).toBe(4_000);
    f.advance(51_000);
    expect(blinks()).toBe(2);
    for (const u of [tank, mage]) expect(boss.threat.get(u.id) ?? 0).toBe(0);
  });

  it('a dead boss does not blink and lays no Cripple', () => {
    const { f, boss, tank } = fight();
    f.setLife(boss, 0, null);
    expect(boss.alive).toBe(false);
    f.advance(60_000);
    expect(f.log.some((r) => r.by === boss.id && r.kind === 'cast' && r.spell === 29208)).toBe(false);
    expect(tank.auras.some((a) => a.id === CRIPPLE)).toBe(false);
  });

  it('Noth carries the two immuneMechanic auras of Blink after the cast', () => {
    const { f, boss } = fight();
    f.advance(25_500);
    const blink = boss.auras.filter((a) => a.id === 29208);
    expect(blink.length).toBeGreaterThan(0);
    expect(CONTENT.spells[29208].effects.filter((e) => e.kind === 'aura' && e.aura === 'immuneMechanic')).toHaveLength(2);
  });

  it('every member of the party carries Cripple after a Blink, and none before', () => {
    const { f, boss, tank, mage, priest } = fight();
    f.advance(24_000);
    for (const u of [tank, mage, priest]) expect(u.auras.some((a) => a.id === CRIPPLE)).toBe(false);
    f.advance(25_500);
    for (const u of [tank, mage, priest]) expect(u.auras.some((a) => a.id === CRIPPLE)).toBe(true);
    expect(boss.auras.some((a) => a.id === CRIPPLE)).toBe(false);
  });
});
