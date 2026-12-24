import { describe, expect, it } from 'vitest';
import { buildParty } from '../../src/sim/combat-party.ts';
import { creatureUnitOf, newFight, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { retreatKit } from '../../src/sim/combat/retreat.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { hero, mate, plainCreature } from './helpers/combat.ts';

/*
 * The engine's break-off (#573, Fight.retreat): the casts, the run a foe that keeps up strikes through, and the fight's `fled`.
 */

const RUN = CONFIG.zone.retreat.runMs;

const kitted = (cls: ClassId, level = 30): Unit => buildParty(new Game({ content: CONTENT, seed: 573, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: cls === 'Chasseur' ? 'orc' : 'humain', cls, role: 'dps' }), level } }), null, { retreat: true }).hero;

/** A plain melee creature of the level, with life enough to outlast the test. */
function foe(level: number, id = 'f0'): Unit {
  const u = creatureUnitOf(CONTENT, plainCreature(level).id, level, { id });
  u.base.hpMax = u.stats.hpMax = u.hp = 1e7;
  return u;
}

function fight(party: Unit[], foes: Unit[], seed = 1, log = true): Fight {
  for (const u of party) u.base.hpMax = u.stats.hpMax = u.hp = 1e6;
  const f = newFight({ content: CONTENT, rng: new Rng(seed), party, foes, log, logMax: 100_000 });
  f.advance(5_000);
  // The global cooldown of what the unit was doing would refuse the kit's casts, as it refuses a cast by hand.
  for (const u of party) u.gcdUntil = 0;
  return f;
}

/** The foe's white blows aimed at `u` (landed or not) after `from`. */
const swingsAt = (f: Fight, u: Unit, from: number) =>
  f.log.filter((r) => r.by === 'f0' && r.to === u.id && r.spell === 0 && r.t > from && ['hit', 'crit', 'crush', 'glance', 'block', 'miss', 'dodge', 'parry'].includes(r.kind));

describe('a retreat', () => {
  it('roots the foe first: no melee blow during the run, then the fight is fled with the runner alive', () => {
    const u = kitted('Mage');
    const f = fight([u], [foe(30)]);
    const t0 = f.now;
    f.retreat(u, RUN);
    const nova = u.kit!.find((r) => r.line === 'Frost Nova')!.spell.id;
    expect(f.log.filter((r) => r.kind === 'retreat').map((r) => [r.by, r.to, r.spell])).toEqual([[u.id, 'f0', nova]]);
    f.advance(t0 + RUN);
    expect(swingsAt(f, u, t0)).toEqual([]);
    expect(f.over).toBe('fled');
    expect(u.hp).toBeGreaterThan(0);
    expect(u.left).toBe(true);
    expect(f.log.some((r) => r.kind === 'leave' && r.by === u.id)).toBe(true);
  });

  it('slows as soon as the global cooldown ends, and escapes after it', () => {
    const u = kitted('Mage');
    const f = fight([u], [foe(30)]);
    const t0 = f.now;
    u.gcdUntil = t0 + 1_000;
    f.retreat(u, RUN);
    expect(f.log.filter((r) => r.kind === 'retreat')).toEqual([]);
    f.advance(t0 + RUN);
    expect(f.log.filter((r) => r.kind === 'retreat').map((r) => [r.by, r.to, r.t])).toEqual([[u.id, 'f0', t0 + 1_000]]);
    expect(swingsAt(f, u, t0 + 1_000)).toEqual([]);
    expect(f.over).toBe('fled');
  });

  it('tries the next slow when the first one hits nobody', () => {
    const u = kitted('Mage');
    const f = fight([u], [foe(30)]);
    const t0 = f.now;
    // A foe no root holds (mechanic 7): Frost Nova lands nothing, as a resisted one.
    f.foes[0].creature = { ...f.foes[0].creature!, mechImmune: 1 << 6 };
    f.retreat(u, RUN);
    expect(f.log.filter((r) => r.kind === 'retreat')).toEqual([]);
    f.advance(t0 + RUN);
    const cone = u.kit!.find((r) => r.line === 'Cone of Cold')!.spell.id;
    expect(f.log.filter((r) => r.kind === 'retreat').map((r) => [r.spell, r.t > t0])).toEqual([[cone, true]]);
  });

  it('holds back a foe that is only slowed', () => {
    const u = kitted('Guerrier');
    u.kit = u.kit!.filter((r) => r.line === 'Hamstring');
    const f = fight([u], [foe(30)], 2);
    u.pow = u.powMax;
    const t0 = f.now;
    f.retreat(u, RUN);
    expect(f.log.some((r) => r.kind === 'retreat')).toBe(true);
    f.advance(t0 + RUN);
    expect(swingsAt(f, u, t0)).toEqual([]);
    expect(f.over).toBe('fled');
  });

  it('with nothing to slow it, is struck on the way', () => {
    const u = kitted('Guerrier');
    u.kit = [];
    const f = fight([u], [foe(30)]);
    const t0 = f.now;
    f.retreat(u, RUN);
    f.advance(t0 + RUN);
    expect(swingsAt(f, u, t0).length).toBeGreaterThan(0);
    expect(f.log.filter((r) => r.by === u.id && r.t > t0 && r.kind === 'cast')).toEqual([]);
    expect(f.over).toBe('fled');
  });

  it('a Feign Death that lands clears the foe’s threat and its blows', () => {
    const u = hero('Chasseur', 40);
    u.kit = retreatKit(CONTENT, 'Chasseur', null, 40).filter((r) => r.line === 'Feign Death');
    const f = fight([u], [foe(40)]);
    expect(f.foes[0].threat.has(u.id)).toBe(true);
    const t0 = f.now;
    f.retreat(u, RUN);
    expect(f.log.filter((r) => r.kind === 'resist' && r.by === u.id)).toEqual([]);
    expect(f.foes[0].threat.has(u.id)).toBe(false);
    expect(u.slipped).toBe(true);
    f.advance(t0 + RUN - 1);
    expect(swingsAt(f, u, t0)).toEqual([]);
  });

  it('takes the runner’s pet with it, and ends fled when those who stayed fall', () => {
    const u = hero('Guerrier', 30);
    const pet = { ...mate('Guerrier', 30, 'dps', 'Bête'), id: 'pet:hero', kind: 'pet' as const, owner: 'hero', rotation: [] };
    const other = mate('Guerrier', 30, 'tank', 'Ami');
    const f = fight([u, pet, other], [foe(30)]);
    f.retreat(u, RUN);
    f.advance(f.now + RUN);
    expect([u.left, pet.left, other.left]).toEqual([true, true, undefined]);
    expect(f.over).toBeNull();
    f.setLife(other, 0, f.foes[0]);
    expect(f.over).toBe('fled');
  });

  it('keeps its two records with the log off, and no other', () => {
    const u = kitted('Mage');
    const f = fight([u], [foe(30)], 1, false);
    f.retreat(u, RUN);
    f.advance(f.now + RUN);
    expect(f.log.map((r) => r.kind)).toEqual(['retreat', 'leave']);
  });

  it('a fight where nobody retreats plays the same with a kit', () => {
    const play = (kit: boolean): unknown => {
      const u = kitted('Mage');
      if (!kit) delete u.kit;
      const f = newFight({ content: CONTENT, rng: new Rng(7), party: [u], foes: [creatureUnitOf(CONTENT, plainCreature(30).id, 30, { id: 'f0' })], log: true, logMax: 100_000 });
      f.run();
      return [f.over, f.log];
    };
    expect(play(true)).toEqual(play(false));
  });
});
