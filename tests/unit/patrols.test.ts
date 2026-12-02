import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dungeonById, validateContent } from '../../src/content/index.ts';
import type { Content, DungeonDef, PatrolDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, patrolsNear, startFight, type Run } from '../../src/sim/run.ts';

/* Real patrols (issue #37): the shared shape and its validation. */

const patrolFor = (d: DungeonDef): PatrolDef => {
  const pack = d.packs[0];
  const m = pack.mobs[0];
  return {
    name: 'Patroller',
    look: pack.look,
    level: pack.level,
    mobs: [{ id: m.id, loot: m.loot, n: 1 }],
    path: [
      { x: 10, y: 10, f: 0 },
      { x: 50, y: 40, f: 0 },
    ],
    near: [{ t: 'pack', ref: 0, yd: 4 }],
  };
};

const broken = (edit: (d: DungeonDef, p: PatrolDef) => void): string[] => {
  const c = cloneContent();
  const d = c.dungeons[0];
  const p = patrolFor(d);
  edit(d, p);
  d.patrols = [p];
  return validateContent(c);
};

describe('a dungeon patrol', () => {
  it('passes the validation when well formed', () => {
    expect(broken(() => {})).toEqual([]);
  });

  it('fails on a ref outside the packs, with its path', () => {
    const errs = broken((_d, p) => { p.near = [{ t: 'pack', ref: 9999, yd: 1 }]; });
    expect(errs.join('\n')).toMatch(/dungeons\[0\]\.patrols\[0\]\.near\[0\]\.ref/);
  });

  it('fails on a boss ref outside the bosses and a negative distance', () => {
    const errs = broken((d, p) => { p.near = [{ t: 'boss', ref: d.bosses.length, yd: -1 }]; }).join('\n');
    expect(errs).toMatch(/near\[0\]\.ref/);
    expect(errs).toMatch(/near\[0\]\.yd/);
  });

  it('fails on a one-point path', () => {
    expect(broken((_d, p) => { p.path = [p.path[0]]; }).join('\n')).toMatch(/dungeons\[0\]\.patrols\[0\]\.path/);
  });

  it('fails on a path point off the layout floors', () => {
    expect(broken((_d, p) => { p.path[1].f = 99; }).join('\n')).toMatch(/patrols\[0\]\.path\[1\]/);
  });

  it('fails on an unknown creature', () => {
    expect(broken((_d, p) => { p.mobs[0].id = 'no-such-creature'; }).join('\n')).toMatch(/patrols\[0\]\.mobs\[0\]\.id/);
  });
});

describe('the patrol reach', () => {
  it('is in yards, inside the import scan', () => {
    expect(CONFIG.dungeon.incidents.patrol.reach).toBe(10);
  });
});

/* The sim plays a real patrol (issue #37, step 4): drawn on a fight within reach, joined at afterMs as its own creatures, gone for the run. */

const MIN = 60_000;
const DEADMINES = 'dungeon:36';

