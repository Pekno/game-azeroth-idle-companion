import { beforeEach, describe, expect, it, vi } from 'vitest';
import { creatureUnitOf, fightCost, type Unit } from '../../src/sim/combat/index.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import { mateId } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { newMember } from '../../src/sim/members.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { fightStart } from '../../src/sim/zone/fight.ts';
import { statOf } from '../../src/sim/stats.ts';
import { fightable, noteOutingDeath, noteOutingRetreat } from '../../src/sim/zone/danger.ts';
import { retreatCheck } from '../../src/sim/zone/retreat.ts';
import type { OutingNode, ZoneFight } from '../../src/sim/zone/types.ts';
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
function start(n: number, o: { cls?: ClassId; level?: number; mate?: boolean; mateCls?: ClassId } = {}): { g: Game; f: ZoneFight; u: Unit } {
  const cls = o.cls ?? 'Guerrier';
  const g = new Game({ content: CONTENT, seed: 573, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level: LEVEL, zone: ZONE } });
  g.settings.invitePolicy = 'none';
  if (o.mate) g.group.push({ ...newMember(g, g.rng.zone, 'dps', true), name: 'Ami', gender: 'm', temp: true, questsLeft: 9, traits: [] });
  if (o.mateCls) g.group[1].cls = o.mateCls;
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

  it('is not made under the life threshold by a member with no way to get away, held by a melee foe', () => {
    const { g, f, u } = start(1, { cls: 'Druide' });
    expect(u.kit?.length ?? 0).toBe(0);
    for (const x of liveFoes(f)) x.target = u.id;
    setShare(u, 0.2);
    expect(costOf(f, u)).toBeGreaterThan(0.2);
    at(g, f, 20);
    expect(f.retreatAt).toBeUndefined();
    at(g, f, 20 + reactMs(u));
    expect(u.runUntil).toBeUndefined();
  });

  it('is made under the life threshold by a member whose kit holds a ready root, in the same spot', () => {
    const { g, f, u } = start(1, { cls: 'Mage' });
    expect(u.kit?.some((r) => r.spell.name === 'Frost Nova')).toBe(true);
    // (The fight has not run: its first global cooldown is still on.)
    u.gcdUntil = 0;
    for (const x of liveFoes(f)) x.target = u.id;
    setShare(u, 0.2);
    expect(costOf(f, u)).toBeGreaterThan(0.2);
    at(g, f, 20);
    expect(f.retreatAt?.has('hero')).toBe(true);
  });

  it('is still made for the added foes by a member with no way to get away', () => {
    const { g, f, u } = start(1, { cls: 'Druide', level: LEVEL - 8 });
    for (const x of liveFoes(f)) x.target = u.id;
    at(g, f, 20);
    for (let i = 0; i < 20 && costOf(f, u) <= R.cost; i++) { const x = addFoe(f, LEVEL + 3); x.target = u.id; }
    expect(costOf(f, u)).toBeGreaterThan(R.cost);
    at(g, f, 20 + R.checkMs);
    expect(f.retreatAt?.has('hero')).toBe(true);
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

  it('says the slow that waited for the global cooldown, once', () => {
    const { g, f, u } = start(1, { cls: 'Mage' });
    for (const x of liveFoes(f)) x.hp = x.stats.hpMax = 1e6;
    setShare(u, 0.05);
    at(g, f, 20);
    u.gcdUntil = f.combat.now + 1_000;
    at(g, f, 20 + reactMs(u));
    const line = `Frost Nova ralentit ${liveFoes(f)[0].name}.`;
    expect(said(g)).not.toContain(line);
    for (const x of liveFoes(f)) x.stunnedUntil = 1e9;
    g.zone.phase = 'fight';
    for (let i = 0; i < 100; i++) g.advance(CONFIG.tickMs);
    expect(said(g).filter((l) => l === line)).toHaveLength(1);
  });

  it('says each slow once when two members break off with the combat log off', () => {
    const { g, f, u } = start(1, { cls: 'Mage', mate: true, mateCls: 'Mage' });
    const m = f.combat.party.find((p) => p.id === mateId(g.group[1]))!;
    const foe = liveFoes(f)[0];
    foe.hp = foe.stats.hpMax = 1e6;
    u.gcdUntil = m.gcdUntil = 0;
    setShare(m, 0.05);
    at(g, f, 20);
    at(g, f, 20 + reactMs(m));
    const line = `Frost Nova ralentit ${foe.name}.`;
    expect(said(g).filter((l) => l === line)).toHaveLength(1);
    setShare(u, 0.05);
    at(g, f, 20 + reactMs(m) + R.checkMs);
    at(g, f, 20 + reactMs(m) + R.checkMs + reactMs(u));
    expect(u.runUntil).toBeDefined();
    expect(said(g).filter((l) => l === line)).toHaveLength(1);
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

/** The fight's frames are played until the zone leaves the fight (the foes are held: nobody dies of the run). */
function playOut(g: Game): void {
  g.zone.phase = 'fight';
  for (let i = 0; i < 1000 && g.zone.phase === 'fight'; i++) g.advance(CONFIG.tickMs);
}
const still = (f: ZoneFight): void => { for (const x of liveFoes(f)) x.stunnedUntil = 1e9; };
/** The step being fought is a pack on the way, met at a spawn point. */
function onTheWay(g: Game, f: ZoneFight): OutingNode {
  const node: OutingNode = { kind: 'fight', met: true, point: 0 };
  g.zone.track = [node, { kind: 'fight' }];
  g.zone.outing = 0;
  f.obj = undefined as unknown as ZoneFight['obj'];
  return node;
}
const owned = (g: Game): string => {
  const p = g.player;
  return JSON.stringify([p.bag, p.questGot, p.questsDone, p.level, p.xp, p.gold, p.rareSeen, p.rares, p.rareBack, g.loot]);
};

describe('the end of a fight fled', () => {
  it('gives nothing, counts a retreat and goes around the pack', () => {
    const { g, f, u } = start(2);
    const node = onTheWay(g, f);
    still(f);
    const before = owned(g);
    f.combat.retreat(u, R.runMs);
    playOut(g);
    expect(f.combat.over).toBe('fled');
    expect(owned(g)).toBe(before);
    expect(node.failed).toBe(true);
    expect(statOf(g, 'retreats')).toBe(1);
    expect(statOf(g, 'kills')).toBe(0);
    expect(g.zone.outing).toBe(1);
    expect(g.group[0].hp).toBeGreaterThan(0);
    const events = g.takeEvents();
    expect(events.some((e) => e.type === 'retreat')).toBe(true);
    const lines = events.flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    expect(lines.some((l) => l.startsWith('Tu t’échappes : ') && l.endsWith('la poursuite.'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Tu contourneras '))).toBe(true);
  });

  it('passes a trip’s pack and goes on with the trip', () => {
    const { g, f, u } = start(2);
    onTheWay(g, f);
    g.zone.track = [];
    g.zone.travel = { to: ZONE, paused: 5, fight: { kind: 'fight', met: true, point: 3 } };
    still(f);
    f.combat.retreat(u, R.runMs);
    playOut(g);
    expect(g.zone.travel?.passed?.has(3)).toBe(true);
    expect(g.zone.phase).toBe('travel');
    expect(g.zone.outing).toBe(0);
  });

  it('keeps the life of a mate who got away when the hero falls, and is no wipe', () => {
    const { g, f, u } = start(2, { mate: true });
    onTheWay(g, f);
    const m = f.combat.party.find((p) => p.id === mateId(g.group[1]))!;
    for (const x of liveFoes(f)) {
      x.hp = x.stats.hpMax = 1e9;
      x.threat.set(u.id, 1e9);
      x.target = u.id;
    }
    u.hp = u.stats.hpMax = 1e9;
    m.hp = m.stats.hpMax = 1e9;
    f.combat.retreat(m, R.runMs);
    g.zone.phase = 'fight';
    for (let i = 0; i < 1000 && !m.left; i++) g.advance(CONFIG.tickMs);
    expect(m.left).toBe(true);
    u.hp = 1;
    playOut(g);
    expect(f.combat.over).toBe('fled');
    expect(g.group[0].hp).toBe(0);
    expect(g.group[1].hp).toBeGreaterThan(0);
    const lines = said(g);
    expect(lines).toContain('Ami s’échappe.');
    expect(lines).not.toContain('Le groupe a été vaincu.');
  });
});

describe('the cap of an outing', () => {
  const lostAfter = (deaths: number, retreats: number): boolean => {
    const { g } = start(1);
    const zd = g.zoneDef();
    g.zone.routeTrack = g.zone.track;
    for (let i = 0; i < deaths; i++) noteOutingDeath(g);
    for (let i = 0; i < retreats; i++) {
      g.time += CONFIG.zone.death.outingWindowMs / 20;
      noteOutingRetreat(g);
    }
    return !fightable(g, zd);
  };

  it('loses the zone at nine retreats in the window, not at eight', () => {
    expect(lostAfter(0, 8)).toBe(false);
    expect(lostAfter(0, 9)).toBe(true);
  });

  it('adds retreats to deaths', () => {
    expect(lostAfter(2, 2)).toBe(false);
    expect(lostAfter(2, 3)).toBe(true);
  });

  it('counts them the same outside a route', () => {
    const { g } = start(1);
    const zd = g.zoneDef();
    g.zone.routeTrack = null;
    for (let i = 0; i < 8; i++) noteOutingRetreat(g);
    expect(fightable(g, zd)).toBe(true);
    noteOutingRetreat(g);
    expect(fightable(g, zd)).toBe(false);
  });
});
