import { describe, expect, it } from 'vitest';
import type { CreatureDef } from '../../src/content/types.ts';
import { creatureUnit, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { mate } from './helpers/combat.ts';
import { boss, fightIn, inert } from './helpers/area.ts';
import { CONTENT, dj, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { creatureOf, dungeonById } from '../../src/content/index.ts';
import type { PackDef } from '../../src/content/types.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, startFight } from '../../src/sim/run.ts';
import { Game } from '../../src/sim/game.ts';

/*
 * The fleeing monster (issue #10): chased for escapeMs, then off screen (`away`, unhittable) until its run ends, and a roll on its own
 * branch stream of 0, 1 or 2 reinforcements of its kind when it comes back (fight.ts onFleeOut, onFleeEnd). A rare comes back alone.
 */

const CR = CONFIG.combat.creature;
const warrior = () => inert(mate('Guerrier', 60, 'tank', 'Tank'));

const fleer = (over: Partial<CreatureDef> = {}, id = 'boss'): Unit => boss(null, { hp: [1e6, 1e6], dmg: [5, 5], flee: 50, ...over }, id);
/** A blow on the creature for this share of its life (the hook every hp loss goes through). */
const hitFor = (f: Fight, by: Unit, b: Unit, pct: number): void =>
  (f as unknown as { strike(...a: unknown[]): void }).strike(by, b, (b.stats.hpMax * pct) / 100, 'physical', 0, 'hit', true, false);
const recs = (f: Fight, kind: string) => f.log.filter((r) => r.kind === kind);

/** A fight where the fleer is hit to under its threshold at once, then played to `ms`. */
function fled(seed: number, over: Partial<CreatureDef> = {}, ms = CR.fleeMs + 1000, extra: Parameters<typeof fightIn>[4] = {}) {
  const b = fleer(over);
  const tank = warrior();
  const f = fightIn(CONTENT, [tank], [b], seed, extra);
  f.advance(10);
  hitFor(f, tank, b, 55);
  f.advance(ms);
  return { f, b, tank };
}

describe('the flee window and the roll', () => {
  it('(a) a fleer killed inside the window never escapes and brings nothing', () => {
    const b = fleer();
    const tank = warrior();
    const f = fightIn(CONTENT, [tank], [b], 3);
    f.advance(10);
    hitFor(f, tank, b, 55);
    f.advance(CR.escapeMs - 500);
    hitFor(f, tank, b, 100);
    f.advance(CR.fleeMs + 1000);
    expect(b.alive).toBe(false);
    expect(b.escaped).toBeUndefined();
    expect(recs(f, 'reinforce')).toEqual([]);
  });

  it('(b) a fleer alive at escapeMs is away and unhittable until its run ends, then back', () => {
    const b = fleer();
    const tank = warrior();
    const f = fightIn(CONTENT, [tank], [b], 3);
    f.advance(10);
    hitFor(f, tank, b, 55);
    const t0 = recs(f, 'flee')[0].t;
    f.advance(t0 + CR.escapeMs + 10);
    expect(b.away).toBe(true);
    expect(b.escaped).toBe(true);
    const hp = b.hp;
    f.advance(t0 + CR.fleeMs - 10);
    expect(b.away).toBe(true);
    expect(b.hp).toBe(hp);
    f.advance(t0 + CR.fleeMs + 10);
    expect(b.away).toBe(false);
    expect(b.alive).toBe(true);
  });

  it('(c) a rare never gets a reinforce record', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { f, b } = fled(seed, { rank: 'rare' });
      expect(b.escaped).toBe(true);
      expect(recs(f, 'reinforce')).toEqual([]);
    }
  });

  it('(d) over 300 seeds the roll is near 50 / 35 / 15, and the hook gets the same n', () => {
    const got = [0, 0, 0];
    for (let seed = 1; seed <= 300; seed++) {
      const seen: number[] = [];
      const { f, b } = fled(seed, {}, CR.fleeMs + 1000, { onReinforce: (_u, n) => seen.push(n) });
      const n = b.reinforce ?? -1;
      expect(n).toBeGreaterThanOrEqual(0);
      got[n]++;
      expect(seen).toEqual(n > 0 ? [n] : []);
      expect(recs(f, 'reinforce').map((r) => r.amount)).toEqual(n > 0 ? [n] : []);
    }
    CR.reinforce.forEach((w, i) => expect(Math.abs((got[i] / 300) * 100 - w)).toBeLessThan(6));
  });

  it('(e) the same seed gives the same records twice', () => {
    const a = fled(11).f.log;
    const b = fled(11).f.log;
    expect(b).toEqual(a);
  });

  it('(f) a fight where nothing flees draws what it drew before the knobs', () => {
    const play = () => {
      const b = fleer({ flee: undefined });
      const f = fightIn(CONTENT, [warrior()], [b], 5);
      f.advance(10);
      hitFor(f, f.party[0], b, 90);
      f.advance(20_000);
      return f.log;
    };
    const base = play();
    const was = { e: CR.escapeMs, r: [...CR.reinforce] as [number, number, number] };
    try {
      (CR as unknown as { escapeMs: number }).escapeMs = 1;
      (CR as unknown as { reinforce: number[] }).reinforce = [0, 0, 100];
      expect(play()).toEqual(base);
    } finally {
      (CR as unknown as { escapeMs: number }).escapeMs = was.e;
      (CR as unknown as { reinforce: number[] }).reinforce = was.r;
    }
  });

  it('(g) forced to two each, a chain of fleers still ends, two foes more per escape', () => {
    const was = [...CR.reinforce] as [number, number, number];
    (CR as unknown as { reinforce: number[] }).reinforce = [0, 0, 100];
    try {
      const hero = mate('Guerrier', 60, 'dps', 'Hero');
      const kind = Object.values(CONTENT.creatures).find((c) => c.flee !== undefined && c.rank === 'normal' && c.hp[1] > 20 && c.hp[1] < 400 && c.dmg[1] > 0);
      if (!kind) throw new Error('no fleeing creature');
      const level = kind.level[0];
      const first = creatureUnit(CONTENT, kind, level, { id: 'foe0', name: kind.name });
      let made = 1;
      const f = fightIn(CONTENT, [hero], [first], 7, {
        onReinforce: (fl, n) => {
          for (let k = 0; k < n; k++) f.addFoe(creatureUnit(CONTENT, kind, fl.level, { id: `foe${made++}`, name: kind.name }));
        },
      });
      const out = f.run();
      expect(['win', 'wipe', 'timeout']).toContain(out);
      expect(f.now).toBeLessThanOrEqual(CONFIG.combat.maxMs + 1000);
      expect(made - 1).toBe(recs(f, 'reinforce').reduce((s, r) => s + (r.amount ?? 0), 0));
      expect(f.foes.length).toBe(made);
    } finally {
      (CR as unknown as { reinforce: number[] }).reinforce = was;
    }
  });
});

