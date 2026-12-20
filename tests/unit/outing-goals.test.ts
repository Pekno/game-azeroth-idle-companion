import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { beginCatchUp, catchUp, endCatchUp, playCatchUp } from '../../src/sim/offline.ts';
import { homeWorn } from '../../src/sim/zone/travel.ts';
import { goalLines } from '../../src/sim/zone/goal.ts';
import { startInn } from '../../src/sim/zone/inn.ts';
import { goalMet, routeStops } from '../../src/sim/zone/stops.ts';
import { markStep, nextStep } from '../../src/sim/zone/step.ts';
import { setRareDown } from '../../src/sim/rares.ts';
import { autopilot, simulate } from '../../src/sim/headless.ts';
import { gatherUse } from '../../src/sim/zone/cast.ts';
import { gathererFor } from '../../src/sim/professions.ts';
import { game } from './helpers/content.ts';
import { xpTotal } from '../../src/sim/zone/summary.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import type { NodeDef } from '../../src/content/types.ts';
import type { Game } from '../../src/sim/game.ts';

const R = CONFIG.zone.route;
const ZONE = 'zone:12';
const RARE = 'npc:61@12';
const hero = (seed: number, level = 10): Game => {
  const g = game(seed, { level, zone: ZONE, professions: { mining: { skill: 50, max: 75 } } });
  return g;
};
const rest = (g: Game) => g.zone.track.slice(g.zone.outing);

