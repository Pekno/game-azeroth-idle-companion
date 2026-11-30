import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { goalLine } from '../../src/sim/zone.ts';
import type { OutingNode, ZoneTask } from '../../src/sim/zone.ts';
import { keepForward, questFraction, stepTip, stretchFraction } from '../../src/ui/outing.ts';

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
  it('is null for another plan, a failed objective, the giver or a trip', () => {
    const a = setup(two, [6, 0]);
    a.g.zone.task = { ...a.g.zone.task!, plan: plan(two) };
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
  it('lists each counted line on the giver of the quest in hand', () => {
    const { g } = setup(two, [6, 0]);
    g.zone.outing = 0;
    const tip = stepTip(g, 0);
    for (let j = 0; j < 2; j++) expect(tip).toContain(goalLine(g, g.zone.task!, j));
  });
});