describe('the zone counts the reinforcements', () => {
  it('a fleer that comes back with one more adds it to the kills, the quest count and the chat', () => {
    const CR2 = CONFIG.combat.creature as unknown as { escapeMs: number; reinforce: number[] };
    const old = { escapeMs: CR2.escapeMs, reinforce: CR2.reinforce };
    CR2.escapeMs = 0;
    CR2.reinforce = [0, 100, 0];
    // Only a won fight counts its reinforcements: the hero stands and fights (no retreat, #573).
    const RT = CONFIG.zone.retreat as unknown as { life: number; cost: number };
    const stand = { life: RT.life, cost: RT.cost };
    RT.life = 0;
    RT.cost = Infinity;
    try {
      let seen = false;
      for (let seed = 1; seed < 60 && !seen; seed++) {
        const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 6, equipment: dollOf(CONTENT, 'Guerrier', 6, 'blue') } });
        g.settings.invitePolicy = 'none';
        g.takeEvents();
        let guard = 0;
        let fought: { mobs: number; lines: string[]; kills: number } | null = null;
        for (let t = 0; t < 8 * 60_000 && !fought; t += CONFIG.tickMs) {
          g.step();
          const zf = g.zone.fight;
          if (!zf || !zf.mob || !creatureOf(CONTENT, zf.mob.id).flee) continue;
          const before = g.player.stats.kills ?? 0;
          const task = g.zone.task;
          const got0 = task ? [...task.got] : [];
          const lines: string[] = [];
          while (g.zone.fight === zf && guard++ < 100_000) {
            g.step();
            for (const e of g.takeEvents()) if (e.type === 'chat') lines.push(e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''));
          }
          fought = { mobs: zf.mobs, lines, kills: (g.player.stats.kills ?? 0) - before };
          // (Not guaranteed to run: only when the fought kind is a kill goal of the quest in hand.) The quest in hand counts the same `mobs`, the reinforcement included (a kill goal on this kind, capped at its count).
          if (task) {
            const id = zf.mob.id;
            task.plan.goals.forEach((goal, i) => {
              if (goal.kind !== 'kill' || !(goal.target === id || goal.credit?.includes(id))) return;
              const was = got0[i] ?? 0;
              if (was < goal.count) {
                expect(task.got[i]).toBe(Math.min(goal.count, was + zf.mobs));
              }
            });
          }
          // (A hero who dies in the fight kills none of it: only a won fight counts its reinforcements in the kills.)
          if (!zf.combat.log.some((r) => r.kind === 'reinforce') || lines.some((l) => l.startsWith('Tu es mort'))) fought = null;
        }
        if (!fought) continue;
        seen = true;
        expect(fought.lines.some((l) => l.includes('revient avec du renfort (1)'))).toBe(true);
        expect(fought.kills).toBe(fought.mobs);
        expect(fought.mobs).toBeGreaterThan(1);
      }
      expect(seen).toBe(true);
    } finally {
      CR2.escapeMs = old.escapeMs;
      CR2.reinforce = old.reinforce;
      Object.assign(RT, stand);
    }
  });
});

