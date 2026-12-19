import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { goalLine } from '../../src/sim/zone.ts';
import type { OutingNode, ZoneTask } from '../../src/sim/zone.ts';
import { keepForward, questFraction, stepTip, stretchFraction } from '../../src/ui/outing.ts';
import { routeBar, routeCaption } from '../../src/ui/outing-route.ts';
import { stopYards } from '../../src/sim/zone/stops.ts';
import { CONFIG } from '../../src/sim/config.ts';

/* The quest's fraction on the outing bar: the whole quest's count, the stretch it applies to, and the arrow that never goes back. */

type Goals = Array<{ kind: string; count?: number }>;
const plan = (goals: Goals) => ({ name: 'Q', goals, names: goals.map((_, i) => `N${i}`), ender: 'E' }) as never;

function setup(goals: Goals, got: number[], over: Partial<ZoneTask> = {}) {
  const g = game(1);
  const p = plan(goals);
  const track: OutingNode[] = [{ kind: 'quest', plan: p }, { kind: 'objective', plan: p }];
  g.zone.track = track;
  g.zone.outing = 1;
  g.zone.phase = 'wait';
  g.zone.task = { plan: p, got, tries: 0, turns: 0, ready: true, ...over } as ZoneTask;
  return { g, p, track };
}

const two = [{ kind: 'kill', count: 8 }, { kind: 'use', count: 4 }];

describe('questFraction', () => {
  it('sums the counted lines of the whole quest', () => {
    const { g } = setup(two, [6, 0]);
    expect(questFraction(g, g.zone.task!)).toBeCloseTo(0.5);
  });
  it('ignores an explore line', () => {
    const { g } = setup([...two, { kind: 'explore' }], [6, 0, 1]);
    expect(questFraction(g, g.zone.task!)).toBeCloseTo(0.5);
  });
  it('is null with no counted line', () => {
    const { g } = setup([{ kind: 'explore' }], [0]);
    expect(questFraction(g, g.zone.task!)).toBeNull();
  });
  it('is 1 once done', () => {
    const { g } = setup([{ kind: 'explore' }], [0], { done: true });
    expect(questFraction(g, g.zone.task!)).toBe(1);
  });
});

describe('stretchFraction', () => {
  it('gives the fraction on the objective step', () => {
    const { g } = setup(two, [6, 0]);
    expect(stretchFraction(g)).toBeCloseTo(0.5);
  });
  it('follows the quest the step works, not the plan the pair was drawn with', () => {
    const a = setup(two, [6, 0]);
    a.g.zone.task = { ...a.g.zone.task!, plan: plan(two), got: [2, 0] };
    expect(stretchFraction(a.g)).toBeCloseTo(2 / 12);
  });
  it('is null with no quest in hand, a failed objective, the giver or a trip', () => {
    const a = setup(two, [6, 0]);
    a.g.zone.task = null;
    expect(stretchFraction(a.g)).toBeNull();
    const b = setup(two, [6, 0]);
    b.track[1].failed = true;
    expect(stretchFraction(b.g)).toBeNull();
    const c = setup(two, [6, 0]);
    c.g.zone.outing = 0;
    expect(stretchFraction(c.g)).toBeNull();
    const d = setup(two, [6, 0]);
    d.g.zone.phase = 'travel';
    expect(stretchFraction(d.g)).toBeNull();
  });
});

describe('keepForward', () => {
  it('never goes back on the same track and step, and resets on a new step', () => {
    const track: OutingNode[] = [];
    const mem = { track: null as OutingNode[] | null, k: -1, f: 0 };
    expect(keepForward(mem, track, 1, 0.6)).toBe(0.6);
    expect(keepForward(mem, track, 1, 0.3)).toBe(0.6);
    expect(keepForward(mem, track, 1, 0.8)).toBe(0.8);
    expect(keepForward(mem, track, 3, 0.1)).toBe(0.1);
  });
});

describe('stepTip counts', () => {
  it('lists each counted line on the objective step working the quest', () => {
    const { g } = setup(two, [6, 0]);
    const tip = stepTip(g, 1);
    for (let j = 0; j < 2; j++) expect(tip).toContain(goalLine(g, g.zone.task!, j));
  });
  it("says nothing of one quest on a giver or an objective ahead: the hub offers several, the objective works the log's easiest", () => {
    const { g } = setup(two, [6, 0]);
    g.zone.outing = 0;
    g.zone.task = null;
    expect(stepTip(g, 0)).toContain('journal : 0/');
    expect(stepTip(g, 1)).toContain('quête de ton journal');
    expect(stepTip(g, 1)).not.toContain('N0');
  });
});

