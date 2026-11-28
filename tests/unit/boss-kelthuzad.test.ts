import { describe, expect, it } from 'vitest';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fightIn, inert } from './helpers/area.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * Kel'Thuzad's first phase (boss_kelthuzad.cpp; src/sim/combat/boss-scripts/kelthuzad.ts): for 325 s he is away (the boss list's `awayMs`) while the seven alcoves'
 * groups and the three periodic summon auras bring in Soldiers of the Frozen Wastes, Unstoppable Abominations and Soul Weavers.
 */

const KT = 'npc:15990';
const SOLDIER = 'npc:16427';
const ABOMINATION = 'npc:16428';
const WEAVER = 'npc:16429';
const ADDS = [SOLDIER, ABOMINATION, WEAVER];

/** A unit nothing in the fight can kill and that does nothing. */
function sturdy<T extends Unit>(u: T): T {
  inert(u);
  u.stats.hpMax = 1e9;
  u.base.hpMax = 1e9;
  u.hp = 1e9;
  return u;
}

function fight(seed = 1): { f: Fight; boss: Unit } {
  const boss = creatureUnit(CONTENT, CONTENT.creatures[KT], 63, { id: 'kt' });
  boss.awayMs = 325_000;
  const party = [sturdy(mate('Guerrier', 60, 'tank', 'Tank')), sturdy(mate('Mage', 60, 'dps', 'Mage')), sturdy(mate('Prêtre', 60, 'heal', 'Priest'))];
  const f = fightIn(CONTENT, party, [boss], seed, { encounter: { script: 'kelthuzad', bosses: [boss.id] } });
  return { f, boss };
}

const count = (f: Fight, id: string, alive = false): number => f.foes.filter((u) => u.creature?.id === id && (!alive || u.alive)).length;

/** Kills every add of the phase now standing (the raid has cleared what it fought). */
function killAll(f: Fight): void {
  for (const u of [...f.foes]) if (u.alive && ADDS.includes(u.creature?.id ?? '')) f.setLife(u, 0, f.party[0]);
}

describe("Kel'Thuzad's first phase", () => {
  it('is an encounter of the raid config with its script; the world has his three adds and the spells that bring them', () => {
    expect(CONFIG.raid.encounters.find((e) => e.script === 'kelthuzad')).toMatchObject({ bosses: [KT], loot: 'each' });
    expect(BOSS_SCRIPTS.kelthuzad).toBeDefined();
    expect(CONTENT.creatures[SOLDIER]).toMatchObject({ name: 'Soldier of the Frozen Wastes', display: 7869, level: [60, 60] });
    expect(CONTENT.creatures[ABOMINATION]).toMatchObject({ name: 'Unstoppable Abomination', display: 12818 });
    expect(CONTENT.creatures[WEAVER]).toMatchObject({ name: 'Soul Weaver', display: 16178 });
    for (const [spell, id] of [[28421, SOLDIER], [28422, ABOMINATION], [28423, WEAVER]] as const) {
      expect(CONTENT.spells[spell].effects).toMatchObject([{ kind: 'summon', what: 'add', creature: id, n: 1 }]);
    }
    const kt = CONTENT.raids.find((r) => r.id === 'raid:533')!.bosses.find((b) => b.id === KT)!;
    expect(kt.awayMs).toBe(325_000);
  });

  it('he is away until 325 s, with nothing of his own cast before, and the raid has the adds to fight', () => {
    const { f, boss } = fight();
    f.advance(1_000);
    expect(boss.away).toBe(true);
    f.advance(324_000);
    expect(boss.away).toBe(true);
    expect(f.log.some((r) => r.by === boss.id && (r.kind === 'cast' || r.kind === 'hit'))).toBe(false);
    f.advance(325_500);
    expect(boss.away).toBe(false);
  });

  it("the first alcove's group (9 Soldiers, 3 Abominations, 1 Soul Weaver) is the raid's at tick 12, the first Soldier of the stream comes the same second", () => {
    const { f } = fight();
    f.advance(11_900);
    expect(f.foes).toHaveLength(1);
    f.advance(12_100);
    expect(count(f, SOLDIER)).toBe(9 + 1);
    expect(count(f, ABOMINATION)).toBe(3);
    expect(count(f, WEAVER)).toBe(1);
    expect(f.foes.filter((u) => ADDS.includes(u.creature?.id ?? '')).every((u) => u.level === 60)).toBe(true);
  });

  it("the auras are the script's: 13 Soldiers in 65 s from tick 7, a Soul Weaver at tick 41, Abominations at tick 45 and 75, and the totals at the end are 120, 14 and 14", () => {
    const { f } = fight();
    f.advance(40_900);
    expect(count(f, WEAVER) - 1).toBe(0);
    f.advance(41_100);
    expect(count(f, WEAVER) - 1).toBe(1);
    expect(count(f, ABOMINATION) - 3).toBe(0);
    f.advance(45_100);
    expect(count(f, ABOMINATION) - 3).toBe(1);
    f.advance(72_000);
    expect(count(f, SOLDIER) - 9).toBe(13);
    f.advance(75_100);
    expect(count(f, ABOMINATION) - 3).toBe(2);
    f.advance(300_000);
    // (No one killed anything: one alcove's group only, then the streams alone.)
    expect(count(f, SOLDIER)).toBe(9 + 120);
    expect(count(f, ABOMINATION)).toBe(3 + 14);
    expect(count(f, WEAVER)).toBe(1 + 14);
  });

  it('when the raid has no add left it goes to the next alcove, seven in all', () => {
    const { f } = fight();
    f.advance(12_100);
    expect(count(f, WEAVER)).toBe(1);
    killAll(f);
    expect(count(f, WEAVER, true)).toBe(1);
    // (The raid pulled the next alcove the moment the last fell: 13 more, nothing else standing but that group.)
    expect(count(f, SOLDIER, true)).toBe(9);
    for (let k = 0; k < 8; k++) killAll(f);
    expect(count(f, WEAVER)).toBe(1 + 6);
    expect(count(f, SOLDIER)).toBe(9 * 7 + 1);
    expect(count(f, ABOMINATION)).toBe(3 * 7);
  });

  it('the groups the raid never reached are gone at 310 s: nothing is pulled after', () => {
    const { f } = fight();
    f.advance(311_000);
    const before = f.foes.length;
    killAll(f);
    expect(f.foes.length).toBe(before);
  });
});
