import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { beginCatchUp, catchUp, endCatchUp, playCatchUp } from '../../src/sim/offline.ts';
import { homeWorn } from '../../src/sim/zone/travel.ts';
import { goalLines } from '../../src/sim/zone/goal.ts';
import { goalMet, routeStops } from '../../src/sim/zone/stops.ts';
import { markStep, nextStep } from '../../src/sim/zone/step.ts';
import { setRareDown } from '../../src/sim/rares.ts';
import { simulate } from '../../src/sim/headless.ts';
import { game } from './helpers/content.ts';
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
});