/** A route set by hand: stops at the given places (x, y), `met` the fights met on the way, in the order of the list. */
function routeGame(list: Array<{ at?: [number, number]; met?: boolean; kind?: OutingNode['kind'] }>) {
  const g = game(1);
  const z = g.zone;
  z.track = z.routeTrack = list.map((n) => ({ kind: n.kind ?? 'fight', ...(n.at ? { at: n.at } : {}), ...(n.met ? { met: true as const } : {}) }) as OutingNode);
  z.outing = 0;
  return g;
}

describe('the route on the bar', () => {
  const list = [
    { kind: 'quest' as const, at: [100, 100] as [number, number] },
    { kind: 'fight' as const, met: true, at: [150, 100] as [number, number] },
    { kind: 'fight' as const, met: true, at: [200, 100] as [number, number] },
    { kind: 'objective' as const, at: [500, 100] as [number, number] },
    { kind: 'quest' as const, at: [600, 100] as [number, number] },
  ];

  it('gives each stop a width that follows stopYards', () => {
    const g = routeGame(list);
    const bar = routeBar(g)!;
    const stops = bar.stops;
    expect(stops).toEqual([0, 3, 4]);
    const yd = stops.map((i) => stopYards(g, i));
    expect(yd[1]).toBeCloseTo(400);
    expect(yd[2]).toBeCloseTo(100);
    const total = yd.reduce((a, b) => a + b, 0);
    expect(bar.x[3] - bar.x[0]).toBeCloseTo(yd[1] / total);
    expect(bar.x[4] - bar.x[3]).toBeCloseTo(yd[2] / total);
    expect(bar.x[4]).toBeCloseTo(1);
  });

  it('floors a short walk at pace.walkYards', () => {
    const g = routeGame([{ kind: 'quest', at: [10, 10] }, { kind: 'objective', at: [11, 10] }]);
    expect(stopYards(g, 1)).toBe(CONFIG.zone.pace.walkYards);
  });

  it('puts the met fights on their stop’s segment and adds no pin', () => {
    const g = routeGame(list);
    const bar = routeBar(g)!;
    const pins = bar.pins.filter((p) => p.kind === 'stop');
    expect(pins).toHaveLength(3);
    expect(pins.some((p) => g.zone.track[p.i].met)).toBe(false);
    for (const m of [1, 2]) {
      expect(bar.x[m]).toBeGreaterThan(bar.x[0]);
      expect(bar.x[m]).toBeLessThan(bar.x[3]);
    }
    expect(bar.x[1]).toBeLessThan(bar.x[2]);
  });

  it('ends with home, and fogs the stops past route.ahead', () => {
    const g = routeGame([...list, ...Array.from({ length: 6 }, (_, i) => ({ kind: 'objective' as const, at: [600 + 50 * i, 100] as [number, number] }))]);
    const bar = routeBar(g)!;
    expect(bar.pins[bar.pins.length - 1]).toMatchObject({ kind: 'home', x: 1 });
    expect(bar.seen[bar.stops[CONFIG.zone.route.ahead]]).toBe(true);
    expect(bar.seen[bar.stops[CONFIG.zone.route.ahead + 1]]).toBe(false);
    expect(bar.edge).toBeCloseTo(bar.x[bar.stops[CONFIG.zone.route.ahead]]);
  });

  it('is none on a track set by hand', () => {
    const g = routeGame(list);
    g.zone.track = [...g.zone.track];
    expect(routeBar(g)).toBeNull();
  });

  it('captions a grind that replaced the log, and a stuck route', () => {
    const g = routeGame([{ kind: 'quest', at: [1, 1] }]);
    expect(routeCaption(g)).toBeNull();
    const mob = { name: 'Kobold Vermin' } as never;
    g.zone.track.splice(0, 1, { kind: 'fight', grind: true, mob });
    expect(routeCaption(g)).toBe('Chasse : Kobold Vermin (rien à faire au journal)');
    g.zone.stuck = 'rien ne progresse';
    expect(routeCaption(g)).toBe('Itinéraire bloqué : chasse Kobold Vermin');
  });
});
