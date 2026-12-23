import { beforeEach, describe, expect, it, vi } from 'vitest';
import { creatureUnitOf, fightCost, type Unit } from '../../src/sim/combat/index.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import { mateId } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { newMember } from '../../src/sim/members.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { fightStart } from '../../src/sim/zone/fight.ts';
import { retreatCheck } from '../../src/sim/zone/retreat.ts';
import type { ZoneFight } from '../../src/sim/zone/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { plainCreature } from './helpers/combat.ts';

vi.mock('../../src/sim/combat/estimate.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/sim/combat/estimate.ts')>();
  return { ...real, fightCost: vi.fn(real.fightCost) };
});

/*
 * The decision to break off (#573, sim/zone/retreat.ts): a zone fight of `fightStart` with the units' life set by hand, the fight's clock
 * moved without playing it.
 */

const R = CONFIG.zone.retreat;
const LEVEL = 30;
/** A zone of that level (Stranglethorn Vale): a caster's first instant would kill a starting zone's monster as the fight is made. */
const ZONE = 'zone:33';

/** A hero of a level in a fight against `n` plain monsters of it (`level`: theirs), before any blow. */
function start(n: number, o: { cls?: ClassId; level?: number; mate?: boolean } = {}): { g: Game; f: ZoneFight; u: Unit } {
  const cls = o.cls ?? 'Guerrier';
  const g = new Game({ content: CONTENT, seed: 573, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level: LEVEL, zone: ZONE } });
  g.settings.invitePolicy = 'none';
  if (o.mate) g.group.push({ ...newMember(g, g.rng.zone, 'dps', true), name: 'Ami', gender: 'm', temp: true, questsLeft: 9, traits: [] });
  fightStart(g);
  const f = g.zone.fight!;
  // The pull's own monsters leave once ours are in: a fight with no foe is won.
  const pulled = [...f.combat.foes];
  for (let i = 0; i < n; i++) addFoe(f, o.level ?? LEVEL);
  for (const x of pulled) f.combat.dismiss(x);
  g.takeEvents();
  return { g, f, u: f.combat.party.find((p) => p.id === 'hero')! };
}

function addFoe(f: ZoneFight, level: number): Unit {
  const c = plainCreature(level);
  const x = creatureUnitOf(CONTENT, c.id, level, { id: `t${f.combat.foes.length}`, name: c.name });
  f.combat.addFoe(x);
  return x;
}

const liveFoes = (f: ZoneFight): Unit[] => f.combat.foes.filter((x) => x.alive);
const setShare = (u: Unit, share: number): void => { u.hp = u.stats.hpMax * share; };
const costOf = (f: ZoneFight, u: Unit): number => fightCost(f.combat.party, liveFoes(f), u.id);
/** The check at the fight's time `t`. */
function at(g: Game, f: ZoneFight, t: number): void {
  f.t = t;
  retreatCheck(g, f);
}
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

// (A block body: a function returned from the hook would be run as its teardown.)
beforeEach(() => {
  vi.mocked(fightCost).mockClear();
});

describe('the call to retreat', () => {
  it('is not made under the life threshold when the foe is nearly dead', () => {
    const { g, f, u } = start(1);
    setShare(u, 0.2);
    setShare(liveFoes(f)[0], 0.05);
    vi.mocked(fightCost).mockClear();
    at(g, f, 20);
    expect(fightCost).toHaveBeenCalled();
    at(g, f, 20 + reactMs(u));
    expect(u.runUntil).toBeUndefined();
    expect(f.retreatAt).toBeUndefined();
  });

  it('is acted on after the reaction when a hero at 20 % loses to two foes', () => {
    const { g, f, u } = start(2);
    setShare(u, 0.2);
    expect(costOf(f, u)).toBeGreaterThan(0.2);
    at(g, f, 20);
    expect(f.retreatAt?.get('hero')).toBe(20 + reactMs(u));
    at(g, f, 20 + reactMs(u) - 1);
    expect(u.runUntil).toBeUndefined();
    at(g, f, 20 + reactMs(u));
    expect(u.runUntil).toBe(f.combat.now + R.runMs);
    expect(said(g)).toContain('Tu bats en retraite !');
  });

  it('is made at full life when foes come in that make the pull cost more than the threshold', () => {
    const { g, f, u } = start(1, { level: LEVEL - 8 });
    expect(costOf(f, u)).toBeLessThan(R.cost);
    at(g, f, 20);
    for (let i = 0; i < 20 && costOf(f, u) <= R.cost; i++) addFoe(f, LEVEL + 3);
    expect(costOf(f, u)).toBeGreaterThan(R.cost);
    at(g, f, 20 + R.checkMs);
    expect(f.retreatAt?.has('hero')).toBe(true);
    at(g, f, 20 + R.checkMs + reactMs(u));
    expect(u.runUntil).toBeDefined();
  });

  it('is dropped when it is no longer true at the end of the reaction', () => {
    const { g, f, u } = start(2);
    setShare(u, 0.2);
    at(g, f, 20);
    expect(f.retreatAt?.has('hero')).toBe(true);
    for (const x of liveFoes(f)) setShare(x, 0.02);
    at(g, f, 20 + reactMs(u));
    expect(u.runUntil).toBeUndefined();
    expect(f.retreatAt?.has('hero')).toBe(false);
    expect(said(g)).toEqual([]);
  });

  it('is not even estimated for a healthy hero against the same foes', () => {
    const { g, f } = start(2);
    // (The pull itself was priced with it.)
    vi.mocked(fightCost).mockClear();
    for (let t = 20; t <= 10 * R.checkMs; t += CONFIG.tickMs) at(g, f, t);
    expect(fightCost).not.toHaveBeenCalled();
  });

  it('says what slowed the foe', () => {
    const { g, f, u } = start(2, { cls: 'Mage' });
    setShare(u, 0.2);
    u.gcdUntil = 0;
    at(g, f, 20);
    at(g, f, 20 + reactMs(u));
    const lines = said(g);
    expect(lines).toContain('Tu bats en retraite !');
    expect(lines).toContain(`Frost Nova ralentit ${liveFoes(f)[0].name}.`);
  });

  it('is each member’s own: a mate leaves and the hero stays', () => {
    const { g, f, u } = start(2, { mate: true });
    const m = f.combat.party.find((p) => p.id === mateId(g.group[1]))!;
    setShare(m, 0.05);
    at(g, f, 20);
    at(g, f, 20 + reactMs(m));
    expect(m.runUntil).toBeDefined();
    expect(u.runUntil).toBeUndefined();
    expect(said(g)).toContain('Ami bat en retraite !');
  });
});