describe('the dungeon counts the reinforcements', () => {
  /** A Deadmines run (level-18 paladin group), its first pack pulled, its first foe a fleer that is hit to its flee threshold at once. */
  function pulled(seed: number) {
    const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls: 'Paladin' as const, role: 'dps' as const, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps') };
    const g = new Game({ content: CONTENT, seed, save });
    const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
    for (const m of mates) {
      m.traits = [];
      m.level = 18;
    }
    g.run = createRun(g, dungeonById(CONTENT, dj('dungeon:36').id), 777 + seed, mates, false);
    g.run.incidents = [];
    g.mode = 'dungeon';
    const r = g.run;
    startFight(g, r.map.route.find((n) => n.t === 'pack' && (n.def as PackDef).mobs.reduce((s, m) => s + m.n, 0) >= 4)!);
    const f = r.fight!;
    const first = f.combat.units.get(f.foeIds[0])!;
    first.creature = { ...first.creature!, flee: 90 };
    first.base.hpMax = first.stats.hpMax = first.hp = 1e7;
    first.hp = first.stats.hpMax * 0.5;
    return { g, r, f };
  }

  const forced = <T>(escapeMs: number, reinforce: number[], run: () => T): T => {
    const C = CONFIG.combat.creature as unknown as { escapeMs: number; reinforce: number[] };
    const old = { escapeMs: C.escapeMs, reinforce: C.reinforce };
    C.escapeMs = escapeMs;
    C.reinforce = reinforce;
    try {
      return run();
    } finally {
      C.escapeMs = old.escapeMs;
      C.reinforce = old.reinforce;
    }
  };

  it('a fleer that comes back with one more adds one id to the fight’s foes, registers its name and the chat says it', () => {
    forced(0, [0, 100, 0], () => {
      const { g, r, f } = pulled(3);
      const packSize = f.foeIds.length;
      const lines: string[] = [];
      for (let t = 0; t < 30_000 && f.foeIds.length === packSize && r.fight === f; t += CONFIG.tickMs) {
        g.step();
        for (const e of g.takeEvents()) if (e.type === 'chat') lines.push(e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''));
      }
      expect(f.foeIds).toHaveLength(packSize + 1);
      const added = f.foeIds[packSize];
      expect(f.combat.units.get(added)!.creature!.id).toBe(f.combat.units.get(f.foeIds[0])!.creature!.id);
      expect(g.combat.names.get(added)).toBeTruthy();
      expect(lines.some((l) => l.includes('revient avec du renfort (1)'))).toBe(true);
    });
  });

  it('the same seed with the defaults gives the same fight twice', () => {
    const play = () => {
      const { g, r, f } = pulled(5);
      for (let t = 0; t < 40_000 && r.fight === f; t += CONFIG.tickMs) g.step();
      return JSON.stringify([f.foeIds, f.combat.log.filter((x) => x.kind === 'reinforce').length, f.combat.now]);
    };
    expect(play()).toBe(play());
  });
});