/** A level-18 group of five, no traits, in a run of the Deadmines of `content` (whose `patrols` the test sets before). */
function groupOf(content: Content, seed: number): { g: Game; r: Run } {
  const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls: 'Paladin' as const, role: 'dps' as const, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps') };
  const g = new Game({ content, seed, save });
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  for (const m of mates) {
    m.traits = [];
    m.level = 18;
  }
  g.run = createRun(g, dungeonById(content, DEADMINES), 777 + seed, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

/** A content whose Deadmines holds one patrol of two kinds near its first pack and boss. */
function withPatrol(): { content: Content; def: PatrolDef } {
  const content = cloneContent();
  const d = dungeonById(content, DEADMINES);
  const first = d.layout.route.find((n) => n.t === 'pack')!;
  const boss = d.layout.route.find((n) => n.t === 'boss')!;
  const a = d.packs[0].mobs[0];
  const b = d.packs.find((p) => p.mobs[0].id !== a.id)?.mobs[0] ?? a;
  const def: PatrolDef = {
    name: 'Patrol',
    look: d.packs[0].look,
    level: 20,
    mobs: [{ id: a.id, loot: a.loot, n: 2 }, { id: b.id, loot: b.loot, n: 1 }],
    path: [{ x: 10, y: 10, f: 0 }, { x: 50, y: 40, f: 0 }],
    near: [{ t: 'pack', ref: first.ref!, yd: 4 }, { t: 'boss', ref: boss.ref!, yd: 25 }],
  };
  d.patrols = [def];
  return { content, def };
}

const until = (g: Game, done: () => boolean, max = 60 * MIN): void => {
  for (let t = 0; t < max && !done(); t += CONFIG.tickMs) g.step();
};

/** Plans the patrol on the run's first pack and starts the route at it. */
function plan(r: Run): number {
  const at = r.map.route.findIndex((n) => n.t === 'pack');
  r.incidents = [{ at, inc: 'patrol', played: false, patrol: 0 }];
  r.i = at - 1;
  r.mode = 'move';
  return at;
}

describe('a real patrol in a run', () => {
  it('joins at afterMs as its own creatures at its own level, named in the chat', () => {
    const { content, def } = withPatrol();
    const { g, r } = groupOf(content, 1);
    plan(r);
    until(g, () => r.mode === 'fight');
    const f = r.fight!;
    expect(f.inc).toBe('patrol');
    expect(f.patrol).toBe(0);
    const pulled = f.foeIds.length;
    for (const id of f.foeIds) {
      const u = f.combat.units.get(id)!;
      u.base.hpMax = u.stats.hpMax = u.hp = 1e7;
    }
    g.takeEvents();
    until(g, () => f.t > CONFIG.dungeon.incidents.patrol.afterMs - 200);
    expect(f.foeIds).toHaveLength(pulled);
    until(g, () => f.t > CONFIG.dungeon.incidents.patrol.afterMs + 200);
    expect(f.foeIds).toHaveLength(pulled + 3);
    expect(f.patrolIn).toEqual(f.foeIds.slice(pulled));
    expect(f.patrolIn.map((id) => f.combat.units.get(id)!.creature!.id)).toEqual([def.mobs[0].id, def.mobs[0].id, def.mobs[1].id]);
    expect(f.combat.units.get(f.patrolIn[0])!.level).toBe(def.level);
    expect(f.patrolAt).toBeNull();
    expect(r.patrolsGone.has(0)).toBe(true);
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    expect(lines.some((l) => l.startsWith('Une patrouille rejoint le combat : ') && l.includes('2 × '))).toBe(true);
  });

  it('is not added again by a retry after a wipe, and is never drawn on a second fight', () => {
    const { content } = withPatrol();
    const { g, r } = groupOf(content, 2);
    const at = plan(r);
    until(g, () => r.mode === 'fight');
    const f = r.fight!;
    for (const id of f.foeIds) {
      const u = f.combat.units.get(id)!;
      u.base.hpMax = u.stats.hpMax = u.hp = 1e7;
    }
    until(g, () => f.patrolIn.length > 0);
    // A second slot on the boss, near the same patrol: it has joined, so the slot finds no patrol and plays nothing.
    const boss = r.map.route.findIndex((n) => n.t === 'boss');
    expect(r.patrolsGone.has(0)).toBe(true);
    expect(patrolsNear(r, boss)).toEqual([]);
    expect(patrolsNear(r, at)).toEqual([]);
    r.incidents.push({ at: boss, inc: 'patrol', played: false, patrol: 0 });
    // A retry of the first fight (after a wipe) plays no slot: nothing joins again.
    r.att = 1;
    r.i = at;
    startFight(g, r.map.route[at]);
    expect(r.fight!.inc).toBeNull();
    expect(r.fight!.patrolIn).toEqual([]);
    r.att = 0;
    r.i = boss;
    startFight(g, r.map.route[boss]);
    expect(r.fight!.inc === 'patrol').toBe(false);
    expect(r.fight!.patrolIn).toEqual([]);
  });

  it('is planned only on a fight within reach of its path', () => {
    const { content } = withPatrol();
    const { r } = groupOf(content, 3);
    const first = r.map.route.findIndex((n) => n.t === 'pack');
    expect(patrolsNear(r, first)).toEqual([0]);
    const reach = CONFIG.dungeon.incidents.patrol.reach;
    const boss = r.map.route.findIndex((n) => n.t === 'boss');
    // The boss is 25 yd from it: out of the reach of 10.
    expect(reach).toBeLessThan(25);
    expect(patrolsNear(r, boss)).toEqual([]);
    expect(patrolsNear(r, first, new Set([0]))).toEqual([]);
  });

  it('a dungeon with no patrols never plans one, and a group with no trait gets its slots as a disconnection on a boss', () => {
    let seen = 0;
    // (The real Deadmines have 25 patrols since the re-import of 2026-12-02: the copy has none.)
    const content = cloneContent();
    dungeonById(content, DEADMINES).patrols = [];
    for (let seed = 0; seed < 120; seed++) {
      const { r } = groupOf(content, seed);
      for (const x of r.incidents) {
        seen++;
        expect(x.inc).toBe('dc');
        expect(r.map.route[x.at].t).toBe('boss');
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('plans a patrol only at a fight near it, with its patroller, once', () => {
    const { content } = withPatrol();
    let patrols = 0;
    for (let seed = 0; seed < 200; seed++) {
      const { r } = groupOf(content, seed);
      const ps = r.incidents.filter((x) => x.inc === 'patrol');
      patrols += ps.length;
      expect(ps.length).toBeLessThanOrEqual(1);
      for (const x of ps) {
        expect(x.patrol).toBe(0);
        expect(patrolsNear(r, x.at)).toEqual([0]);
      }
    }
    expect(patrols).toBeGreaterThan(0);
  });
});

/* A joined patrol pays like a pulled creature (step 5). */

/** Plays the planned patrol's fight: the foes hold until `joinFirst` has joined the patrol (or not), then fall at once; returns the run's XP and kills. */
function playOut(content: Content, seed: number, patrol: boolean, joinFirst: boolean, skinning?: number): { xp: number; kills: number; joined: number; lines: string[] } {
  const { g, r } = groupOf(content, seed);
  if (skinning) g.player.professions.skinning = { skill: skinning, max: 300 };
  const at = plan(r);
  if (!patrol) r.incidents = [];
  until(g, () => r.mode === 'fight');
  const f = r.fight!;
  const weak = () => {
    for (const id of f.foeIds) {
      const u = f.combat.units.get(id)!;
      u.base.hpMax = u.stats.hpMax = u.hp = 1;
    }
  };
  if (joinFirst) {
    for (const id of f.foeIds) {
      const u = f.combat.units.get(id)!;
      u.base.hpMax = u.stats.hpMax = u.hp = 1e7;
    }
    until(g, () => f.patrolIn.length > 0 || r.mode !== 'fight');
  }
  const joined = f.patrolIn.length;
  const before = g.player.stats.kills ?? 0;
  const xp0 = r.xp;
  const start = r.i;
  g.takeEvents();
  weak();
  until(g, () => r.mode !== 'fight' || r.i !== start);
  expect(at).toBe(start);
  const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
  return { xp: r.xp - xp0, kills: (g.player.stats.kills ?? 0) - before, joined, lines };
}

describe('a joined patrol pays', () => {
  it('its XP and kills on top of the pull, and nothing when the fight is won before the join', () => {
    const { content, def } = withPatrol();
    const base = playOut(content, 5, false, false);
    const joined = playOut(content, 5, true, true);
    const early = playOut(content, 5, true, false);
    expect(joined.joined).toBe(3);
    expect(joined.xp).toBeGreaterThan(base.xp);
    expect(joined.kills).toBe(base.kills + def.mobs.reduce((s, m) => s + m.n, 0));
    expect(early.joined).toBe(0);
    expect(early.xp).toBe(base.xp);
    expect(early.kills).toBe(base.kills);
  });
});

describe('a joined patrol skins at its own level', () => {
  it('gates its skins on the patrol\'s level, not the pack\'s', () => {
    const { content, def } = withPatrol();
    def.level = 60;
    def.mobs[0].skin = 'skin:test';
    const low = playOut(content, 5, true, true, 100);
    expect(low.lines.some((l) => l.includes('pour dépecer') && l.includes('(300)'))).toBe(true);
    expect(low.lines.some((l) => l.includes('pour dépecer') && l.includes('(80)'))).toBe(false);
    const { content: c2, def: d2 } = withPatrol();
    d2.level = 20;
    d2.mobs[0].skin = 'skin:test';
    const ok = playOut(c2, 5, true, true, 300);
    expect(ok.lines.some((l) => l.includes('pour dépecer'))).toBe(false);
  });

  it('keeps the pack\'s own skins at the pack\'s level', () => {
    // The pack also has a skin (its requirement, near 100, is cleared by a skill of 150): only the level-60 patrol's skin asks for 300, once.
    const { content, def } = withPatrol();
    def.level = 60;
    def.mobs[0].skin = 'skin:test';
    const d = dungeonById(content, DEADMINES);
    for (const p of d.packs) for (const m of p.mobs) m.skin = 'skin:test';
    const res = playOut(content, 5, true, true, 150);
    const asks = res.lines.filter((l) => l.includes('pour dépecer'));
    expect(asks).toHaveLength(1);
    expect(asks[0]).toContain('(300)');
    // The pack's corpses are skinned (the old single gate of 300 refused the whole list and skinned nothing).
    expect(res.lines.some((l) => l.includes('Tu dépèces'))).toBe(true);
  });
});

describe('a joined patrol rolls its own loot', () => {
  /** The table reads of a played fight, per patrol kind, with each kind's n set (a table is also read once outside the rolls: only the difference between two runs counts). */
  const reads = (ns: [number, number]): [number, number] => {
    const { content, def } = withPatrol();
    const hits: Record<string, number> = { 'test:a': 0, 'test:b': 0 };
    [0, 1].forEach((k) => {
      const id = k ? 'test:b' : 'test:a';
      def.mobs[k].loot = id;
      def.mobs[k].n = ns[k];
      content.lootTables[id] = { get rows() { hits[id]++; return []; } } as unknown as (typeof content.lootTables)[string];
    });
    playOut(content, 5, true, true);
    return [hits['test:a'], hits['test:b']];
  };

  it('one table roll per creature, each kind n times', () => {
    const one = reads([1, 1]);
    const more = reads([4, 3]);
    expect(more[0] - one[0]).toBe(3);
    expect(more[1] - one[1]).toBe(2);
  });
});

describe('an incident slot whose kind no longer fits', () => {
  const planGear = (r: Run): void => {
    const at = r.map.route.findIndex((n) => n.t === 'pack');
    r.incidents = [{ at, inc: 'gear', played: false }];
    r.i = at - 1;
    r.mode = 'move';
  };

  it('can redraw a patrol near its path', () => {
    const { content } = withPatrol();
    const kinds = new Set<string | null>();
    for (let seed = 0; seed < 40; seed++) {
      const { g, r } = groupOf(content, seed);
      planGear(r);
      until(g, () => r.mode === 'fight');
      kinds.add(r.fight!.inc ?? null);
    }
    expect(kinds.has('patrol')).toBe(true);
  });

  it('leaves no played slot behind when nothing fits', () => {
    const content = cloneContent();
    dungeonById(content, DEADMINES).patrols = []; // (the real Deadmines' patrols would fit)
    const { g, r } = groupOf(content, 3);
    for (const m of r.mates) m.traits = [];
    planGear(r);
    r.mates = r.mates.filter((m) => m.me);
    until(g, () => r.mode === 'fight');
    expect(r.incidents.filter((x) => x.played)).toEqual([]);
  });
});