describe('the outing goals in the sim', () => {
  it('Chasser: grind fights on the target’s camp, or the best one, extended when the last is reached', () => {
    const g = hero(1);
    const best = routeStops(g);
    expect(best.length).toBeGreaterThan(0);
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'hunt' } });
    const stops = routeStops(g);
    expect(stops).toHaveLength(R.grindPulls);
    expect(stops.every((n) => n.kind === 'fight' && n.grind && n.at)).toBe(true);
    const mob = stops[0].mob!;
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'hunt', target: mob.id } });
    expect(routeStops(g).every((n) => n.mob === mob)).toBe(true);
    // The track's last stop reached: the route is extended, the outing does not end (a hunt never ends by itself).
    g.zone.track.forEach((n) => (n.done = true));
    g.zone.outing = g.zone.track.length;
    markStep(g);
    expect(rest(g).length).toBeGreaterThan(0);
    expect(goalMet(g)).toBe(false);
  });

  it('Récolter: node stops at the material’s points, until the count is gathered', () => {
    const g = hero(2);
    const lines = goalLines(g);
    expect(lines.gather.length).toBeGreaterThan(0);
    const target = lines.gather[0].target;
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'gather', target, count: 3 } });
    const stops = routeStops(g);
    expect(stops).toHaveLength(3);
    expect(stops.every((n) => n.kind === 'node' && n.goal && n.at && n.node!.id === target)).toBe(true);
    expect(new Set(stops.map((n) => n.point)).size).toBe(3);
    expect(goalMet(g)).toBe(false);
    g.zone.gathered = 3;
    expect(goalMet(g)).toBe(true);
    expect(routeStops(g)).toEqual([]);
  });

  it('Récolter counts the items of the goal’s node: the target alone, or with none the route’s own goal stops', () => {
    const g = hero(2);
    const nodes = g.zoneDef().nodes;
    const target = goalLines(g).gather[0].target!;
    const def = nodes.find((n) => n.id === target)!;
    const play = (d: NodeDef, n: number): number => {
      const gt = { prof: d.prof, who: gathererFor(g, d.prof, d.skill)!, req: d.skill, left: 99, pickup: [], node: d, name: d.name, src: 'node' as const, loot: d.loot, uses: 0 };
      const before = g.zone.gathered;
      for (let i = 0; i < n; i++) gatherUse(g, { line: null, spell: 0, ms: 0, why: 'gather', from: 0, gather: gt } as never, gt);
      return g.zone.gathered - before;
    };
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'gather', target, count: 99 } });
    expect(play(def, 20)).toBeGreaterThanOrEqual(20);
    // Another node than the target: nothing counted.
    const other = nodes.find((n) => n.id !== target && gathererFor(g, n.prof, n.skill));
    if (other) expect(play(other, 10)).toBe(0);
    // No target: counted only while the node under way is one of the goal's stops.
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'gather', count: 99 } });
    g.zone.track = [{ kind: 'node', node: def } as never];
    g.zone.outing = 0;
    expect(play(def, 10)).toBe(0);
    g.zone.track = [{ kind: 'node', node: def, goal: true } as never];
    expect(play(def, 10)).toBeGreaterThanOrEqual(10);
  });

  it('Traquer: one rare stop at its spot, and the goal is met once it is passed', () => {
    const g = hero(3);
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'track', target: RARE } });
    const stops = routeStops(g);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({ kind: 'rare', goal: true });
    expect(stops[0].mob!.id).toBe(RARE);
    expect(stops[0].at).toBeTruthy();
    expect(goalMet(g)).toBe(false);
    g.zone.goalPassed = true;
    expect(goalMet(g)).toBe(true);
    expect(routeStops(g)).toEqual([]);
  });

  it('Traquer: a rare that is not up is waited for trackWaitMs, then the goal ends', () => {
    const g = hero(4);
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'track', target: RARE } });
    g.zone.track = g.zone.routeTrack = routeStops(g);
    g.zone.outing = 0;
    setRareDown(g.player, RARE, 3_600_000);
    nextStep(g);
    expect(g.zone.waitSince).not.toBeNull();
    expect(g.zone.outing).toBe(0);
    g.zone.waitSince = g.time - R.trackWaitMs;
    nextStep(g);
    expect(g.zone.outing).toBe(1);
    expect(goalMet(g) || g.zone.phase === 'inn' || g.zone.goalPassed).toBe(true);
  });

  it('a goal set mid-outing changes only what follows the node under way', () => {
    const g = hero(5);
    const before = g.zone.track.slice(0, g.zone.outing + 1);
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'hunt' } });
    expect(g.zone.track.slice(0, g.zone.outing + 1)).toEqual(before);
    expect(rest(g).slice(1).every((n) => n.grind || n.met || n.kind !== 'quest')).toBe(true);
    expect(g.player.outingGoal.kind).toBe('hunt');
    // An unknown kind is refused.
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'dance' } as never });
    expect(g.player.outingGoal.kind).toBe('hunt');
  });

  it('wornBelow: 25 % by default, 0 is off, the nearest option otherwise', () => {
    const g = game(6, { level: 26 });
    g.player.gold = 10_000;
    g.player.autoEquip = false;
    g.player.equipment.chest = { name: 'Plastron d’essai', quality: 'green', kind: 'chest', slot: 'chest', use: [g.hero.clsName as never], level: 1, price: 2000, armor: 100, stats: [], maxDur: 100, dcost: 23 } as never;
    const worn = (dur: number) => {
      g.player.equipment.chest!.dur = dur;
    };
    expect(g.player.wornBelow).toBe(0.25);
    worn(20);
    expect(homeWorn(g)).toBe(true);
    worn(30);
    expect(homeWorn(g)).toBe(false);
    g.dispatch({ type: 'setWornBelow', v: 0.4 });
    expect(homeWorn(g)).toBe(true);
    g.dispatch({ type: 'setWornBelow', v: 0 });
    worn(1);
    expect(homeWorn(g)).toBe(false);
    g.dispatch({ type: 'setWornBelow', v: 0.12 });
    expect(g.player.wornBelow).toBe(0.1);
  });

  it('the offline catch-up plays Quêtes and gives the player’s goal back', () => {
    const g = hero(7, 12);
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'hunt' } });
    const run = beginCatchUp(g, 3_600_000)!;
    expect(g.player.outingGoal.kind).toBe('quests');
    playCatchUp(run);
    endCatchUp(run);
    expect(g.player.outingGoal).toEqual({ kind: 'hunt' });
  });

  it('8 hours away with the bags-full return on: the hero comes home and the catch-up goes on', () => {
    const g = hero(8, 20);
    g.player.hearthWhenFull = true;
    const xp = g.player.xp + g.player.level * 1e6;
    const report = catchUp(g, 8 * 3_600_000);
    expect(report).not.toBeNull();
    expect(report!.outings).toBeGreaterThan(1);
    expect(g.player.xp + g.player.level * 1e6).toBeGreaterThan(xp);
  }, 300_000);

  it('the Chasser rows have unique labels, the best first', () => {
    const g = hero(9);
    const rows = goalLines(g).hunt;
    expect(rows.length).toBeGreaterThan(2);
    expect(rows[0].label).toBe('le meilleur');
    const labels = rows.map((r) => r.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('Traquer lists only the rares seen, and says why when there is none', () => {
    const g = hero(10);
    expect(goalLines(g).trackNone).toBeTruthy();
    g.player.rareSeen[RARE] = 1;
    const l = goalLines(g);
    expect(l.track.map((t) => t.target)).toEqual([RARE]);
    expect(l.trackNone).toBeNull();
  });

  it('keeps playing under each goal', () => {
    for (const goal of [{ kind: 'hunt' }, { kind: 'gather', count: 2 }, { kind: 'track', target: RARE }] as const) {
      const g = hero(11);
      const t = goalLines(g).gather[0]?.target;
      g.dispatch({ type: 'setOutingGoal', goal: goal.kind === 'gather' ? { ...goal, target: t } : goal });
      simulate(g, 20 * 60_000, {});
      expect(g.player.xp + g.player.level).toBeGreaterThan(0);
    }
  }, 300_000);

  it('the outingEnd event: the goal, the reason, and the outing’s time, XP and gold since its start', () => {
    const g = hero(12, 5);
    g.takeEvents();
    let ends = 0;
    let best = 0;
    for (let i = 0; i < (90 * 60_000) / CONFIG.tickMs && ends < 2; i++) {
      autopilot(g, {});
      const s = g.zone.sum && { t: g.zone.sum.t, xp: g.zone.sum.xp, gold: g.zone.sum.gold };
      g.step(CONFIG.tickMs);
      for (const e of g.takeEvents()) {
        if (e.type !== 'outingEnd') continue;
        ends++;
        expect(s).toBeTruthy();
        expect(e.goal.kind).toBe('quests');
        expect(['goal', 'full', 'out', 'worn', 'hearth', 'stuck', 'dry']).toContain(e.why);
        expect(e.ms).toBeGreaterThan(0);
        expect(e.ms).toBeLessThanOrEqual(g.time - s!.t);
        expect(e.xp).toBe(Math.round(xpTotal(g.player.level, g.player.xp) - s!.xp));
        expect(e.gold).toBe(Math.max(0, g.player.gold - s!.gold));
        best = Math.max(best, e.xp);
      }
    }
    expect(ends).toBeGreaterThan(0);
    // (An outing can kill nothing since #499: the walk fights only the monsters that attack him, and this one's first, a level 5's stroll over Elwynn's mines, meets none.)
    expect(best).toBeGreaterThan(0);
  }, 300_000);

  it('the reason: the route dropped is `stuck`, a log with nothing to work is `dry`, a hearth is as called; the report counts them', () => {
    const say = (setup: (g: Game) => void, how: Parameters<typeof startInn>[1]) => {
      const g = hero(13, 5);
      g.takeEvents();
      setup(g);
      startInn(g, how);
      const e = g.takeEvents().filter((x) => x.type === 'outingEnd');
      expect(e).toHaveLength(1);
      // Said once: the way home starting again for the same outing says nothing more.
      startInn(g, how);
      expect(g.takeEvents().filter((x) => x.type === 'outingEnd')).toHaveLength(0);
      return e[0] as Extract<SimEvent, { type: 'outingEnd' }>;
    };
    expect(say(() => {}, 'end')).toMatchObject({ why: 'goal', fell: null });
    expect(say((g) => (g.zone.stuck = 'x'), 'end')).toMatchObject({ why: 'stuck', fell: 'stuck' });
    expect(say((g) => (g.zone.sum!.dry = true), 'end')).toMatchObject({ why: 'dry', fell: 'dry' });
    expect(say((g) => (g.zone.sum!.dry = true), 'full')).toMatchObject({ why: 'full', fell: 'dry' });
    expect(say(() => {}, 'worn').why).toBe('worn');
    // The catch-up sums them.
    const g = hero(14, 20);
    const r = catchUp(g, 4 * 3_600_000)!;
    expect(Object.values(r.ends).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(r.handedIn).toBeGreaterThanOrEqual(0);
  }, 300_000);
});