describe('the scene: a fleer leaves the screen in escapeMs', () => {
  it('is past the right edge at escapeMs at both view widths, and not before', async () => {
    const { fleeShift, fleeOutShift } = await import('../../src/render/combat.ts');
    for (const view of [384, 504]) {
      const spot = view - 100;
      const out = fleeOutShift(spot, view);
      expect(spot + fleeShift(0, out, CR.escapeMs, CR.escapeMs)).toBeGreaterThan(view);
      expect(spot + fleeShift(0, out, CR.escapeMs / 2, CR.escapeMs)).toBeLessThan(view);
      expect(fleeShift(0, out, CR.escapeMs * 3, CR.escapeMs)).toBe(out);
    }
  });
});

describe('the scene: a retreating member leaves by the left edge', () => {
  it('goes from where it stood to past the left edge in exactly the run, at both view widths', async () => {
    const { retreatShift, RETREAT_OUT_X } = await import('../../src/render/combat.ts');
    const ms = CONFIG.zone.retreat.runMs;
    for (const spot of [168, 250]) {
      expect(retreatShift(spot, RETREAT_OUT_X, 0, ms)).toBe(spot);
      expect(retreatShift(spot, RETREAT_OUT_X, ms / 2, ms)).toBeGreaterThan(0);
      expect(retreatShift(spot, RETREAT_OUT_X, ms / 2, ms)).toBeLessThan(spot);
      expect(retreatShift(spot, RETREAT_OUT_X, ms, ms)).toBeLessThan(0);
      expect(retreatShift(spot, RETREAT_OUT_X, ms * 3, ms)).toBe(RETREAT_OUT_X);
    }
  });

  it('reads the run from the fight’s units: under way, over once left, none otherwise, a pet with its owner', async () => {
    const { retreatProgress } = await import('../../src/render/combat.ts');
    const ms = CONFIG.zone.retreat.runMs;
    const units = new Map<string, object>([
      ['runs', { side: 'party', runUntil: 1000 + ms }],
      ['stays', { side: 'party' }],
      ['gone', { side: 'party', left: true }],
      ['pet', { side: 'party', kind: 'pet', owner: 'runs' }],
      ['foe', { side: 'foe' }],
    ]);
    const fight = { units } as unknown as Parameters<typeof retreatProgress>[0];
    expect(retreatProgress(fight, 'runs', 1000)).toBe(0);
    expect(retreatProgress(fight, 'runs', 1000 + ms / 2)).toBeCloseTo(0.5, 9);
    expect(retreatProgress(fight, 'pet', 1000 + ms / 2)).toBeCloseTo(0.5, 9);
    expect(retreatProgress(fight, 'runs', 1000 + ms * 2)).toBe(1);
    expect(retreatProgress(fight, 'gone', 0)).toBe(1);
    expect(retreatProgress(fight, 'stays', 1000)).toBe(-1);
    expect(retreatProgress(fight, 'foe', 1000)).toBe(-1);
    expect(retreatProgress(fight, 'nobody', 1000)).toBe(-1);
  });
});

describe('the scene: an elite fight with reinforcements', () => {
  it('gives every foe a spot, the elite keeping the middle one', async () => {
    const { foeSpots } = await import('../../src/render/road-pack.ts');
    const alone = foeSpots(100, { elite: true, mobs: 1 });
    const three = foeSpots(100, { elite: true, mobs: 3 });
    expect(alone).toHaveLength(1);
    expect(three).toHaveLength(3);
    expect(three[0]).toEqual(alone[0]);
    expect(new Set(three.map((s) => s.join(','))).size).toBe(3);
  });
});
